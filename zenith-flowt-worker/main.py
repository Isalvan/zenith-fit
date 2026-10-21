import sys
import os
os.environ["PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION"] = "python"
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

import argparse
from datetime import date, datetime, timezone, timedelta, time
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Tuple, Optional, List

# Añadir el directorio raíz al path de Python
sys.path.insert(0, str(Path(__file__).resolve().parent))

from src.exceptions import WorkerError, ValidationError
from src.types import OperationStatus, EvaluationResult, CompletedMatch, ProtectedMatch
from src.config import load_config, validate_config
from src.firebase_client import get_firebase_clients
from src.flowt_service import FlowtService
from src.zenith_service import ZenithService
from src.evaluator import evaluate_workouts, is_day_scheduled, get_deadline_for_scheduled_day, APP_TIMEZONE



def phase_1_load_and_validate(dry_run: bool, lookback_days: Optional[int] = None) -> Tuple[Optional[dict], Optional[FlowtService], Optional[ZenithService], int]:
    """FASE 1: Carga y validación estricta de configuración y conexión a Firebase."""
    config = load_config()
    if lookback_days is not None:
        config["lookback_days"] = lookback_days

    if not validate_config(config):
        print("\n❌ La configuración no es válida o está incompleta.")
        return None, None, None, 1

    try:
        flowt_db, zenith_db = get_firebase_clients(
            config.get("flowt_key_path"),
            config.get("zenith_key_path")
        )
        flowt_service = FlowtService(flowt_db)
        zenith_service = ZenithService(zenith_db)
        return config, flowt_service, zenith_service, 0
    except Exception as e:
        print(f"❌ Error al conectar a Firebase: {e}")
        return None, None, None, 1


def phase_2_evaluate(
    config: dict,
    flowt_service: FlowtService,
    zenith_service: ZenithService,
    lookback_days: int,
    ignore_min_date: bool,
    verbose: bool = False,
    mirror_context: Optional[dict] = None
) -> Tuple[Optional[EvaluationResult], int]:
    """FASE 2: Lectura de datos y evaluación pura (Fail-Closed)."""
    zenith_user_id = config["zenith_user_id"]
    flowt_user_id = config["flowt_user_id"]
    plan_effective_from_str = config.get("plan_effective_from", "2026-07-27")
    
    try:
        min_start_date = datetime.strptime(plan_effective_from_str, "%Y-%m-%d").date()
    except ValueError:
        print(f"❌ Fecha de vigencia del plan inválida '{plan_effective_from_str}'.")
        return None, 1

    current_time = datetime.now(APP_TIMEZONE)
    today = current_time.date()
    start_date_local = today - timedelta(days=lookback_days)
    
    start_dt_local = datetime.combine(start_date_local, time(0, 0, 0), tzinfo=APP_TIMEZONE)
    query_start_dt = start_dt_local - timedelta(days=2)

    try:
        weekly_plan = zenith_service.get_weekly_plan(zenith_user_id)
        workouts = zenith_service.get_user_workouts(zenith_user_id, query_start_dt, current_time)
        streak_protections = zenith_service.get_streak_protections(zenith_user_id)
        audited_dates = flowt_service.get_audited_dates(flowt_user_id)
        if mirror_context is not None:
            mirror_context.update(weekly_plan=weekly_plan, today=today)
    except Exception as e:
        print(f"❌ Error al leer datos de ZenithFit/Flowt: {e}")
        return None, 1

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited_dates,
        current_time,
        lookback_days=lookback_days,
        start_date=start_date_local,
        min_start_date=min_start_date,
        ignore_min_date=ignore_min_date,
        streak_protections=streak_protections,
        flexible_weekly=config.get("flexible_weekly", True)
    )


    if verbose:
        effective_start = start_date_local if ignore_min_date else max(start_date_local, min_start_date)
        scheduled_dates = []
        pending_dates = []
        curr = effective_start
        while curr <= today:
            if is_day_scheduled(curr, weekly_plan):
                scheduled_dates.append(curr)
                if current_time <= get_deadline_for_scheduled_day(curr):
                    pending_dates.append(curr)
            curr += timedelta(days=1)

        plan_kind = "multisemana" if isinstance(weekly_plan.get("weeks"), dict) else "plano"
        print("\n🔎 DIAGNÓSTICO VERBOSE:")
        print(f"   • UID Zenith: {zenith_user_id}")
        print(f"   • UID Flowt: {flowt_user_id}")
        print(f"   • Hora de evaluación: {current_time.isoformat()}")
        print(f"   • Rango efectivo: {effective_start} → {today}")
        print(f"   • Formato del plan: {plan_kind}")
        if plan_kind == "multisemana":
            print(f"   • Inicio del plan: {weekly_plan.get('startDate')}")
            print(f"   • Semanas detectadas: {sorted(weekly_plan.get('weeks', {}).keys())}")
        print(f"   • Días programados: {[d.isoformat() for d in scheduled_dates]}")
        print(f"   • Entrenamientos válidos leídos: {[(w['id'], w['date'].isoformat()) for w in workouts]}")
        print(f"   • Protecciones de racha detectadas: {list(streak_protections.keys())}")
        print(f"   • Días ya auditados: {sorted(audited_dates.keys())}")
        print(f"   • Ventanas todavía abiertas: {[d.isoformat() for d in pending_dates]}")
        print(f"   • Completados nuevos: {[(m.scheduled_date.isoformat(), m.workout_id) for m in result.completed]}")
        print(f"   • Días protegidos nuevos: {[(p.scheduled_date.isoformat(), p.reason) for p in result.protected]}")
        print(f"   • Devoluciones / Reversiones: {[(r.scheduled_date.isoformat(), r.reason) for r in result.refunded]}")
        print(f"   • Multas pendientes: {[d.isoformat() for d in result.penalized]}")
        print(f"   • Backfills pendientes: {[(m.scheduled_date.isoformat(), m.workout_id) for m in result.legacy_backfills]}")

    if result.errors:
        if mirror_context is not None:
            mirror_context["message"] = f"Fase 2 (evaluación): {result.errors[0]}"
        print("\n❌ ERRORES DE EVALUACIÓN BLOQUEANTES:")
        for err in result.errors:
            print(f"   • {err}")
        print("\n⚠️ El proceso se detiene sin realizar escrituras para proteger los fondos.")
        return None, 1

    return result, 0


def phase_3_execute_backfills(
    flowt_service: FlowtService,
    user_id: str,
    legacy_backfills: List[CompletedMatch],
    dry_run: bool
) -> int:
    """FASE 3: Ejecutar todos los backfills antiguos de forma atómica. Detiene el proceso si alguno falla."""
    if not legacy_backfills:
        return 0

    print("\n🔄 Reconciliando auditorías antiguas:")
    for backfill in legacy_backfills:
        date_str = backfill.scheduled_date.strftime("%Y-%m-%d")
        try:
            status = flowt_service.backfill_legacy_audit(user_id, date_str, backfill.workout_id, dry_run=dry_run)
            print(f"   • Día {date_str}: Reconciliado con workout '{backfill.workout_id}' [{status.value}]")
        except Exception as e:
            print(f"   ❌ ERROR CRÍTICO en backfill para día {date_str}: {e}")
            print("⚠️ Se detiene la ejecución inmediatamente sin registrar completados ni aplicar multas.")
            return 1
    return 0


def phase_4_execute_refunds(
    flowt_service: FlowtService,
    user_id: str,
    refunds: List[ProtectedMatch],
    dry_run: bool
) -> int:
    """FASE 4: Revertir multas previas si se han registrado protecciones de racha retroactivas."""
    if not refunds:
        return 0

    print("\n↩️ REVIRTIENDO MULTAS POR PROTECCIÓN RETROACTIVA:")
    for ref_match in refunds:
        date_str = ref_match.scheduled_date.strftime("%Y-%m-%d")
        try:
            status, amount = flowt_service.refund_penalty(
                user_id=user_id,
                date_str=date_str,
                reason=ref_match.reason,
                dry_run=dry_run
            )
            print(f"   ✔ Día {date_str}: Multa de {amount:.2f}€ revertida ({ref_match.reason}) [{status.value}]")
        except Exception as e:
            print(f"   ❌ ERROR CRÍTICO al revertir multa del día {date_str}: {e}")
            print("⚠️ Se detiene la ejecución inmediatamente.")
            return 1
    return 0


def phase_5_execute_protected(
    flowt_service: FlowtService,
    user_id: str,
    protected_matches: List[ProtectedMatch],
    dry_run: bool
) -> int:
    """FASE 5: Registrar días protegidos/justificados (vacaciones/enfermedad) sin aplicar penalización."""
    if not protected_matches:
        return 0

    print("\n🛡️ Registrando días protegidos (exentos de penalización):")
    for match in protected_matches:
        date_str = match.scheduled_date.strftime("%Y-%m-%d")
        try:
            status = flowt_service.record_protected_audit(
                user_id=user_id,
                date_str=date_str,
                reason=match.reason,
                dry_run=dry_run
            )
            print(f"   ✔ Día {date_str}: Marcado como PROTEGIDO ({match.reason}) [{status.value}]")
        except Exception as e:
            print(f"   ❌ ERROR CRÍTICO al registrar protección para {date_str}: {e}")
            return 1
    return 0


def phase_6_execute_completed(
    flowt_service: FlowtService,
    user_id: str,
    completed_matches: List[CompletedMatch],
    dry_run: bool
) -> int:
    """FASE 6: Registrar todos los días cumplidos nuevos. Detiene el proceso si alguno falla."""
    if not completed_matches:
        return 0

    print("\n✅ Registrando días cumplidos:")
    for match in completed_matches:
        date_str = match.scheduled_date.strftime("%Y-%m-%d")
        try:
            status = flowt_service.record_completed_audit(user_id, date_str, match.workout_id, dry_run=dry_run)
            print(f"   ✔ Día {date_str}: Registrado como COMPLETADO con workout '{match.workout_id}' [{status.value}]")
        except Exception as e:
            print(f"   ❌ ERROR CRÍTICO al registrar día cumplido {date_str}: {e}")
            print("⚠️ Se detiene la ejecución inmediatamente sin aplicar multas.")
            return 1
    return 0


def phase_7_execute_penalties(
    flowt_service: FlowtService,
    user_id: str,
    source_hucha_id: str,
    target_hucha_id: str,
    penalty_amount: float,
    penalized_days: List[datetime.date],
    dry_run: bool,
    max_penalty_amount: float = 1000.0
) -> int:
    """FASE 7: Procesar multas financieramente."""
    if not penalized_days:
        return 0

    print("\n💸 APLICANDO MULTAS POR INCUMPLIMIENTO:")
    for p_day in penalized_days:
        date_str = p_day.strftime("%Y-%m-%d")
        print(f"   🚨 Día {date_str}: Procesando multa de {penalty_amount:.2f} €...")
        try:
            status, mov_id = flowt_service.apply_penalty(
                user_id=user_id,
                date_str=date_str,
                source_hucha_id=source_hucha_id,
                target_hucha_id=target_hucha_id,
                amount=penalty_amount,
                dry_run=dry_run,
                max_penalty_amount=max_penalty_amount
            )
            print(f"      -> [{status.value}] Movimiento ID: {mov_id}")
        except Exception as e:
            print(f"      ❌ ERROR al aplicar multa para {date_str}: {e}")
            return 1
    return 0


# Compatibilidad hacia atrás con nombres anteriores de fases
phase_4_execute_completed = phase_6_execute_completed
phase_5_execute_penalties = phase_7_execute_penalties



def _run_worker_phases(context: dict, dry_run: bool, lookback_days: Optional[int], ignore_min_date: bool, verbose: bool, mirror_only: bool = False) -> int:
    print("=" * 60)
    print(" 🚀  ZENITH-FLOWT WORKER - EJECUCIÓN DE EVALUACIÓN  🚀")
    if dry_run:
        print(" ⚠️  MODO SIMULACIÓN (--dry-run) ACTIVADO: No se modificarán datos")
    if ignore_min_date:
        print(" ⚠️  OPCIÓN --ignore-min-date ACTIVADA: Ignorando fecha de corte de seguridad")
    print("=" * 60)

    # FASE 1
    config, flowt_service, zenith_service, err1 = phase_1_load_and_validate(dry_run, lookback_days)
    if err1 != 0:
        return 1

    context.update(config=config, flowt_service=flowt_service, zenith_service=zenith_service)

    effective_lookback = int(config.get("lookback_days", 30))

    # FASE 2
    context["message"] = "Fase 2: no se pudo completar la lectura o evaluación de entrenamientos."
    eval_result, err2 = phase_2_evaluate(config, flowt_service, zenith_service, effective_lookback, ignore_min_date, verbose, mirror_context=context)
    if err2 != 0:
        return 1
    context["evaluation"] = eval_result

    # Recalcular y copiar el estado sin ejecutar escrituras en Flowt.
    if mirror_only:
        return 0

    flowt_user_id = config["flowt_user_id"]
    source_id = config["source_hucha_id"]
    target_id = config["target_hucha_id"]
    penalty_amount = float(config.get("penalty_amount", 10.0))

    # FASE 3: Backfills antiguos
    context["message"] = "Fase 3: falló la reconciliación de auditorías antiguas."
    err3 = phase_3_execute_backfills(flowt_service, flowt_user_id, eval_result.legacy_backfills, dry_run)
    if err3 != 0:
        return 1

    # FASE 4: Reversiones retroactivas por protecciones nuevas
    context["message"] = "Fase 4: falló la devolución de multas."
    err4 = phase_4_execute_refunds(flowt_service, flowt_user_id, eval_result.refunded, dry_run)
    if err4 != 0:
        return 1

    # FASE 5: Días protegidos nuevos
    context["message"] = "Fase 5: falló el registro de días protegidos."
    err5 = phase_5_execute_protected(flowt_service, flowt_user_id, eval_result.protected, dry_run)
    if err5 != 0:
        return 1

    # FASE 6: Entrenamientos completados
    context["message"] = "Fase 6: falló el registro de días completados."
    err6 = phase_6_execute_completed(flowt_service, flowt_user_id, eval_result.completed, dry_run)
    if err6 != 0:
        return 1

    # FASE 7: Multas pendientes
    context["message"] = "Fase 7: falló la aplicación de multas."
    rules_from = date.fromisoformat(config.get("rules_v2_from", "2026-10-26"))
    legacy_days = [d for d in eval_result.penalized if d < rules_from]
    err7 = phase_7_execute_penalties(flowt_service, flowt_user_id, source_id, target_id, penalty_amount,
                                   legacy_days, dry_run, config.get("max_penalty_amount", 1000.0))
    if err7 != 0:
        return 1
    if "weekly_plan" in context:
        context["message"] = "Fase V2: falló el cálculo o la aplicación de gracias, multas y recompensas."
        simulated = {}
        if dry_run:
            for match in eval_result.completed:
                simulated[match.scheduled_date.isoformat()] = {"status": "COMPLETADO", "penalty_amount": 0}
            for match in eval_result.protected + eval_result.refunded:
                simulated[match.scheduled_date.isoformat()] = {"status": "PROTEGIDO", "penalty_amount": 0}
        try:
            flowt_service.execute_rules_v2(config, context["weekly_plan"], context["today"],
                                         eval_result.penalized, dry_run=dry_run, simulated_audits=simulated)
        except Exception as e:
            print(f"❌ Error al aplicar reglas V2: {e}")
            return 1
    return 0


def run_worker(dry_run: bool = False, lookback_days: Optional[int] = None, ignore_min_date: bool = False, verbose: bool = False, mirror_only: bool = False) -> int:
    """Ejecuta las fases y el espejo: 0 éxito, 1 fallo de fases, 2 fallo del espejo."""
    context = {"evaluated_at": datetime.now(timezone.utc)}
    exit_code = 1
    try:
        exit_code = _run_worker_phases(context, dry_run, lookback_days, ignore_min_date, verbose, mirror_only)
    finally:
        if all(context.get(key) is not None for key in ("config", "flowt_service", "zenith_service")):
            try:
                config = context["config"]
                audits = context["flowt_service"].get_audited_dates(config["flowt_user_id"])
                message = context.get("message", "No se pudo completar la ejecución.")
                # Los mensajes tampoco deben exponer identificadores financieros.
                for key in ("flowt_user_id", "source_hucha_id", "target_hucha_id"):
                    if config.get(key):
                        message = message.replace(str(config[key]), "[omitido]")
                context["zenith_service"].update_penalty_mirror(
                    config, audits, context.get("evaluation"), context["evaluated_at"],
                    exit_code == 0, None if exit_code == 0 else message[:300], dry_run=dry_run,
                    rewards=context["flowt_service"].get_rewards(config["flowt_user_id"])
                )
            except Exception as e:
                print(f"❌ No se pudo actualizar el espejo en Zenith: {e}", file=sys.stderr)
                print("Reintenta con --mirror-only; las operaciones de Flowt ya realizadas se conservan.", file=sys.stderr)
                if exit_code == 0:
                    exit_code = 2

    if exit_code == 0:
        print("\n✨ PROCESO COMPLETADO EXITOSAMENTE (espejo incluido)\n")
    return exit_code


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Zenith-Flowt Worker")
    parser.add_argument("--dry-run", action="store_true", help="Simular ejecución sin modificar Firestore")
    parser.add_argument("--lookback", type=int, default=None, help="Días pasados a analizar (default: según config/entorno o 30)")
    parser.add_argument("--ignore-min-date", action="store_true", help="Ignorar la fecha de corte")
    parser.add_argument("--verbose", action="store_true", help="Mostrar el plan, fechas y decisiones de la evaluación")
    parser.add_argument("--mirror-only", action="store_true", help="Recalcular y actualizar solo el espejo, sin escrituras en Flowt")
    args = parser.parse_args()

    exit_code = run_worker(dry_run=args.dry_run, lookback_days=args.lookback, ignore_min_date=args.ignore_min_date, verbose=args.verbose, mirror_only=args.mirror_only)
    sys.exit(exit_code)
