import pytest
from datetime import datetime, date, timedelta, time
from zoneinfo import ZoneInfo
from src.evaluator import (
    evaluate_workouts,
    is_day_scheduled,
    get_deadline_for_scheduled_day,
    classify_workout_validity,
    APP_TIMEZONE
)
from src.types import CompletedMatch, EvaluationResult, WorkoutValidity


def test_import_optional_and_types():
    """1. Importación correcta de Optional y estructuras en Python 3.11-3.14."""
    from typing import Optional, List, Dict, Tuple
    assert Optional is not None
    res = EvaluationResult(completed=[], penalized=[], legacy_backfills=[], warnings=[], errors=[], ambiguous_workouts=[])
    assert res.completed == []


def test_is_day_scheduled():
    weekly_plan = {"1": "routine_push", "3": "routine_pull"}
    monday = date(2026, 7, 27)
    tuesday = date(2026, 7, 28)
    wednesday = date(2026, 7, 29)

    assert is_day_scheduled(monday, weekly_plan) is True
    assert is_day_scheduled(tuesday, weekly_plan) is False
    assert is_day_scheduled(wednesday, weekly_plan) is True


def test_is_day_scheduled_multweek_rotates_from_start_date():
    """El esquema actual de ZenithFit selecciona la semana histórica correcta."""
    weekly_plan = {
        "startDate": "2026-07-27",
        "weeksCount": 1,
        "manualActiveWeek": None,
        "weeks": {
            "0": {"1": "week0_monday", "3": "week0_wednesday", "6": "week0_saturday"},
            "1": {"2": "week1_tuesday", "4": "week1_thursday"},
        },
    }

    assert is_day_scheduled(date(2026, 7, 27), weekly_plan) is True   # semana 0, lunes
    assert is_day_scheduled(date(2026, 7, 28), weekly_plan) is False  # semana 0, martes
    assert is_day_scheduled(date(2026, 8, 4), weekly_plan) is True    # semana 1, martes
    assert is_day_scheduled(date(2026, 8, 10), weekly_plan) is True   # rota a semana 0
    assert is_day_scheduled(date(2026, 8, 11), weekly_plan) is False


def test_multweek_missing_workout_is_penalized():
    """Regresión: el sábado 2026-08-15 debe multarse con el plan anidado real."""
    weekly_plan = {
        "startDate": "2026-07-27",
        "weeksCount": 1,
        "weeks": {
            "0": {"1": "monday", "3": "wednesday", "6": "saturday"},
            "1": {"1": "monday", "3": "wednesday", "6": "saturday"},
        },
    }
    workouts = [
        {
            "id": "workout_10",
            "date": datetime(2026, 8, 10, 18, 0, tzinfo=APP_TIMEZONE),
            "raw_data": {"status": "completed", "date": "2026-08-10"},
        },
        {
            "id": "workout_12",
            "date": datetime(2026, 8, 12, 18, 0, tzinfo=APP_TIMEZONE),
            "raw_data": {"status": "completed", "date": "2026-08-12"},
        },
    ]
    audited = {
        "2026-07-27": {"status": "COMPLETADO", "matched_workout_id": "old_1"},
        "2026-07-29": {"status": "COMPLETADO", "matched_workout_id": "old_2"},
        "2026-08-01": {"status": "COMPLETADO", "matched_workout_id": "old_3"},
        "2026-08-03": {"status": "COMPLETADO", "matched_workout_id": "old_4"},
        "2026-08-05": {"status": "COMPLETADO", "matched_workout_id": "old_5"},
        "2026-08-08": {"status": "COMPLETADO", "matched_workout_id": "old_6"},
    }

    result = evaluate_workouts(
        weekly_plan,
        workouts,
        audited,
        datetime(2026, 8, 17, 17, 26, tzinfo=APP_TIMEZONE),
        start_date=date(2026, 7, 27),
    )

    assert result.errors == []
    assert result.completed == [
        CompletedMatch(date(2026, 8, 10), "workout_10"),
        CompletedMatch(date(2026, 8, 12), "workout_12"),
    ]
    assert result.penalized == [date(2026, 8, 15)]


def test_empty_plan_fails_closed_instead_of_silent_success():
    result = evaluate_workouts(
        {str(day): None for day in range(7)},
        [],
        {},
        datetime(2026, 8, 17, 17, 26, tzinfo=APP_TIMEZONE),
        start_date=date(2026, 8, 10),
    )

    assert result.penalized == []
    assert len(result.errors) == 1
    assert "ningún día programado" in result.errors[0]


def test_workout_same_day():
    """2. Entrenamiento realizado el mismo día."""
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    
    workouts = [{
        "id": "w1",
        "date": datetime.combine(monday, time(18, 0, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-27"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 29, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == [CompletedMatch(scheduled_date=monday, workout_id="w1")]
    assert result.penalized == []


def test_workout_next_day_grace_period():
    """3. Entrenamiento realizado durante el día adicional (hasta 23:59:59)."""
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    tuesday = date(2026, 7, 28)
    
    workouts = [{
        "id": "w1",
        "date": datetime.combine(tuesday, time(23, 59, 59, 999999), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-28"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 29, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == [CompletedMatch(scheduled_date=monday, workout_id="w1")]
    assert result.penalized == []


def test_workout_out_of_grace_period():
    """4. Entrenamiento fuera del plazo (un microsegundo o minuto después del vencimiento)."""
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    wednesday = date(2026, 7, 29)
    
    workouts = [{
        "id": "w1",
        "date": datetime.combine(wednesday, time(0, 0, 1), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-29"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 30, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == []
    assert result.penalized == [monday]


def test_consecutive_days_oldest_priority():
    """5. Prioridad del día pendiente más antiguo."""
    weekly_plan = {"1": "routine_push", "2": "routine_pull"}
    monday = date(2026, 7, 27)
    tuesday = date(2026, 7, 28)
    
    workouts = [{
        "id": "w_tue",
        "date": datetime.combine(tuesday, time(19, 0, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-28"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 30, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == [CompletedMatch(scheduled_date=monday, workout_id="w_tue")]
    assert result.penalized == [tuesday]


def test_workout_not_reused_across_runs():
    """6. Un entrenamiento no se reutiliza en ejecuciones distintas."""
    weekly_plan = {"1": "routine_push", "2": "routine_pull"}
    monday = date(2026, 7, 27)
    tuesday = date(2026, 7, 28)
    
    workouts = [{
        "id": "w1",
        "date": datetime.combine(tuesday, time(19, 0, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-28"}
    }]
    
    audited = {
        "2026-07-27": {
            "status": "COMPLETADO",
            "matched_workout_id": "w1"
        }
    }
    current_time = datetime(2026, 7, 30, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == []
    assert result.penalized == [tuesday]


def test_reconcile_legacy_audit_success():
    """9. Reconciliación exitosa de auditorías antiguas sin matched_workout_id."""
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    
    workouts = [{
        "id": "w_legacy",
        "date": datetime.combine(monday, time(18, 0, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-27"}
    }]
    
    audited = {
        "2026-07-27": {
            "status": "COMPLETADO"
        }
    }
    current_time = datetime(2026, 7, 29, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.errors == []
    assert result.legacy_backfills == [CompletedMatch(scheduled_date=monday, workout_id="w_legacy")]


def test_madrid_timezone_utc_shift():
    """11. Zona horaria de Madrid y cambio de fecha respecto a UTC."""
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    
    dt_madrid = datetime(2026, 7, 27, 23, 30, 0, tzinfo=APP_TIMEZONE)
    
    workouts = [{
        "id": "w_madrid",
        "date": dt_madrid,
        "raw_data": {"status": "completed", "date": "2026-07-27"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 29, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == [CompletedMatch(scheduled_date=monday, workout_id="w_madrid")]


def test_first_day_range_from_midnight():
    """13. Primer día del rango incluido desde las 00:00:00."""
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    
    workouts = [{
        "id": "w_early",
        "date": datetime.combine(monday, time(0, 15, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"status": "completed", "date": "2026-07-27"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 29, 10, 0, 0, tzinfo=APP_TIMEZONE)
    
    result = evaluate_workouts(
        weekly_plan, workouts, audited, current_time, start_date=monday
    )
    
    assert result.completed == [CompletedMatch(scheduled_date=monday, workout_id="w_early")]


def test_is_valid_candidate_workout_consistency():
    """is_valid_candidate_workout en zenith_service es consistente con classify_workout_validity."""
    from src.zenith_service import is_valid_candidate_workout

    # Inválidos inequívocos
    assert is_valid_candidate_workout({}) is False
    assert is_valid_candidate_workout({"status": "cancelled"}) is False
    assert is_valid_candidate_workout({"status": "draft"}) is False
    assert is_valid_candidate_workout({"status": "abandoned"}) is False

    # Válidos
    assert is_valid_candidate_workout({"status": "completed", "date": "2026-08-04"}) is True
    assert is_valid_candidate_workout({"status": "finished", "date": "2026-08-04"}) is True

    # Ambiguos (se conservan como candidatos para fail-closed del evaluador)
    assert is_valid_candidate_workout({"status": "unknown", "date": "2026-08-04"}) is True
    assert is_valid_candidate_workout({"date": "2026-08-04"}) is True

