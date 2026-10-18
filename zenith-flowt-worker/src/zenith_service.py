from typing import List, Dict, Any, Optional
from datetime import datetime, timezone, timedelta
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from src.evaluator import APP_TIMEZONE, classify_workout_validity, WorkoutValidity



def is_valid_candidate_workout(workout_data: Dict[str, Any]) -> bool:
    """
    Filtra documentos de entrenamiento inequívocamente inválidos (vacíos, cancelados,
    borradores o abandonados) delegando en classify_workout_validity.
    Los documentos ambiguos o válidos se conservan para que el evaluador fail-closed
    tome la decisión de seguridad correspondiente.
    """
    if not workout_data:
        return False
    validity = classify_workout_validity(workout_data)
    return validity != WorkoutValidity.INVALID


is_valid_completed_workout = is_valid_candidate_workout


class ZenithService:
    def __init__(self, zenith_db):
        self.db = zenith_db

    def update_penalty_mirror(self, config, audits, evaluation, evaluated_at, ok, message, dry_run=False):
        """Copia únicamente el contrato público; el llamador aísla cualquier fallo."""
        status_ref = self.db.collection("penalty_status").document(config["zenith_user_id"])
        initial_load = not status_ref.get().exists
        cutoff = (datetime.now(APP_TIMEZONE).date() - timedelta(
            days=max(int(config.get("lookback_days", 30)), 35)
        )).isoformat()
        # Las auditorías antiguas sin estado reconocible se omiten: no deben bloquear el resto del espejo.
        days = [(date_str, audit) for date_str, audit in sorted(audits.items())
                if (initial_load or date_str >= cutoff)
                and audit.get("status") in ("MULTADO", "COMPLETADO", "PROTEGIDO")]
        counts = {name: len(getattr(evaluation, name, []))
                  for name in ("completed", "protected", "penalized", "refunded")}
        status = {
            "userId": config["zenith_user_id"],
            "evaluatedAt": evaluated_at,
            "updatedAt": firestore.SERVER_TIMESTAMP,
            "timezone": "Europe/Madrid",
            "penaltyAmount": float(config.get("penalty_amount", 10.0)),
            "currency": "EUR",
            "flexibleWeekly": config.get("flexible_weekly", True),
            "planEffectiveFrom": config.get("plan_effective_from", "2026-07-27"),
            "lastRun": {"ok": ok, "at": evaluated_at, "message": message, "counts": counts}
        }
        if dry_run:
            print(f"🔎 Espejo en Zenith (simulación): actualizaría penalty_status/"
                  f"{config['zenith_user_id']} y {len(days)} días: {[day for day, _ in days]}")
            return

        batch = self.db.batch()
        pending = 0
        for date_str, audit in days:
            data = {
                "date": date_str,
                "status": audit["status"],
                "amount": float(audit.get("penalty_amount") or 0.0),
                "refundedAmount": (float(audit["reverted_penalty_amount"])
                                   if audit.get("reverted_penalty_amount") is not None else None),
                "reason": audit.get("protection_reason"),
                "workoutId": audit.get("matched_workout_id"),
                "updatedAt": firestore.SERVER_TIMESTAMP
            }
            batch.set(status_ref.collection("days").document(date_str), data)
            pending += 1
            if pending == 400:
                batch.commit()
                batch = self.db.batch()
                pending = 0
        # Publicar el estado al final permite reintentar la carga inicial si falla un lote.
        batch.set(status_ref, status)
        batch.commit()

    def get_weekly_plan(self, user_id: str) -> Dict[str, Any]:
        """
        Obtiene el plan semanal del usuario desde ZenithFit Firestore.
        Retorna el documento de planificación. Admite el esquema plano antiguo
        y el esquema multisemana actual (startDate + weeks).
        "0" = Domingo, "1" = Lunes, ..., "6" = Sábado.
        Si weekly_plans está vacío, busca en la plantilla más reciente de weekly_templates.
        """
        doc_ref = self.db.collection("weekly_plans").document(user_id)
        doc = doc_ref.get()
        
        plan: Dict[str, Any] = {}
        if doc.exists:
            data = doc.to_dict() or {}
            if isinstance(data.get("weeks"), dict) and data["weeks"]:
                # Conservar metadatos y todas las semanas para que el evaluador
                # seleccione la correcta para cada fecha histórica.
                plan = data
            else:
                for day in range(7):
                    day_str = str(day)
                    plan[day_str] = data.get(day_str)

        # Si el plan actual no tiene ningún día activo, buscar en weekly_templates como fallback
        weeks = plan.get("weeks") if isinstance(plan, dict) else None
        has_active_days = (
            any(
                bool(routine)
                for week in weeks.values()
                if isinstance(week, dict)
                for routine in week.values()
            )
            if isinstance(weeks, dict)
            else any(bool(plan.get(str(day))) for day in range(7))
        )
        if not has_active_days:
            templates_ref = self.db.collection("weekly_templates")
            query = templates_ref.where(filter=FieldFilter("userId", "==", user_id)).limit(10)
            docs = list(query.stream())
            if docs:
                # Ordenar por campo temporal de forma descendente si existe (updatedAt, createdAt, timestamp)
                def extract_timestamp(d):
                    data = d.to_dict() or {}
                    ts = data.get("updatedAt") or data.get("createdAt") or data.get("updated_at") or data.get("created_at") or data.get("timestamp")
                    if hasattr(ts, "timestamp"):
                        return ts.timestamp()
                    if isinstance(ts, (int, float)):
                        return float(ts)
                    if isinstance(ts, str):
                        try:
                            return datetime.fromisoformat(ts).timestamp()
                        except Exception:
                            pass
                    return 0.0

                has_timestamps = any(extract_timestamp(d) > 0 for d in docs)
                if has_timestamps:
                    docs.sort(key=extract_timestamp, reverse=True)
                else:
                    # Criterio determinista por ID de documento
                    docs.sort(key=lambda d: d.id, reverse=True)
                    print("⚠️ Advertencia: No se encontró campo temporal explícito en weekly_templates; se usará ordenación determinista por ID.")

                tpl_data = docs[0].to_dict() or {}
                tpl_plan = tpl_data.get("plan", {})
                if isinstance(tpl_plan, dict) and isinstance(tpl_plan.get("weeks"), dict):
                    plan = tpl_plan
                else:
                    for day in range(7):
                        day_str = str(day)
                        plan[day_str] = tpl_plan.get(day_str)

        return plan

    def get_user_workouts(self, user_id: str, start_date: datetime, end_date: datetime) -> List[Dict[str, Any]]:
        """
        Obtiene los entrenamientos realizados por el usuario entre start_date y end_date.
        """
        workouts_ref = self.db.collection("workouts")
        query = workouts_ref.where(filter=FieldFilter("userId", "==", user_id))
        
        docs = query.stream()
        results = []

        for doc in docs:
            data = doc.to_dict() or {}
            workout_id = doc.id

            if not is_valid_completed_workout(data):
                continue

            raw_date = data.get("date") or data.get("completedAt") or data.get("createdAt")
            
            w_date = None
            if isinstance(raw_date, datetime):
                w_date = raw_date
            elif hasattr(raw_date, "to_datetime"):
                w_date = raw_date.to_datetime()
            elif isinstance(raw_date, str):
                try:
                    w_date = datetime.fromisoformat(raw_date.replace("Z", "+00:00"))
                except ValueError:
                    continue

            if w_date:
                # Si w_date es naive, interpretarlo en APP_TIMEZONE (Europe/Madrid)
                if w_date.tzinfo is None:
                    w_date = w_date.replace(tzinfo=APP_TIMEZONE)
                else:
                    w_date = w_date.astimezone(APP_TIMEZONE)

                # Asegurar que start_date y end_date estén en APP_TIMEZONE para la comparación
                start_tz = start_date.astimezone(APP_TIMEZONE) if start_date.tzinfo else start_date.replace(tzinfo=APP_TIMEZONE)
                end_tz = end_date.astimezone(APP_TIMEZONE) if end_date.tzinfo else end_date.replace(tzinfo=APP_TIMEZONE)

                if start_tz <= w_date <= end_tz:
                    results.append({
                        "id": workout_id,
                        "date": w_date,
                        "title": data.get("title", "Entrenamiento"),
                        "raw_data": data
                    })

        # Ordenar entrenamientos cronológicamente
        results.sort(key=lambda x: x["date"])
        return results

    def list_users(self) -> List[Dict[str, str]]:
        """Obtiene la lista de usuarios de ZenithFit para la CLI de configuración."""
        users_ref = self.db.collection("users")
        docs = users_ref.stream()
        users = []
        for doc in docs:
            data = doc.to_dict() or {}
            users.append({
                "uid": doc.id,
                "email": data.get("email", ""),
                "displayName": data.get("displayName", doc.id)
            })
        return users

    def get_streak_protections(self, user_id: str) -> Dict[str, Dict[str, Any]]:
        """
        Obtiene las protecciones de racha del usuario en ZenithFit:
        streak_protections/{user_id}/entries/{dateId (YYYY-MM-DD)}
        Retorna diccionario indexado por date_str (YYYY-MM-DD):
        { "2026-09-02": {"reason": "sick", "date": "2026-09-02", ...} }
        """
        if not user_id:
            return {}

        entries_ref = self.db.collection("streak_protections").document(user_id).collection("entries")
        docs = entries_ref.stream()

        protections = {}
        for doc in docs:
            data = doc.to_dict() or {}
            date_key = str(data.get("date") or doc.id)
            protections[date_key] = {
                "id": doc.id,
                "date": date_key,
                "reason": data.get("reason", "other"),
                "notes": data.get("notes", ""),
                "raw_data": data
            }

        return protections

