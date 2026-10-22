from datetime import date, datetime
import pytest

from src.evaluator import APP_TIMEZONE, evaluate_workouts, get_scheduled_routine
from src.rules_v2 import calendar_days, calculate
from src.zenith_service import ZenithService
from tests.fake_firestore import FakeFirestoreDB


def plan(days, deload=False):
    return {"weeksCount": 1, "startDate": "2026-07-27", "manualActiveWeek": None,
            "weeks": {"0": {**{str(d): "r" for d in days}, "deload": deload}}}


def evaluate(value, workouts=(), audits=None, today="2026-11-10T12:00:00", start="2026-11-02"):
    return evaluate_workouts(value, list(workouts), audits or {},
        datetime.fromisoformat(today).replace(tzinfo=APP_TIMEZONE),
        start_date=date.fromisoformat(start), flexible_weekly=True)


def workouts(count):
    return [{"id": f"w{i}", "date": f"2026-11-0{2+i}T12:00:00+01:00", "status": "completed"}
            for i in range(count)]


def test_count_change_is_frozen_until_next_monday_and_never_rewrites_history():
    old, new = plan([1, 3]), plan([1, 3, 5])
    value = {**new, "_versions": {"1970-01-05": old, "2026-11-09": new}}
    assert get_scheduled_routine(date(2026, 11, 6), value) is None
    assert get_scheduled_routine(date(2026, 11, 13), value) == "r"
    result = evaluate(value)
    assert result.penalized == [date(2026, 11, 2), date(2026, 11, 4)]
    assert "2026-11-06" not in calendar_days({"rules_v2_from": "2026-11-02"}, value, date(2026, 11, 10))


def test_same_count_replaces_only_current_week():
    old, new = plan([1, 3]), plan([2, 4])
    value = {**new, "_versions": {"1970-01-05": old, "2026-11-02": new}}
    assert get_scheduled_routine(date(2026, 10, 26), value) == "r"
    assert get_scheduled_routine(date(2026, 11, 2), value) is None
    assert get_scheduled_routine(date(2026, 11, 3), value) == "r"


def test_rules_v2_keeps_past_clean_week_when_current_plan_adds_a_day():
    old, new = plan([1, 3]), plan([1, 3, 5])
    value = {**new, "_versions": {"1970-01-05": old, "2026-11-09": new}}
    audits = {d: {"status": "COMPLETADO", "matched_workout_id": d} for d in ("2026-11-02", "2026-11-04")}
    penalties, grants, rewards, _ = calculate({"rules_v2_from": "2026-11-02", "penalty_amount": 10, "reward_weeks": 1},
                                            value, date(2026, 11, 10), audits)
    assert not penalties and not grants
    assert list(rewards) == ["reward-2026-11-02"]


@pytest.mark.parametrize("count,missing", [(0, 2), (1, 1), (2, 0), (3, 0)])
def test_deload_four_days_requires_two_sessions(count, missing):
    result = evaluate(plan([1, 2, 3, 4], True), workouts(count))
    assert not result.errors
    assert len(result.completed) == min(count, 2)
    assert len(result.protected) == 2
    assert len(result.penalized) == missing


def test_deload_remains_safe_during_week_and_on_retries():
    value = plan([1, 2, 3, 4], True)
    first = evaluate(value, workouts(2), today="2026-11-07T12:00:00")
    assert not first.penalized
    audits = {m.scheduled_date.isoformat(): {"status": "COMPLETADO", "matched_workout_id": m.workout_id}
              for m in first.completed}
    audits.update({m.scheduled_date.isoformat(): {"status": "PROTEGIDO", "protection_reason": "deload"}
                   for m in first.protected})
    retry = evaluate(value, workouts(2), audits)
    assert not retry.penalized and not retry.completed and not retry.protected
    _, _, rewards, summary = calculate({"rules_v2_from": "2026-11-02", "penalty_amount": 10, "reward_weeks": 1},
                                       value, date(2026, 11, 10), audits)
    assert len(rewards) == 1


def test_no_versions_preserves_legacy_behavior():
    value = plan([1, 2, 3, 4])
    result = evaluate(value, workouts(2))
    assert len(result.penalized) == 2 and not result.protected


def test_missing_older_version_does_not_use_current_plan():
    value = {**plan([1, 2, 3]), "_versions": {"2026-11-09": plan([1, 2, 3])}}
    assert get_scheduled_routine(date(2026, 11, 2), value) is None


def test_invalid_version_ids_never_fall_back_to_charging_current_plan():
    db = FakeFirestoreDB()
    db.store["weekly_plans"] = {"u": plan([1])}
    db.store["weekly_plans/u/versions"] = {"not-a-date": plan([1]), "2026-11-03": plan([1])}
    value = ZenithService(db).get_weekly_plan("u")
    assert get_scheduled_routine(date(2026, 11, 2), value) is None


def test_service_reads_versions_without_promoting_or_writing_zenith():
    db = FakeFirestoreDB()
    old, new = plan([1, 3]), plan([1, 3, 5])
    db.store["weekly_plans"] = {"u": {**old, "pendingPlan": {"plan": new, "effectiveFrom": "2026-11-09"}}}
    db.store["weekly_plans/u/versions"] = {"1970-01-05": old, "2026-11-09": new}
    value = ZenithService(db).get_weekly_plan("u")
    assert get_scheduled_routine(date(2026, 11, 13), value) == "r"
    assert db.store["weekly_plans"]["u"]["weeks"] == old["weeks"]


def test_deload_calendar_can_close_clean_with_only_confirmed_quota():
    value = plan([1, 2, 3, 4], True)
    audits = {"2026-11-02": {"status": "COMPLETADO", "matched_workout_id": "w1"},
              "2026-11-03": {"status": "COMPLETADO", "matched_workout_id": "w2"}}
    penalties, grants, rewards, _ = calculate({"rules_v2_from": "2026-11-02", "penalty_amount": 10, "reward_weeks": 1},
                                            value, date(2026, 11, 10), audits, pending=["2026-11-04", "2026-11-05"])
    assert not penalties and not grants and len(rewards) == 1


def test_mirror_persists_deload_quota_without_losing_protection_reason():
    db = FakeFirestoreDB()
    db.store["weekly_plans"] = {"u": plan([1, 2, 3, 4], True)}
    audits = {"2026-11-02": {"status": "COMPLETADO", "matched_workout_id": "w1"},
              "2026-11-03": {"status": "PROTEGIDO", "protection_reason": "injury"}}
    ZenithService(db).update_penalty_mirror({"zenith_user_id": "u", "penalty_amount": 10}, audits, None,
        datetime(2026, 11, 10, 12, tzinfo=APP_TIMEZONE), True, None)
    days = db.store["penalty_status/u/days"]
    assert days["2026-11-02"]["deload"] is True
    assert days["2026-11-02"]["weeklyTarget"] == 2
    assert days["2026-11-03"]["reason"] == "injury"
