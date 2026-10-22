from typing import List, Dict, Any, Tuple, Optional, Set
from datetime import datetime, date, timedelta, time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from src.exceptions import WorkerError, ValidationError
from src.types import WorkoutValidity, CompletedMatch, ProtectedMatch, EvaluationResult

try:
    APP_TIMEZONE = ZoneInfo("Europe/Madrid")
except ZoneInfoNotFoundError as e:
    raise WorkerError("No se encontró la zona horaria 'Europe/Madrid'. Instala el paquete 'tzdata' mediante: pip install tzdata") from e



def plan_for_date(day_date: date, weekly_plan: Dict[str, Any]) -> Dict[str, Any]:
    if "_versions" not in weekly_plan:
        return weekly_plan
    versions = weekly_plan["_versions"]
    monday = (day_date - timedelta(days=day_date.weekday())).isoformat()
    candidates = [key for key in versions if key <= monday]
    # Un hueco histórico no autoriza multas con el plan actual.
    return versions[max(candidates)] if candidates else {}


def cycle_week(day_date: date, weekly_plan: Dict[str, Any]) -> Dict[str, Any]:
    weekly_plan = plan_for_date(day_date, weekly_plan)
    weeks = weekly_plan.get("weeks")
    if not isinstance(weeks, dict):
        return weekly_plan
    try:
        start = date.fromisoformat(weekly_plan.get("startDate") or weekly_plan.get("start_date"))
        count = max(1, weekly_plan.get("weeksCount") or len(weeks) or 1)
        manual = weekly_plan.get("manualActiveWeek")
        index = (manual if isinstance(manual, (int, float)) and not isinstance(manual, bool) and manual >= 0
                 else ((day_date - timedelta(days=day_date.weekday())) - (start - timedelta(days=start.weekday()))).days // 7) % count
        week = weeks.get(str(int(index)), weeks.get(int(index), {})) if index % 1 == 0 else {}
        return week if isinstance(week, dict) else {}
    except (TypeError, ValueError):
        return {}


def is_deload_week(day_date, weekly_plan):
    return cycle_week(day_date, weekly_plan).get("deload") is True


def weekly_quota(day_date, weekly_plan):
    monday = day_date - timedelta(days=day_date.weekday())
    count = sum(is_day_scheduled(monday + timedelta(days=i), weekly_plan) for i in range(7))
    return (count + 1) // 2 if is_deload_week(day_date, weekly_plan) else count


def get_scheduled_routine(day_date: date, weekly_plan: Dict[str, Any]) -> Optional[str]:
    """
    Devuelve la rutina asignada a una fecha concreta.

    Soporta tanto el esquema histórico plano (claves "0" a "6") como el
    esquema multisemana actual de ZenithFit::

        {"startDate": "YYYY-MM-DD", "weeks": {"0": {...}, "1": {...}}}

    En planes multisemana el ciclo se alinea al lunes de ``startDate`` y rota
    según ``weeksCount``, contando las semanas ausentes como vacías.
    ``manualActiveWeek`` fija la semana para cualquier fecha desde el inicio.

    Python weekday(): Lun=0, Mar=1, Mié=2, Jue=3, Vie=4, Sáb=5, Dom=6.
    En ZenithFit: Dom="0", Lun="1", Mar="2", Mié="3", Jue="4", Vie="5", Sáb="6".
    """
    weekly_plan = plan_for_date(day_date, weekly_plan)
    zenith_day_map = {
        0: "1", # Lunes
        1: "2", # Martes
        2: "3", # Miércoles
        3: "4", # Jueves
        4: "5", # Viernes
        5: "6", # Sábado
        6: "0", # Domingo
    }
    zenith_day_str = zenith_day_map[day_date.weekday()]

    weeks = weekly_plan.get("weeks")
    if isinstance(weeks, dict):
        start_date_raw = weekly_plan.get("startDate") or weekly_plan.get("start_date")
        try:
            plan_start = datetime.strptime(str(start_date_raw), "%Y-%m-%d").date()
        except (TypeError, ValueError):
            return None

        if day_date < plan_start:
            return None

        weeks_count = max(1, weekly_plan.get("weeksCount") or len(weeks) or 1)
        manual_week = weekly_plan.get("manualActiveWeek")
        if isinstance(manual_week, (int, float)) and not isinstance(manual_week, bool) and manual_week >= 0:
            selected_week = manual_week % weeks_count
        else:
            start_monday = plan_start - timedelta(days=plan_start.weekday())
            target_monday = day_date - timedelta(days=day_date.weekday())
            elapsed_weeks = (target_monday - start_monday).days // 7
            selected_week = elapsed_weeks % weeks_count

        if selected_week % 1 != 0:
            return None
        selected_week = int(selected_week)
        week = weeks.get(str(selected_week), weeks.get(selected_week, {}))
        if not isinstance(week, dict):
            return None
        return week.get(zenith_day_str, week.get(int(zenith_day_str)))

    return weekly_plan.get(zenith_day_str)


def is_day_scheduled(day_date: date, weekly_plan: Dict[str, Any]) -> bool:
    """Comprueba si una fecha concreta tenía una rutina asignada."""
    return bool(get_scheduled_routine(day_date, weekly_plan))


def get_deadline_for_scheduled_day(scheduled_date: date) -> datetime:
    """
    El plazo para el día S vence el día S+1 a las 23:59:59.999999 en Europe/Madrid.
    """
    next_day = scheduled_date + timedelta(days=1)
    return datetime.combine(next_day, time(23, 59, 59, 999999), tzinfo=APP_TIMEZONE)


def normalize_datetime_to_madrid(dt_val: Any) -> Optional[datetime]:
    """Convierte un datetime o ISO string a datetime consciente en Europe/Madrid."""
    if dt_val is None:
        return None
    if isinstance(dt_val, str):
        try:
            dt_val = datetime.fromisoformat(dt_val.replace("Z", "+00:00"))
        except ValueError:
            return None
    if hasattr(dt_val, "to_datetime"):
        dt_val = dt_val.to_datetime()
    if isinstance(dt_val, datetime):
        if dt_val.tzinfo is None:
            return dt_val.replace(tzinfo=APP_TIMEZONE)
        return dt_val.astimezone(APP_TIMEZONE)
    return None


def classify_workout_validity(workout_data: Dict[str, Any]) -> WorkoutValidity:
    """
    Clasifica un documento de entrenamiento en VALID, INVALID o AMBIGUOUS:
    - Documento vacío -> INVALID
    - Estado cancelled, draft, in_progress, abandoned, pending -> INVALID
    - Estado explícito completed, finished, done, completado y fecha válida -> VALID
    - Estado no reconocido -> AMBIGUOUS
    - Sin estado: fecha válida + evidencia significativa (exercises, series, completedAt) -> VALID.
      De lo contrario -> AMBIGUOUS.
    """
    if not workout_data:
        return WorkoutValidity.INVALID

    status_raw = workout_data.get("status") or workout_data.get("state")
    raw_date = workout_data.get("date") or workout_data.get("completedAt") or workout_data.get("createdAt")
    has_valid_date = normalize_datetime_to_madrid(raw_date) is not None

    if status_raw is not None:
        status_str = str(status_raw).lower().strip()
        if status_str in ["cancelled", "canceled", "draft", "pending", "in_progress", "abandoned"]:
            return WorkoutValidity.INVALID
        elif status_str in ["completed", "finished", "done", "completado"]:
            return WorkoutValidity.VALID if has_valid_date else WorkoutValidity.INVALID
        else:
            return WorkoutValidity.AMBIGUOUS

    # Sin estado explícito
    if not has_valid_date:
        return WorkoutValidity.INVALID

    has_evidence = bool(
        workout_data.get("exercises") or
        workout_data.get("series") or
        workout_data.get("completedAt") or
        workout_data.get("workout_data")
    )
    if has_evidence:
        return WorkoutValidity.VALID
    
    # Si solo tiene fecha o título simple sin evidencia clara de finalización
    return WorkoutValidity.AMBIGUOUS


def evaluate_workouts(
    weekly_plan: Dict[str, Any],
    workouts: List[Dict[str, Any]],
    audited_dates: Dict[str, Dict[str, Any]],
    current_time: datetime,
    lookback_days: int = 30,
    start_date: Optional[date] = None,
    min_start_date: date = date(2026, 7, 27),
    ignore_min_date: bool = False,
    streak_protections: Optional[Dict[str, Dict[str, Any]]] = None,
    flexible_weekly: bool = False
) -> EvaluationResult:

    """
    Evalúa los entrenamientos realizados contra los días programados.
    Garantiza idempotencia real sin reutilizar entrenamientos consumidos.
    Soporta protecciones de racha (streak_protections), reversiones retroactivas
    y cuota flexible semanal (flexible_weekly=True) con detección de déficit inevitable.
    """
    if streak_protections is None:
        streak_protections = {}

    result = EvaluationResult(
        completed=[],
        penalized=[],
        protected=[],
        refunded=[],
        legacy_backfills=[],
        warnings=[],
        errors=[],
        ambiguous_workouts=[]
    )

    current_time_madrid = normalize_datetime_to_madrid(current_time)
    if current_time_madrid is None:
        current_time_madrid = datetime.now(APP_TIMEZONE)

    today = current_time_madrid.date()

    if start_date is None:
        start_date = today - timedelta(days=lookback_days)

    if not ignore_min_date and start_date < min_start_date:
        start_date = min_start_date

    # 1. Detectar devoluciones retroactivas: días auditados como MULTADO que ahora tienen protección
    for date_str, audit in audited_dates.items():
        if audit.get("status") == "MULTADO" and date_str in streak_protections:
            try:
                d_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
                if d_obj >= start_date:
                    prot_info = streak_protections[date_str]
                    result.refunded.append(ProtectedMatch(
                        scheduled_date=d_obj,
                        reason=prot_info.get("reason", "other")
                    ))
            except ValueError:
                pass

    # 2. Extraer entrenamientos consumidos y auditorías antiguas
    consumed_workout_ids: Set[str] = set()
    legacy_completed_dates: List[date] = []

    for date_str, audit in audited_dates.items():
        matched_id = audit.get("matched_workout_id")
        status = audit.get("status")
        if matched_id:
            consumed_workout_ids.add(str(matched_id))
        elif status == "COMPLETADO":
            try:
                dt_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
                legacy_completed_dates.append(dt_obj)
            except ValueError:
                pass

    legacy_completed_dates.sort()

    # 3. Filtrar y clasificar todos los entrenamientos
    available_workouts = []
    for w in workouts:
        w_id = str(w["id"])
        raw_data = dict(w.get("raw_data") or w)
        if "date" not in raw_data and "date" in w:
            raw_data["date"] = w["date"]
        validity = classify_workout_validity(raw_data)

        if validity == WorkoutValidity.INVALID:
            continue
        elif validity == WorkoutValidity.AMBIGUOUS:
            result.ambiguous_workouts.append(w_id)
            err_msg = f"Entrenamiento ambiguo detectado '{w_id}' sin estado ni evidencia clara. Se bloquea la evaluación para evitar movimientos económicos incorrectos."
            result.errors.append(err_msg)
            continue

        w_dt = normalize_datetime_to_madrid(w.get("date") or raw_data.get("date"))
        if w_dt is not None:
            available_workouts.append({
                "id": w_id,
                "date": w_dt,
                "used": w_id in consumed_workout_ids
            })

    available_workouts.sort(key=lambda x: x["date"])

    # Si se detectaron entrenamientos ambiguos, detener la evaluación
    if result.errors:
        return result

    # 4. Reconciliación determinista de auditorías antiguas COMPLETADO
    for s_date in legacy_completed_dates:
        window_start = datetime.combine(s_date, time(0, 0, 0), tzinfo=APP_TIMEZONE)
        window_end = get_deadline_for_scheduled_day(s_date)

        matched_w = None
        for w in available_workouts:
            if not w["used"] and window_start <= w["date"] <= window_end:
                matched_w = w
                break

        if matched_w is not None:
            matched_w["used"] = True
            result.legacy_backfills.append(CompletedMatch(scheduled_date=s_date, workout_id=matched_w["id"]))
        else:
            err_msg = (
                f"No se pudo reconciliar deterministamente la auditoría antigua del día {s_date.strftime('%Y-%m-%d')}: "
                "no hay entrenamientos disponibles dentro de su ventana."
            )
            result.errors.append(err_msg)

    if result.errors:
        return result

    # 5. Identificar días programados pendientes cuya ventana venció
    expired_scheduled_days: List[date] = []
    scheduled_days_found = 0
    curr = start_date
    while curr <= today:
        date_str = curr.strftime("%Y-%m-%d")
        if is_day_scheduled(curr, weekly_plan):
            scheduled_days_found += 1
            deadline = get_deadline_for_scheduled_day(curr)
            if current_time_madrid > deadline and date_str not in audited_dates:
                expired_scheduled_days.append(curr)
        curr += timedelta(days=1)

    if scheduled_days_found == 0:
        result.errors.append(
            "No se encontró ningún día programado en el rango evaluado. "
            "Se bloquea la ejecución porque el plan semanal puede estar vacío o usar un esquema no compatible."
        )
        return result

    expired_scheduled_days.sort()

    # Rastrear qué protecciones de racha ya han sido utilizadas (incluyendo reembolsos)
    used_streak_protections: Set[str] = set()
    for ref_item in result.refunded:
        used_streak_protections.add(ref_item.scheduled_date.strftime("%Y-%m-%d"))

    # 6. Algoritmo Semanal Flexible (Any-Day Quota) con Detección de Déficit Inevitable
    for s_date in expired_scheduled_days:
        date_str = s_date.strftime("%Y-%m-%d")
        window_start = datetime.combine(s_date, time(0, 0, 0), tzinfo=APP_TIMEZONE)
        window_end = get_deadline_for_scheduled_day(s_date)
        monday_week = s_date - timedelta(days=s_date.weekday())
        sunday_week = monday_week + timedelta(days=6)
        week_start_dt = datetime.combine(monday_week, time(0, 0, 0), tzinfo=APP_TIMEZONE)
        week_end_dt = datetime.combine(sunday_week, time(23, 59, 59, 999999), tzinfo=APP_TIMEZONE)

        deload = is_deload_week(s_date, weekly_plan)
        week_flexible = flexible_weekly or deload
        if deload:
            scheduled = [monday_week + timedelta(days=i) for i in range(7)
                         if is_day_scheduled(monday_week + timedelta(days=i), weekly_plan)]
            exempted = sum(1 for d, audit in audited_dates.items()
                           if monday_week.isoformat() <= d <= sunday_week.isoformat()
                           and audit.get("status") == "PROTEGIDO" and audit.get("protection_reason") == "deload")
            remaining = [d for d in scheduled if d.isoformat() not in audited_dates]
            exempt_count = max(0, len(scheduled) - weekly_quota(s_date, weekly_plan) - exempted)
            if s_date in sorted(remaining, reverse=True)[:exempt_count]:
                result.protected.append(ProtectedMatch(scheduled_date=s_date, reason="deload"))
                continue

        # 6.1 Protección de racha directa: si el día programado tiene protección explícita,
        # se respeta sin consumir entrenamientos realizados.
        if date_str in streak_protections and date_str not in used_streak_protections:
            used_streak_protections.add(date_str)
            prot_info = streak_protections[date_str]
            result.protected.append(ProtectedMatch(scheduled_date=s_date, reason=prot_info.get("reason", "other")))
            continue

        # 6.2 Intento de coincidencia directa de entreno en ventana (s_date -> s_date+1)
        matched_w = None
        for w in available_workouts:
            if not w["used"] and window_start <= w["date"] <= window_end and (not deload or w["date"] <= week_end_dt):
                matched_w = w
                break

        # 6.3 Si flexible_weekly está activo y no hay entreno en la ventana directa,
        # buscar cualquier entreno libre de la misma semana (Lun 00:00 -> Dom 23:59)
        if matched_w is None and week_flexible:
            for w in available_workouts:
                if not w["used"] and week_start_dt <= w["date"] <= week_end_dt:
                    matched_w = w
                    break

        if matched_w is not None:
            matched_w["used"] = True
            result.completed.append(CompletedMatch(scheduled_date=s_date, workout_id=matched_w["id"]))
            continue

        # 6.4 En modo flexible, comprobar si hay alguna protección de racha no consumida en la misma semana
        if week_flexible:
            matched_prot_date = None
            for p_str in streak_protections:
                if p_str not in used_streak_protections:
                    try:
                        p_dt = datetime.strptime(p_str, "%Y-%m-%d").date()
                        if monday_week <= p_dt <= sunday_week:
                            matched_prot_date = p_str
                            break
                    except ValueError:
                        pass
            if matched_prot_date is not None:
                used_streak_protections.add(matched_prot_date)
                prot_info = streak_protections[matched_prot_date]
                result.protected.append(ProtectedMatch(scheduled_date=s_date, reason=prot_info.get("reason", "other")))
                continue

        # 6.5 Si no se ha resuelto con entreno ni protección:
        if not week_flexible:
            result.penalized.append(s_date)
        else:
            # 6.6 Evaluación de Imposibilidad Matemática de Cumplir la Cuota Semanal:
            if today > sunday_week:
                result.penalized.append(s_date)
            else:
                # Cuántos días programados totales tiene esta semana
                total_scheduled_in_week = sum(
                    1 for i in range(7)
                    if is_day_scheduled(monday_week + timedelta(days=i), weekly_plan)
                )

                # Cuántos ya están resueltos (completados o protegidos) en ejecuciones previas de esta semana
                previously_resolved_in_week = 0
                previously_penalized_in_week = 0
                for aud_d_str, aud in audited_dates.items():
                    try:
                        aud_d = datetime.strptime(aud_d_str, "%Y-%m-%d").date()
                    except ValueError:
                        continue
                    if monday_week <= aud_d <= sunday_week:
                        st = aud.get("status")
                        if st in ["COMPLETADO", "PROTEGIDO", "GRACIA"]:
                            previously_resolved_in_week += 1
                        elif st == "MULTADO":
                            # Si fue multado pero se está reembolsando en esta ejecución, no cuenta como penalizado
                            if not any(r.scheduled_date == aud_d for r in result.refunded):
                                previously_penalized_in_week += 1

                # Total resueltos en la semana: previos + los resueltos en esta ejecución
                resolved_count = (
                    previously_resolved_in_week
                    + sum(1 for r in result.refunded if monday_week <= r.scheduled_date <= sunday_week)
                    + sum(1 for m in result.completed if monday_week <= m.scheduled_date <= sunday_week)
                    + sum(1 for p in result.protected if monday_week <= p.scheduled_date <= sunday_week)
                )

                # Días en los que aún es posible entrenar desde hoy hasta el domingo:
                future_available_days = max(0, (sunday_week - today).days)
                today_has_workout = any(
                    datetime.combine(today, time(0, 0, 0), tzinfo=APP_TIMEZONE) <= w["date"] <= datetime.combine(today, time(23, 59, 59, 999999), tzinfo=APP_TIMEZONE)
                    for w in available_workouts
                )
                if not today_has_workout and today <= sunday_week:
                    future_available_days += 1

                unused_workouts_in_week = sum(
                    1 for w in available_workouts
                    if not w["used"] and week_start_dt <= w["date"] <= week_end_dt
                )

                # Protecciones libres en la misma semana que no se hayan asignado todavía
                unused_protections_in_week = 0
                for p_str in streak_protections:
                    if p_str not in used_streak_protections:
                        try:
                            p_dt = datetime.strptime(p_str, "%Y-%m-%d").date()
                            if monday_week <= p_dt <= sunday_week:
                                unused_protections_in_week += 1
                        except ValueError:
                            pass

                # Máximo total de entrenamientos o justificaciones alcanzables esta semana
                max_achievable = resolved_count + future_available_days + unused_workouts_in_week + unused_protections_in_week
                if deload:
                    covered = exempted + sum(1 for p in result.protected
                        if monday_week <= p.scheduled_date <= sunday_week and p.reason == "deload")
                    max_achievable += max(0, total_scheduled_in_week - weekly_quota(s_date, weekly_plan) - covered)

                # Cuántas multas ya existen en la semana (previas + asignadas en esta ejecución antes de s_date)
                already_penalized_in_week = (
                    previously_penalized_in_week
                    + sum(1 for pen_d in result.penalized if monday_week <= pen_d < s_date)
                )

                # Si el máximo alcanzable es inferior a la cuota total, y aún no hemos
                # penalizado suficientes sesiones para compensar el déficit inevitable:
                inevitable_deficit = max(0, total_scheduled_in_week - max_achievable)
                if inevitable_deficit > already_penalized_in_week:
                    result.penalized.append(s_date)

    return result

