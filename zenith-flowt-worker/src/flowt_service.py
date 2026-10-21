import re
import hashlib
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from datetime import datetime, timezone
from typing import List, Dict, Any, Tuple
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from src.exceptions import (
    WorkerError, ValidationError, AuditConflictError, WorkoutAlreadyClaimedError,
    OwnershipError, LegacyReconciliationError
)
from src.types import OperationStatus


def sanitize_doc_id(raw_id: str) -> str:
    """Genera un ID de documento determinista utilizando SHA-256."""
    return hashlib.sha256(raw_id.encode('utf-8')).hexdigest()


def get_workout_claim_id(user_id: str, workout_id: str) -> str:
    """Genera el ID determinista para la reserva de entrenamiento."""
    return hashlib.sha256(f"{user_id}:{workout_id}".encode('utf-8')).hexdigest()


def validate_date_str(date_str: str) -> None:
    """Valida formato estricto YYYY-MM-DD."""
    if not isinstance(date_str, str):
        raise ValidationError("La fecha debe ser una cadena de texto.")
    try:
        datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError:
        raise ValidationError(f"Formato de fecha inválido '{date_str}'. Se requiere YYYY-MM-DD.")


def validate_amount(amount: float, max_amount: float = 1000.0) -> float:
    """Redondea a céntimos y valida el importe que se va a transferir."""
    try:
        val = Decimal(str(amount))
        if not val.is_finite():
            raise ValidationError(f"El importe debe ser un número positivo finito (recibido: {amount}).")
        val = val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError):
        raise ValidationError("El importe debe ser numérico.")

    if val < Decimal("0.01"):
        raise ValidationError("El importe debe ser un número positivo finito de al menos 0,01€ tras redondear.")

    if val > Decimal(str(max_amount)):
        raise ValidationError(f"El importe ({val:.2f}€) supera el límite máximo permitido ({max_amount:.2f}€).")

    return float(val)


class FlowtService:
    def __init__(self, flowt_db):
        self.db = flowt_db

    def get_rewards(self, user_id):
        docs = self.db.collection("penalty_reward_logs").where(
            filter=FieldFilter("userId", "==", user_id)).stream()
        return {doc.to_dict()["reward_id"]: doc.to_dict() for doc in docs}

    def execute_rules_v2(self, config, plan, today, pending, dry_run=False, simulated_audits=None):
        """Lee también ausencias: gracias, rachas y dinero comparten contención."""
        from datetime import date, timedelta
        from src.rules_v2 import calendar_days, calculate, monday, DEFAULTS

        uid = config["flowt_user_id"]
        start = date.fromisoformat(config.get("rules_v2_from", DEFAULTS["rules_v2_from"]))
        if today < start:
            return
        pending = {d.isoformat() for d in pending if d >= start}
        days = set(calendar_days(config, plan, today)) | set(self.get_audited_dates(uid)) | pending
        # Leer todo el calendario evita fantasmas si dos ejecuciones ven planes distintos.
        day = start
        while day <= monday(today) + timedelta(days=6):
            days.add(day.isoformat())
            day += timedelta(days=1)
        weeks = []
        week = monday(start)
        while week <= monday(today):
            weeks.append(week.isoformat())
            week += timedelta(days=7)
        audit_refs = {d: self.db.collection("penalty_audit_logs").document(f"{uid}_{d}") for d in days}
        reward_refs = {f"reward-{w}": self.db.collection("penalty_reward_logs").document(f"{uid}_reward-{w}") for w in weeks}
        source, target = config["source_hucha_id"], config["target_hucha_id"]
        if not uid or not source or not target or source == target:
            raise ValidationError("Usuario y huchas distintas son obligatorios.")
        hucha_refs = [self.db.collection("huchas").document(h) for h in (source, target)]
        transfers = {d: sanitize_doc_id(f"zenith_penalty_{uid}_{d}") for d in pending}
        transfers.update({r: sanitize_doc_id(f"zenith_reward_{uid}_{r}") for r in reward_refs})
        movement_refs = {key: [self.db.collection("movimientos").document(f"{tid}_{side}")
                               for side in ("out", "in")] for key, tid in transfers.items()}

        def execute(tx):
            audits = {d: ref.get(transaction=tx) for d, ref in audit_refs.items()}
            rewards = {r: ref.get(transaction=tx) for r, ref in reward_refs.items()}
            huchas = [ref.get(transaction=tx) for ref in hucha_refs]
            movements = {key: [ref.get(transaction=tx) for ref in refs] for key, refs in movement_refs.items()}
            confirmed = {d: s.to_dict() for d, s in audits.items() if s.exists}
            for data in list(confirmed.values()) + [s.to_dict() for s in rewards.values() if s.exists]:
                if data.get("userId") != uid:
                    raise OwnershipError("Una auditoría no pertenece al usuario.")
            if dry_run:
                confirmed.update(simulated_audits or {})
            penalties, grants, payouts, summary = calculate(config, plan, today, confirmed,
                {r: s.to_dict() for r, s in rewards.items() if s.exists}, pending)
            if penalties or payouts:
                for snap in huchas:
                    data = snap.to_dict() or {}
                    if not snap.exists or (data.get("id_propietario") or data.get("userId")) != uid:
                        raise OwnershipError("Una hucha no existe o no pertenece al usuario.")
                for key in list(penalties) + list(payouts):
                    if any(s.exists for s in movements[key]):
                        raise AuditConflictError("Hay movimientos sin auditoría coherente; no se transfiere.")
            writes = len(grants) + 3 * (len(penalties) + len(payouts))
            if writes > 400:
                raise ValidationError("Demasiadas operaciones V2 pendientes; se requiere revisión antes de transferir.")
            if dry_run:
                print(f"   [DRY-RUN] V2: {len(grants)} gracias, multas {penalties}, recompensas {list(payouts)}")
                return summary
            now = datetime.now(timezone.utc)
            for d in grants:
                tx.set(audit_refs[d], {"userId": uid, "date_str": d, "status": "GRACIA",
                    "penalty_amount": 0.0, "timestamp": firestore.SERVER_TIMESTAMP})
            for key, amount in list(penalties.items()) + [(r, data["amount"]) for r, data in payouts.items()]:
                reward = key in payouts
                src, tgt = (target, source) if reward else (source, target)
                tid = transfers[key]
                for index, (kind, hucha, other) in enumerate((("gasto", src, tgt), ("ingreso", tgt, src))):
                    tx.set(movement_refs[key][index], {
                        "id_propietario": uid, "concepto": f"{'Recompensa' if reward else 'Multa'} ZenithFit ({key})",
                        "importe": amount, "moneda": "EUR", "es_interno": True, "transfer_id": tid,
                        "fecha_operacion": now, "created_at": now, "creado_por": "zenith-flowt-worker",
                        "penalty_date": key, "tipo": kind, "hucha_id": hucha, "hucha_contraparte_id": other,
                    })
                common = {"userId": uid, "movement_id": tid, "movement_ids": [r.id for r in movement_refs[key]],
                          "source_hucha_id": src, "target_hucha_id": tgt, "timestamp": firestore.SERVER_TIMESTAMP}
                if reward:
                    tx.set(reward_refs[key], {**common, **payouts[key], "reward_id": key})
                else:
                    tx.set(audit_refs[key], {**common, "date_str": key, "status": "MULTADO",
                                           "penalty_amount": amount, "matched_workout_id": None})
            return summary

        if dry_run:
            return execute(None)

        return firestore.transactional(execute)(self.db.transaction())

    def get_user_huchas(self, user_id: str) -> List[Dict[str, Any]]:
        """Obtiene las huchas pertenecientes al usuario sin calcular saldos."""
        if not user_id or not isinstance(user_id, str):
            raise ValidationError("El user_id es obligatorio.")

        huchas_ref = self.db.collection("huchas")
        query = huchas_ref.where(filter=FieldFilter("id_propietario", "==", user_id))
        docs = list(query.stream())

        huchas = []
        for doc in docs:
            data = doc.to_dict() or {}
            huchas.append({
                "id": doc.id,
                "nombre": data.get("nombre", "Sin Nombre"),
                "raw": data
            })
        return huchas

    def get_audited_dates(self, user_id: str) -> Dict[str, Dict[str, Any]]:
        """
        Obtiene los días ya evaluados para un usuario desde penalty_audit_logs en Flowt.
        Retorna dict mapeando date_str (YYYY-MM-DD) -> registro de auditoría.
        """
        if not user_id or not isinstance(user_id, str):
            raise ValidationError("El user_id es obligatorio.")

        audit_ref = self.db.collection("penalty_audit_logs")
        query = audit_ref.where(filter=FieldFilter("userId", "==", user_id))
        docs = query.stream()
        
        audited = {}
        for doc in docs:
            data = doc.to_dict() or {}
            date_str = data.get("date_str")
            if date_str:
                audited[date_str] = data
        return audited

    def apply_penalty(
        self,
        user_id: str,
        date_str: str,
        source_hucha_id: str,
        target_hucha_id: str,
        amount: float,
        dry_run: bool = False,
        max_penalty_amount: float = 1000.0
    ) -> Tuple[OperationStatus, str]:
        """
        Ejecuta la multa de forma totalmente atómica e idempotente.
        Self-defense validation previa antes de simulación o escrituras.
        """
        if not user_id or not isinstance(user_id, str) or not user_id.strip():
            raise ValidationError("El user_id es obligatorio y no puede estar vacío.")

        validate_date_str(date_str)

        if not source_hucha_id or not target_hucha_id:
            raise ValidationError("Los IDs de hucha origen y destino son obligatorios.")

        if source_hucha_id == target_hucha_id:
            raise ValidationError("La hucha de origen y destino no pueden ser iguales.")

        amount_val = validate_amount(amount, max_amount=max_penalty_amount)

        audit_doc_id = f"{user_id}_{date_str}"
        transfer_id = sanitize_doc_id(f"zenith_penalty_{user_id}_{date_str}")
        outgoing_doc_id = f"{transfer_id}_out"
        incoming_doc_id = f"{transfer_id}_in"
        concept = f"Multa ZenithFit: Entrenamiento no realizado ({date_str})"

        # Pre-flight check en dry-run (lecturas reales de comprobación sin escrituras)
        if dry_run:
            source_snap = self.db.collection("huchas").document(source_hucha_id).get()
            target_snap = self.db.collection("huchas").document(target_hucha_id).get()

            if not source_snap.exists:
                raise ValidationError(f"La hucha origen '{source_hucha_id}' no existe.")
            if not target_snap.exists:
                raise ValidationError(f"La hucha destino '{target_hucha_id}' no existe.")

            source_data = source_snap.to_dict() or {}
            target_data = target_snap.to_dict() or {}

            src_owner = source_data.get("id_propietario") or source_data.get("userId")
            tgt_owner = target_data.get("id_propietario") or target_data.get("userId")

            if not src_owner or src_owner != user_id:
                raise OwnershipError(f"La hucha origen '{source_hucha_id}' carece de propietario registrado o no pertenece a '{user_id}'.")
            if not tgt_owner or tgt_owner != user_id:
                raise OwnershipError(f"La hucha destino '{target_hucha_id}' carece de propietario registrado o no pertenece a '{user_id}'.")

            print(
                f"   [DRY-RUN] Se transferirían {amount_val:.2f}€ de hucha "
                f"'{source_hucha_id}' a '{target_hucha_id}' para el día {date_str} "
                "(sin comprobar saldo)"
            )
            return (OperationStatus.SIMULATED, transfer_id)

        @firestore.transactional
        def _transactional_penalty(transaction):
            audit_ref = self.db.collection("penalty_audit_logs").document(audit_doc_id)
            source_ref = self.db.collection("huchas").document(source_hucha_id)
            target_ref = self.db.collection("huchas").document(target_hucha_id)
            outgoing_ref = self.db.collection("movimientos").document(outgoing_doc_id)
            incoming_ref = self.db.collection("movimientos").document(incoming_doc_id)

            # LECTURAS (TODAS ANTES DE CUALQUIER ESCRITURA)
            audit_snap = audit_ref.get(transaction=transaction)
            source_snap = source_ref.get(transaction=transaction)
            target_snap = target_ref.get(transaction=transaction)
            outgoing_snap = outgoing_ref.get(transaction=transaction)
            incoming_snap = incoming_ref.get(transaction=transaction)

            # 1. Auditoría existente
            if audit_snap.exists:
                audit_data = audit_snap.to_dict() or {}
                status = audit_data.get("status")
                if status == "MULTADO":
                    ex_amount = round(float(audit_data.get("penalty_amount", 0.0)), 2)
                    ex_src = audit_data.get("source_hucha_id")
                    ex_tgt = audit_data.get("target_hucha_id")
                    ex_mov = audit_data.get("movement_id")
                    if ex_amount == amount_val and ex_src == source_hucha_id and ex_tgt == target_hucha_id and ex_mov == transfer_id:
                        return (OperationStatus.ALREADY_PROCESSED, transfer_id)
                    else:
                        raise AuditConflictError(f"Conflicto de auditoría en {date_str}: ya existe MULTADO con datos de multa diferentes.")
                elif status == "COMPLETADO":
                    raise AuditConflictError(f"Conflicto de auditoría en {date_str}: ya está registrado como COMPLETADO.")
                else:
                    raise AuditConflictError(f"Conflicto de auditoría en {date_str}: estado desconocido '{status}'.")

            # 2. Huchas y Propietarios
            if not source_snap.exists:
                raise ValidationError(f"La hucha origen '{source_hucha_id}' no existe.")
            if not target_snap.exists:
                raise ValidationError(f"La hucha destino '{target_hucha_id}' no existe.")
            if outgoing_snap.exists or incoming_snap.exists:
                raise AuditConflictError(
                    f"Ya existen movimientos para la multa del día {date_str}, pero falta su auditoría coherente."
                )

            source_data = source_snap.to_dict() or {}
            target_data = target_snap.to_dict() or {}

            src_owner = source_data.get("id_propietario") or source_data.get("userId")
            tgt_owner = target_data.get("id_propietario") or target_data.get("userId")

            if not src_owner or src_owner != user_id:
                raise OwnershipError(f"La hucha origen '{source_hucha_id}' carece de propietario registrado o no pertenece a '{user_id}'.")
            if not tgt_owner or tgt_owner != user_id:
                raise OwnershipError(f"La hucha destino '{target_hucha_id}' carece de propietario registrado o no pertenece a '{user_id}'.")

            # 3. ESCRITURAS: no se comprueba saldo en este worker temporal.
            # Transferencia interna = gasto + ingreso emparejados.
            now_utc = datetime.now(timezone.utc)
            common_movement_data = {
                "id_propietario": user_id,
                "concepto": concept,
                "importe": amount_val,
                "moneda": "EUR",
                "es_interno": True,
                "transfer_id": transfer_id,
                "fecha_operacion": now_utc,
                "created_at": now_utc,
                "creado_por": "zenith-flowt-worker",
                "penalty_date": date_str,
            }
            outgoing_data = dict(common_movement_data)
            outgoing_data.update({
                "tipo": "gasto",
                "hucha_id": source_hucha_id,
                "hucha_contraparte_id": target_hucha_id,
            })
            incoming_data = dict(common_movement_data)
            incoming_data.update({
                "tipo": "ingreso",
                "hucha_id": target_hucha_id,
                "hucha_contraparte_id": source_hucha_id,
            })
            transaction.set(outgoing_ref, outgoing_data)
            transaction.set(incoming_ref, incoming_data)

            audit_data = {
                "userId": user_id,
                "date_str": date_str,
                "status": "MULTADO",
                "penalty_amount": amount_val,
                "movement_id": transfer_id,
                "movement_ids": [outgoing_doc_id, incoming_doc_id],
                "matched_workout_id": None,
                "source_hucha_id": source_hucha_id,
                "target_hucha_id": target_hucha_id,
                "timestamp": firestore.SERVER_TIMESTAMP
            }
            transaction.set(audit_ref, audit_data)

            return (OperationStatus.CREATED, transfer_id)

        transaction = self.db.transaction()
        return _transactional_penalty(transaction)

    def record_completed_audit(
        self,
        user_id: str,
        date_str: str,
        workout_id: str,
        dry_run: bool = False
    ) -> OperationStatus:
        """
        Registra un día cumplido de forma totalmente atómica e hiper-segura:
        Crea o verifica la auditoría Y la reserva global del entrenamiento en penalty_workout_claims.
        """
        if not user_id or not isinstance(user_id, str) or not user_id.strip():
            raise ValidationError("El user_id es obligatorio.")
        validate_date_str(date_str)
        if not workout_id or not isinstance(workout_id, str):
            raise ValidationError("El workout_id es obligatorio.")

        audit_doc_id = f"{user_id}_{date_str}"
        claim_doc_id = get_workout_claim_id(user_id, workout_id)

        if dry_run:
            audit_snap = self.db.collection("penalty_audit_logs").document(audit_doc_id).get()
            claim_snap = self.db.collection("penalty_workout_claims").document(claim_doc_id).get()

            if audit_snap.exists:
                data = audit_snap.to_dict() or {}
                if data.get("status") == "MULTADO":
                    raise AuditConflictError(f"Conflicto de auditoría para el día {date_str}: Ya está registrado como MULTADO.")
                elif data.get("status") == "COMPLETADO" and data.get("matched_workout_id") != workout_id:
                    raise AuditConflictError(f"Conflicto de auditoría para el día {date_str}: Ya está registrado con otro workout_id.")

            if claim_snap.exists:
                cdata = claim_snap.to_dict() or {}
                if cdata.get("scheduled_date") != date_str:
                    raise WorkoutAlreadyClaimedError(f"El entrenamiento {workout_id} ya ha sido reservado por otra fecha ({cdata.get('scheduled_date')}).")

            print(f"   [DRY-RUN] Se registraría el día {date_str} como COMPLETADO (workout_id: {workout_id}) y se crearía reserva de entrenamiento.")
            return OperationStatus.SIMULATED

        @firestore.transactional
        def _transactional_completed(transaction):
            audit_ref = self.db.collection("penalty_audit_logs").document(audit_doc_id)
            claim_ref = self.db.collection("penalty_workout_claims").document(claim_doc_id)

            # LECTURAS (TODAS ANTES DE ESCRITURAS)
            audit_snap = audit_ref.get(transaction=transaction)
            claim_snap = claim_ref.get(transaction=transaction)

            # Validar auditoría existente
            if audit_snap.exists:
                adata = audit_snap.to_dict() or {}
                status = adata.get("status")
                existing_w = adata.get("matched_workout_id")
                if status == "COMPLETADO" and existing_w == workout_id:
                    # Si coincide exactamente, verificar la reserva
                    if claim_snap.exists and claim_snap.to_dict().get("scheduled_date") == date_str:
                        return OperationStatus.ALREADY_PROCESSED
                elif status == "COMPLETADO" and existing_w != workout_id:
                    raise AuditConflictError(f"Conflicto de auditoría para el día {date_str}: Ya está registrado como COMPLETADO con el entrenamiento '{existing_w}'.")
                elif status == "MULTADO":
                    raise AuditConflictError(f"Conflicto de auditoría para el día {date_str}: Ya está registrado como MULTADO.")
                else:
                    raise AuditConflictError(f"Conflicto de auditoría para el día {date_str}: estado desconocido '{status}'.")

            # Validar reserva de entrenamiento existente
            if claim_snap.exists:
                cdata = claim_snap.to_dict() or {}
                claimed_date = cdata.get("scheduled_date")
                if claimed_date != date_str:
                    raise WorkoutAlreadyClaimedError(
                        f"El entrenamiento '{workout_id}' ya ha sido reservado por el día {claimed_date}."
                    )

            # ESCRITURAS ATÓMICAS
            audit_data = {
                "userId": user_id,
                "date_str": date_str,
                "status": "COMPLETADO",
                "penalty_amount": 0.0,
                "movement_id": None,
                "matched_workout_id": workout_id,
                "timestamp": firestore.SERVER_TIMESTAMP
            }
            transaction.set(audit_ref, audit_data)

            claim_data = {
                "userId": user_id,
                "workout_id": workout_id,
                "scheduled_date": date_str,
                "audit_id": audit_doc_id,
                "timestamp": firestore.SERVER_TIMESTAMP
            }
            transaction.set(claim_ref, claim_data)

            return OperationStatus.CREATED

        transaction = self.db.transaction()
        return _transactional_completed(transaction)

    def backfill_legacy_audit(
        self,
        user_id: str,
        date_str: str,
        workout_id: str,
        dry_run: bool = False
    ) -> OperationStatus:
        """
        Ejecuta el backfill de auditorías antiguas COMPLETADO sin matched_workout_id.
        Debe ser estrictamente transaccional y crear la reserva en penalty_workout_claims.
        """
        if not user_id or not isinstance(user_id, str):
            raise ValidationError("El user_id es obligatorio.")
        validate_date_str(date_str)
        if not workout_id or not isinstance(workout_id, str):
            raise ValidationError("El workout_id es obligatorio.")

        audit_doc_id = f"{user_id}_{date_str}"
        claim_doc_id = get_workout_claim_id(user_id, workout_id)

        if dry_run:
            audit_snap = self.db.collection("penalty_audit_logs").document(audit_doc_id).get()
            if not audit_snap.exists:
                raise LegacyReconciliationError(f"No se puede reconciliar auditoría inexistente para el día {date_str}.")
            adata = audit_snap.to_dict() or {}
            if adata.get("status") != "COMPLETADO":
                raise AuditConflictError(f"Imposible reconciliar día {date_str}: no está en estado COMPLETADO.")

            claim_snap = self.db.collection("penalty_workout_claims").document(claim_doc_id).get()
            if claim_snap.exists and claim_snap.to_dict().get("scheduled_date") != date_str:
                raise WorkoutAlreadyClaimedError(f"El entrenamiento {workout_id} ya fue reservado por otra fecha.")

            print(f"   [DRY-RUN] Se reconciliaría la auditoría antigua del día {date_str} con el entrenamiento {workout_id}.")
            return OperationStatus.SIMULATED

        @firestore.transactional
        def _transactional_backfill(transaction):
            audit_ref = self.db.collection("penalty_audit_logs").document(audit_doc_id)
            claim_ref = self.db.collection("penalty_workout_claims").document(claim_doc_id)

            audit_snap = audit_ref.get(transaction=transaction)
            claim_snap = claim_ref.get(transaction=transaction)

            if not audit_snap.exists:
                raise LegacyReconciliationError(f"No existe auditoría previa para el día {date_str}.")

            adata = audit_snap.to_dict() or {}
            status = adata.get("status")

            if status != "COMPLETADO":
                raise AuditConflictError(f"Imposible reconciliar auditoría del día {date_str}: estado '{status}' no es COMPLETADO.")

            current_w = adata.get("matched_workout_id")
            if current_w and current_w == workout_id:
                if claim_snap.exists and claim_snap.to_dict().get("scheduled_date") == date_str:
                    return OperationStatus.ALREADY_PROCESSED
            elif current_w and current_w != workout_id:
                raise AuditConflictError(f"Conflicto en backfill para {date_str}: ya tiene asignado '{current_w}'.")

            if claim_snap.exists:
                cdata = claim_snap.to_dict() or {}
                if cdata.get("scheduled_date") != date_str:
                    raise WorkoutAlreadyClaimedError(f"El entrenamiento '{workout_id}' ya fue reclamado por {cdata.get('scheduled_date')}.")

            transaction.update(audit_ref, {"matched_workout_id": workout_id})

            claim_data = {
                "userId": user_id,
                "workout_id": workout_id,
                "scheduled_date": date_str,
                "audit_id": audit_doc_id,
                "timestamp": firestore.SERVER_TIMESTAMP
            }
            transaction.set(claim_ref, claim_data)

            return OperationStatus.BACKFILLED

        transaction = self.db.transaction()
        return _transactional_backfill(transaction)

    def record_protected_audit(
        self,
        user_id: str,
        date_str: str,
        reason: str = "other",
        dry_run: bool = False
    ) -> OperationStatus:
        """
        Registra un día justificado/protegido en penalty_audit_logs.
        Idempotente y atómico.
        """
        if not user_id or not isinstance(user_id, str) or not user_id.strip():
            raise ValidationError("El user_id es obligatorio.")
        validate_date_str(date_str)

        audit_doc_id = f"{user_id}_{date_str}"

        if dry_run:
            audit_snap = self.db.collection("penalty_audit_logs").document(audit_doc_id).get()
            if audit_snap.exists:
                adata = audit_snap.to_dict() or {}
                status = adata.get("status")
                if status == "PROTEGIDO":
                    return OperationStatus.ALREADY_PROCESSED
                elif status in ["COMPLETADO", "MULTADO"]:
                    raise AuditConflictError(
                        f"Conflicto de auditoría para el día {date_str}: Ya está registrado como '{status}'."
                    )
                else:
                    raise AuditConflictError(
                        f"Conflicto de auditoría para el día {date_str}: estado desconocido '{status}'."
                    )
            print(f"   [DRY-RUN] Se registraría el día {date_str} como PROTEGIDO (motivo: {reason}).")
            return OperationStatus.SIMULATED

        @firestore.transactional
        def _transactional_protected(transaction):
            audit_ref = self.db.collection("penalty_audit_logs").document(audit_doc_id)
            audit_snap = audit_ref.get(transaction=transaction)

            if audit_snap.exists:
                adata = audit_snap.to_dict() or {}
                status = adata.get("status")
                if status == "PROTEGIDO":
                    return OperationStatus.ALREADY_PROCESSED
                elif status in ["COMPLETADO", "MULTADO"]:
                    raise AuditConflictError(
                        f"Conflicto de auditoría para el día {date_str}: Ya está registrado como '{status}'."
                    )
                else:
                    raise AuditConflictError(
                        f"Conflicto de auditoría para el día {date_str}: estado desconocido '{status}'."
                    )

            audit_data = {
                "userId": user_id,
                "date_str": date_str,
                "status": "PROTEGIDO",
                "protection_reason": reason,
                "penalty_amount": 0.0,
                "movement_id": None,
                "movement_ids": [],
                "matched_workout_id": None,
                "timestamp": firestore.SERVER_TIMESTAMP
            }
            transaction.set(audit_ref, audit_data)
            return OperationStatus.CREATED

        transaction = self.db.transaction()
        return _transactional_protected(transaction)

    def refund_penalty(
        self,
        user_id: str,
        date_str: str,
        reason: str = "other",
        dry_run: bool = False
    ) -> Tuple[OperationStatus, float]:
        """
        Reversión retroactiva de una multa previa cuando el usuario registró una protección a posteriori:
        1. Localiza los movimientos de la multa previa en Flowt (gasto en origen, ingreso en destino).
        2. Verifica que ambos movimientos existan y pertenezcan de forma coherente a la auditoría.
        3. Elimina los movimientos en una transacción atómica.
        4. Actualiza el log de auditoría a status='PROTEGIDO' con su motivo.
        Retorna (OperationStatus, importe_revertido).
        """
        if not user_id or not isinstance(user_id, str) or not user_id.strip():
            raise ValidationError("El user_id es obligatorio.")
        validate_date_str(date_str)

        audit_doc_id = f"{user_id}_{date_str}"
        transfer_id = sanitize_doc_id(f"zenith_penalty_{user_id}_{date_str}")
        outgoing_doc_id = f"{transfer_id}_out"
        incoming_doc_id = f"{transfer_id}_in"

        if dry_run:
            audit_snap = self.db.collection("penalty_audit_logs").document(audit_doc_id).get()
            if not audit_snap.exists:
                return (OperationStatus.ALREADY_PROCESSED, 0.0)

            adata = audit_snap.to_dict() or {}
            if adata.get("status") != "MULTADO":
                return (OperationStatus.ALREADY_PROCESSED, 0.0)

            penalty_amt = round(float(adata.get("penalty_amount", 0.0)), 2)
            outgoing_snap = self.db.collection("movimientos").document(outgoing_doc_id).get()
            incoming_snap = self.db.collection("movimientos").document(incoming_doc_id).get()

            if not outgoing_snap.exists or not incoming_snap.exists:
                raise AuditConflictError(
                    f"Inconsistencia en el reembolso del día {date_str}: se esperaba encontrar ambos movimientos "
                    f"({outgoing_doc_id} y {incoming_doc_id}), pero falta al menos uno."
                )

            out_data = outgoing_snap.to_dict() or {}
            in_data = incoming_snap.to_dict() or {}

            for mov_name, mdata, expected_type in [
                ("outgoing", out_data, "gasto"),
                ("incoming", in_data, "ingreso")
            ]:
                mov_user = mdata.get("id_propietario") or mdata.get("userId")
                if mov_user != user_id:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: el propietario '{mov_user}' no coincide con '{user_id}'."
                    )
                if mdata.get("transfer_id") != transfer_id:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: transfer_id '{mdata.get('transfer_id')}' no coincide con '{transfer_id}'."
                    )
                if round(float(mdata.get("importe", 0.0)), 2) != penalty_amt:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: importe {mdata.get('importe')} no coincide con la multa ({penalty_amt})."
                    )
                if mdata.get("tipo") != expected_type:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: tipo '{mdata.get('tipo')}' no coincide con '{expected_type}'."
                    )

            print(
                f"   [DRY-RUN] Se revertiría la multa del día {date_str} ({penalty_amt:.2f}€): "
                f"eliminando movimientos {outgoing_doc_id} y {incoming_doc_id} y actualizando auditoría a PROTEGIDO."
            )
            return (OperationStatus.SIMULATED, penalty_amt)

        @firestore.transactional
        def _transactional_refund(transaction):
            audit_ref = self.db.collection("penalty_audit_logs").document(audit_doc_id)
            outgoing_ref = self.db.collection("movimientos").document(outgoing_doc_id)
            incoming_ref = self.db.collection("movimientos").document(incoming_doc_id)

            audit_snap = audit_ref.get(transaction=transaction)
            outgoing_snap = outgoing_ref.get(transaction=transaction)
            incoming_snap = incoming_ref.get(transaction=transaction)

            if not audit_snap.exists:
                return (OperationStatus.ALREADY_PROCESSED, 0.0)

            adata = audit_snap.to_dict() or {}
            if adata.get("status") != "MULTADO":
                return (OperationStatus.ALREADY_PROCESSED, 0.0)

            penalty_amt = round(float(adata.get("penalty_amount", 0.0)), 2)

            # Exigir estrictamente que ambos movimientos existan
            if not outgoing_snap.exists or not incoming_snap.exists:
                raise AuditConflictError(
                    f"Inconsistencia en el reembolso del día {date_str}: se esperaba encontrar ambos movimientos "
                    f"({outgoing_doc_id} y {incoming_doc_id}), pero falta al menos uno."
                )

            out_data = outgoing_snap.to_dict() or {}
            in_data = incoming_snap.to_dict() or {}

            for mov_name, mdata, expected_type in [
                ("outgoing", out_data, "gasto"),
                ("incoming", in_data, "ingreso")
            ]:
                mov_user = mdata.get("id_propietario") or mdata.get("userId")
                if mov_user != user_id:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: el propietario '{mov_user}' no coincide con '{user_id}'."
                    )
                if mdata.get("transfer_id") != transfer_id:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: transfer_id '{mdata.get('transfer_id')}' no coincide con '{transfer_id}'."
                    )
                if round(float(mdata.get("importe", 0.0)), 2) != penalty_amt:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: importe {mdata.get('importe')} no coincide con la multa ({penalty_amt})."
                    )
                if mdata.get("tipo") != expected_type:
                    raise AuditConflictError(
                        f"Inconsistencia en movimiento {mov_name} del día {date_str}: tipo '{mdata.get('tipo')}' no coincide con '{expected_type}'."
                    )

            # Eliminar ambos movimientos asociados de forma atómica
            transaction.delete(outgoing_ref)
            transaction.delete(incoming_ref)

            # Actualizar la auditoría a PROTEGIDO
            new_audit_data = dict(adata)
            new_audit_data.update({
                "status": "PROTEGIDO",
                "protection_reason": reason,
                "reverted_penalty_amount": penalty_amt,
                "reverted_at": firestore.SERVER_TIMESTAMP,
                "reverted_movements": [outgoing_doc_id, incoming_doc_id]
            })
            transaction.set(audit_ref, new_audit_data)

            return (OperationStatus.REVERTED, penalty_amt)

        transaction = self.db.transaction()
        return _transactional_refund(transaction)

