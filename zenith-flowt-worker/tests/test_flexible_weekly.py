import pytest
from datetime import datetime, date, timedelta, time
from zoneinfo import ZoneInfo

from src.evaluator import evaluate_workouts, APP_TIMEZONE
from src.types import CompletedMatch


def test_flexible_weekly_rest_day_workout_covers_missed_day():
    """
    En modo flexible semanal:
    Si el usuario tiene programado Lunes (2026-08-03), pero entrena el Miércoles (2026-08-05, día de descanso),
    ese entreno del miércoles cubre la sesión de la semana y NO se multa el lunes.
    """
    weekly_plan = {"1": "routine_lunes"}
    monday = date(2026, 8, 3)
    wednesday = date(2026, 8, 5)

    workouts = [{
        "id": "w_wed",
        "date": datetime.combine(wednesday, time(18, 0, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-08-05"}
    }]
    audited = {}
    # Evaluamos el domingo al final de semana
    current_time = datetime(2026, 8, 9, 23, 59, 59, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited,
        current_time,
        start_date=monday,
        flexible_weekly=True
    )

    assert result.penalized == []
    assert len(result.completed) == 1
    assert result.completed[0].scheduled_date == monday
    assert result.completed[0].workout_id == "w_wed"


def test_flexible_weekly_impossible_quota_penalizes_as_soon_as_days_run_out():
    """
    Objetivo: 3 días a la semana (Lunes, Miércoles, Viernes).
    Si llega el Sábado por la mañana y el usuario lleva 0 entrenamientos:
    - Solo quedan Sábado y Domingo (2 días).
    - Máximo alcanzable: 2 sesiones.
    - Ya es matemáticamente imposible hacer 3 sesiones -> la 1ª sesión no recuperable se penaliza inmediatamente el Sábado.
    """
    # Semana: Lunes 2026-08-03 al Domingo 2026-08-09
    weekly_plan = {"1": "push", "3": "pull", "5": "legs"}
    monday = date(2026, 8, 3)
    workouts = []
    audited = {}

    # Sábado 2026-08-08 a las 02:00 (venció la ventana del viernes 2026-08-07)
    current_time = datetime(2026, 8, 8, 2, 0, 0, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited,
        current_time,
        start_date=monday,
        flexible_weekly=True
    )

    # El lunes 2026-08-03 ya es matemáticamente irrecuperable
    assert len(result.penalized) >= 1
    assert date(2026, 8, 3) in result.penalized


def test_flexible_weekly_grace_when_still_possible_to_achieve_quota():
    """
    Objetivo: 3 días (Lunes, Miércoles, Viernes).
    Si es Jueves por la mañana y el usuario lleva 0 entrenamientos:
    - Aún quedan Jueves, Viernes, Sábado y Domingo (4 días).
    - Aún es matemáticamente posible hacer 3 sesiones en esos 4 días.
    - Por tanto, el worker NO multa todavía el jueves por la mañana.
    """
    weekly_plan = {"1": "push", "3": "pull", "5": "legs"}
    monday = date(2026, 8, 3)
    workouts = []
    audited = {}

    # Jueves 2026-08-06 a las 02:00 (venció la ventana del lunes 2026-08-03)
    current_time = datetime(2026, 8, 6, 2, 0, 0, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited,
        current_time,
        start_date=monday,
        flexible_weekly=True
    )

    # Aún quedan 4 días para 3 sesiones -> NO se multa todavía
    assert result.penalized == []


def test_flexible_weekly_does_not_overpenalize_when_workouts_already_audited():
    """
    Objetivo: 3 días (Lunes, Miércoles, Viernes).
    El usuario entrenó el Miércoles (registrado como COMPLETADO en auditoría previa).
    El Sábado por la mañana:
    - Completados en la semana: 1.
    - Días restantes: 2 (Sábado y Domingo).
    - Máximo alcanzable: 1 + 2 = 3.
    - Por tanto, el Sábado NO debe penalizarse el Viernes ni el Miércoles.
    """
    weekly_plan = {"1": "push", "3": "pull", "5": "legs"}
    monday = date(2026, 8, 3)
    audited = {
        "2026-08-03": {"status": "COMPLETADO", "scheduled_date": "2026-08-03", "matched_workout_id": "w_wed"}
    }
    workouts = [{"id": "w_wed", "date": datetime(2026, 8, 5, 18, 0, tzinfo=APP_TIMEZONE), "raw_data": {"status": "completed"}}]

    # Sábado 2026-08-08 por la mañana
    current_time = datetime(2026, 8, 8, 4, 0, 0, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited,
        current_time,
        start_date=monday,
        flexible_weekly=True
    )

    # 1 completado + 2 días posibles = 3 alcanzables -> NO debe haber multas el sábado
    assert result.penalized == []


def test_flexible_weekly_does_not_double_penalize_days_already_fined():
    """
    Objetivo: 3 días (Lunes, Miércoles, Viernes).
    El usuario no ha entrenado.
    El Sábado ya se le multó por el Lunes (audited['2026-08-03'] = 'MULTADO').
    El Domingo por la mañana:
    - Máximo alcanzable: 0 + 1 (Domingo) = 1 sesión.
    - Déficit inevitable: 3 - 1 = 2 sesiones.
    - Multas previas ya aplicadas el sábado: 1.
    - Multas adicionales a aplicar el domingo: exactamente 1 (por el Miércoles).
    - El Viernes NO debe multarse todavía porque el Domingo está disponible para entrenar.
    """
    weekly_plan = {"1": "push", "3": "pull", "5": "legs"}
    monday = date(2026, 8, 3)
    audited = {
        "2026-08-03": {"status": "MULTADO", "scheduled_date": "2026-08-03"}
    }
    workouts = []

    # Domingo 2026-08-09 a las 04:00 (venció la ventana del viernes)
    current_time = datetime(2026, 8, 9, 4, 0, 0, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited,
        current_time,
        start_date=monday,
        flexible_weekly=True
    )

    # Solo debe generarse 1 multa adicional el domingo (por el miércoles), no dos
    assert result.penalized == [date(2026, 8, 5)]


def test_flexible_weekly_streak_protection_does_not_consume_workout():
    """
    Objetivo: 3 días (Lunes, Miércoles, Viernes).
    Lunes tiene una protección de racha (enfermedad).
    Martes el usuario entrena (w_tue), y Sábado entrena (w_sat).
    Total cubiertos: 1 protección + 2 entrenamientos = 3/3 cumplidos.
    El entreno del martes no debe consumirse en el lunes (ya protegido),
    sino guardarse para el miércoles.
    """
    weekly_plan = {"1": "push", "3": "pull", "5": "legs"}
    monday = date(2026, 8, 3)
    streak_protections = {
        "2026-08-03": {"date": "2026-08-03", "reason": "sick"}
    }
    workouts = [
        {"id": "w_tue", "date": datetime(2026, 8, 4, 18, 0, tzinfo=APP_TIMEZONE), "raw_data": {"status": "completed"}},
        {"id": "w_sat", "date": datetime(2026, 8, 8, 18, 0, tzinfo=APP_TIMEZONE), "raw_data": {"status": "completed"}}
    ]

    current_time = datetime(2026, 8, 10, 4, 0, 0, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited_dates={},
        current_time=current_time,
        start_date=monday,
        streak_protections=streak_protections,
        flexible_weekly=True
    )

    assert result.penalized == []
    assert len(result.protected) == 1
    assert result.protected[0].scheduled_date == monday
    assert len(result.completed) == 2


def test_flexible_weekly_streak_protection_on_rest_day_covers_uncompleted_scheduled_day():
    """
    Objetivo: 3 días (Lunes, Miércoles, Viernes).
    Martes (día de descanso en el plan) se registra una protección por enfermedad.
    Jueves y Sábado se realizan entrenamientos.
    Total: 1 protección en la semana + 2 entrenamientos = 3 sesiones cubiertas.
    No debe penalizarse ningún día de la semana.
    """
    weekly_plan = {"1": "push", "3": "pull", "5": "legs"}
    monday = date(2026, 8, 3)
    streak_protections = {
        "2026-08-04": {"date": "2026-08-04", "reason": "sick"} # Martes
    }
    workouts = [
        {"id": "w_thu", "date": datetime(2026, 8, 6, 18, 0, tzinfo=APP_TIMEZONE), "raw_data": {"status": "completed"}},
        {"id": "w_sat", "date": datetime(2026, 8, 8, 18, 0, tzinfo=APP_TIMEZONE), "raw_data": {"status": "completed"}}
    ]

    current_time = datetime(2026, 8, 10, 4, 0, 0, tzinfo=APP_TIMEZONE)

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited_dates={},
        current_time=current_time,
        start_date=monday,
        streak_protections=streak_protections,
        flexible_weekly=True
    )

    assert result.penalized == []
    assert len(result.protected) == 1
    assert len(result.completed) == 2


