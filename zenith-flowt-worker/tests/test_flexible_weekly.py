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
