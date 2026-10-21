"""Calendarios concretos y contención con el SDK transaccional real."""
from datetime import date, datetime, timedelta, timezone

import pytest

import main
from src.config import DEFAULT_CONFIG, load_config, validate_config
from src.exceptions import OwnershipError, ValidationError, AuditConflictError
from src.flowt_service import FlowtService
from src.rules_v2 import calculate
from src.zenith_service import ZenithService
from tests.fake_firestore import FakeFirestoreDB
from tests.test_contention import contend


START = date(2026, 10, 26)
CONFIG = {**DEFAULT_CONFIG, "flowt_user_id": "u", "zenith_user_id": "z",
          "source_hucha_id": "source", "target_hucha_id": "target"}


@pytest.fixture
def worker():
    db = FakeFirestoreDB()
    db.store["huchas"] = {"source": {"id_propietario": "u"}, "target": {"id_propietario": "u"}}
    return db, FlowtService(db)


def completed(service, day):
    service.record_completed_audit("u", day.isoformat(), f"w-{day}")


def test_grace_chronological_month_reset_and_rerun(worker):
    db, service = worker
    plan = {str(i): "r" for i in range(7)}
    days = [START + timedelta(days=i) for i in range(3)]
    service.execute_rules_v2(CONFIG, plan, date(2026, 10, 30), list(reversed(days)))
    audits = service.get_audited_dates("u")
    assert [audits[d.isoformat()]["status"] for d in days] == ["GRACIA", "GRACIA", "MULTADO"]
    assert audits["2026-10-28"]["penalty_amount"] == 10
    service.execute_rules_v2(CONFIG, plan, date(2026, 10, 30), days)
    assert len(db.store["movimientos"]) == 2
    assert all(v == 1 for (col, _), v in db.store.versions.items() if col == "movimientos")
    # Completar octubre antes de resolver el mes siguiente.
    for i in range(3, 7):
        completed(service, START + timedelta(days=i))
    service.execute_rules_v2(CONFIG, plan, date(2026, 11, 5), [date(2026, 11, 2), date(2026, 11, 3), date(2026, 11, 4)])
    audits = service.get_audited_dates("u")
    assert audits["2026-11-02"]["status"] == audits["2026-11-03"]["status"] == "GRACIA"
    assert audits["2026-11-04"]["penalty_amount"] == 12


def test_escalation_cap_clean_reset_and_neutral_weeks(worker):
    _, service = worker
    config = {**CONFIG, "grace_days_per_month": 0}
    plan = {"startDate": "2026-10-26", "weeksCount": 2, "weeks": {"0": {"1": "r"}, "1": {}}}
    days = [START + timedelta(weeks=2*i) for i in range(5)]
    service.execute_rules_v2(config, plan, days[-1] + timedelta(days=2), days)
    assert [service.get_audited_dates("u")[d.isoformat()]["penalty_amount"] for d in days] == [10, 12, 14.4, 17.28, 20]
    clean = START + timedelta(weeks=10)
    completed(service, clean)
    next_day = clean + timedelta(weeks=2)
    service.execute_rules_v2(config, plan, next_day + timedelta(days=2), [next_day])
    assert service.get_audited_dates("u")[next_day.isoformat()]["penalty_amount"] == 10


def seed_clean(service, count=4):
    for i in range(count):
        completed(service, START + timedelta(weeks=i))


def test_reward_fourth_clean_inverse_atomic_and_idempotent(worker):
    db, service = worker
    seed_clean(service)
    run = lambda: service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 23), [])
    assert contend(db, run, run)
    assert len(service.get_rewards("u")) == 1
    run()
    movements = list(db.store["movimientos"].values())
    assert len(movements) == 2
    assert {(m["tipo"], m["hucha_id"], m["importe"]) for m in movements} == {("gasto", "target", 20), ("ingreso", "source", 20)}
    assert all(v == 1 for (col, _), v in db.store.versions.items() if col == "movimientos")
    summary = calculate(CONFIG, {"1": "r"}, date(2026, 11, 23), service.get_audited_dates("u"), service.get_rewards("u"))[3]
    assert summary["cleanWeeksStreak"] == 0
    assert summary["rewardsTotal"] == 20
    assert summary["protectedAmountYear"] == 40


def test_graces_contend_without_overspending_month(worker):
    db, service = worker
    days = [START + timedelta(days=i) for i in range(3)]
    run = lambda: service.execute_rules_v2(CONFIG, {"1": "r", "2": "r", "3": "r"}, date(2026, 10, 30), days)
    contend(db, run, run)
    assert sum(a["status"] == "GRACIA" for a in service.get_audited_dates("u").values()) == 2
    assert len(db.store["movimientos"]) == 2


def test_activation_preserves_charged_days_and_excludes_previous_weeks(worker):
    db, service = worker
    for i in range(1, 5):
        completed(service, START - timedelta(weeks=i))
    service.apply_penalty("u", "2026-10-26", "source", "target", 10)
    service.execute_rules_v2(CONFIG, {"1": "r", "2": "r"}, date(2026, 10, 29), [START, START + timedelta(days=1)])
    assert service.get_audited_dates("u")["2026-10-26"]["status"] == "MULTADO"
    assert service.get_audited_dates("u")["2026-10-27"]["status"] == "GRACIA"
    assert not service.get_rewards("u")
    assert len(db.store["movimientos"]) == 2


def test_dry_run_no_writes_and_reward_owner_and_limit(worker):
    db, service = worker
    seed_clean(service)
    versions = dict(db.store.versions)
    service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 25), [date(2026, 11, 23)], dry_run=True)
    assert db.store.versions == versions
    assert not db.store.get("movimientos")
    assert not service.get_rewards("u")
    db.store["huchas"]["target"]["id_propietario"] = "other"
    with pytest.raises(OwnershipError):
        service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 23), [])
    with pytest.raises(ValidationError):
        service.execute_rules_v2({**CONFIG, "max_penalty_amount": 15}, {"1": "r"}, date(2026, 11, 23), [])
    assert not db.store.get("movimientos")


def test_unresolved_closed_week_never_creates_reward_or_escalated_charge(worker):
    db, service = worker
    # La semana del 26-10 queda sin resolver: no suma racha ni escala, pero no bloquea cobros.
    for i in range(1, 4):
        completed(service, START + timedelta(weeks=i))
    service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 23), [])
    assert not service.get_rewards("u")
    config = {**CONFIG, "grace_days_per_month": 0}
    service.execute_rules_v2(config, {"1": "r"}, date(2026, 11, 25), [date(2026, 11, 23)])
    amounts = {m["importe"] for m in db.store.get("movimientos", {}).values()}
    assert amounts == {10.0}


def test_unresolved_week_only_resets_the_streak(worker):
    _, service = worker
    for i in range(1, 5):
        completed(service, START + timedelta(weeks=i))
    service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 30), [])
    assert list(service.get_rewards("u")) == ["reward-2026-11-23"]


def test_refund_cannot_reward_overlapping_weeks_again(worker):
    _, service = worker
    config = {**CONFIG, "grace_days_per_month": 0}
    service.apply_penalty("u", START.isoformat(), "source", "target", 10)
    for i in range(1, 5):
        completed(service, START + timedelta(weeks=i))
    service.execute_rules_v2(config, {"1": "r"}, date(2026, 11, 30), [])
    service.refund_penalty("u", START.isoformat())
    service.execute_rules_v2(config, {"1": "r"}, date(2026, 11, 30), [])
    assert len(service.get_rewards("u")) == 1


def test_mirror_grace_and_reward_same_date(worker):
    db, service = worker
    service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 10, 28), [START])
    for i in range(1, 4):
        completed(service, START + timedelta(weeks=i))
    service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 23), [])
    zenith = ZenithService(db)
    zenith.update_penalty_mirror(CONFIG, service.get_audited_dates("u"), None,
        datetime(2026, 11, 23, tzinfo=timezone.utc), True, None, rewards=service.get_rewards("u"))
    days = db.store["penalty_status/z/days"]
    assert days["2026-10-26"]["status"] == "GRACIA"
    assert days["2026-11-16"]["status"] == "COMPLETADO"
    assert days["reward-2026-11-16"]["status"] == "RECOMPENSA"
    assert db.store["penalty_status"]["z"]["rewardsTotal"] == 20


@pytest.mark.parametrize("key,value", [("rules_v2_from", "bad"), ("grace_days_per_month", -1),
    ("grace_days_per_month", 1.5), ("escalation_factor", float("nan")), ("escalation_cap", 0),
    ("reward_amount", 1001), ("reward_weeks", 0), ("reward_weeks", True)])
def test_invalid_config(key, value):
    assert not validate_config({**CONFIG, key: value})


def test_env_invalid_blocks_instead_of_using_defaults(monkeypatch):
    monkeypatch.setenv("REWARD_AMOUNT", "not-money")
    assert not validate_config({**load_config(), "flowt_user_id": "u", "zenith_user_id": "z",
                                "source_hucha_id": "source", "target_hucha_id": "target"})


def test_main_dry_run_and_mirror_only(worker, monkeypatch):
    db, service = worker
    seed_clean(service)
    zenith = ZenithService(db)
    db.collection("weekly_plans").document("z").set({"1": "r"})
    monkeypatch.setattr(main, "phase_1_load_and_validate", lambda *args: (CONFIG, service, zenith, 0))
    from src.types import EvaluationResult
    def evaluate(*args, **kwargs):
        kwargs["mirror_context"].update(weekly_plan={"1": "r"}, today=date(2026, 11, 23))
        return EvaluationResult(), 0
    monkeypatch.setattr(main, "phase_2_evaluate", evaluate)
    before = dict(db.store.versions)
    assert main.run_worker(dry_run=True) == 0
    assert db.store.versions == before
    assert main.run_worker(mirror_only=True) == 0
    assert not service.get_rewards("u")
    assert not db.store.get("movimientos")


def test_reward_neutral_weeks_and_second_cycle(worker):
    _, service = worker
    plan = {"startDate": START.isoformat(), "weeksCount": 2, "weeks": {"0": {"1": "r"}, "1": {}}}
    for i in range(8):
        completed(service, START + timedelta(weeks=2*i))
    service.execute_rules_v2(CONFIG, plan, START + timedelta(weeks=15), [])
    assert len(service.get_rewards("u")) == 2
    assert sum(r["amount"] for r in service.get_rewards("u").values()) == 40


def test_closed_sunday_with_open_deadline_cannot_reward_early(worker):
    _, service = worker
    plan = {"0": "r"}
    for i in range(3):
        completed(service, START + timedelta(days=6, weeks=i))
    monday_fourth_closed = START + timedelta(weeks=4)
    service.execute_rules_v2(CONFIG, plan, monday_fourth_closed, [])
    assert not service.get_rewards("u")
    completed(service, monday_fourth_closed - timedelta(days=1))
    service.execute_rules_v2(CONFIG, plan, monday_fourth_closed + timedelta(days=1), [])
    assert len(service.get_rewards("u")) == 1


def test_activation_midweek_skips_partial_week_for_streaks(worker):
    _, service = worker
    config = {**CONFIG, "rules_v2_from": "2026-10-28", "grace_days_per_month": 0}
    days = [date(2026, 10, 28), date(2026, 11, 4)]
    service.execute_rules_v2(config, {"3": "r"}, date(2026, 11, 6), days)
    assert [service.get_audited_dates("u")[d.isoformat()]["penalty_amount"] for d in days] == [10, 10]
    assert not service.get_rewards("u")


def test_orphaned_movement_blocks_entire_batch(worker):
    db, service = worker
    from src.flowt_service import sanitize_doc_id
    tid = sanitize_doc_id("zenith_penalty_u_2026-10-28")
    db.collection("movimientos").document(f"{tid}_out").set({"importe": 10})
    with pytest.raises(AuditConflictError):
        service.execute_rules_v2(CONFIG, {"1": "r", "2": "r", "3": "r"}, date(2026, 10, 30),
                                 [START + timedelta(days=i) for i in range(3)])
    assert not service.get_audited_dates("u")
    assert len(db.store["movimientos"]) == 1


def test_refund_contention_recalculates_streak_before_reward(worker):
    db, service = worker
    service.apply_penalty("u", START.isoformat(), "source", "target", 10)
    seed_days = [START + timedelta(weeks=i) for i in range(1, 4)]
    for day in seed_days:
        completed(service, day)
    # La devolución gana; la ejecución V2 debe releer la primera semana como limpia.
    results = contend(db,
        lambda: service.refund_penalty("u", START.isoformat()),
        lambda: service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 23), []), ordered=True)
    assert results[0][1] == 10
    assert len(service.get_rewards("u")) == 1
    assert len(db.store["movimientos"]) == 2


def test_main_actual_evaluation_short_lookback_loads_entire_v2_range(worker, monkeypatch):
    db, service = worker
    zenith = ZenithService(db)
    db.collection("weekly_plans").document("z").set({"1": "r", "2": "r", "3": "r"})
    from src.evaluator import APP_TIMEZONE
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 11, 5, 10, tzinfo=APP_TIMEZONE).astimezone(tz or APP_TIMEZONE)
    monkeypatch.setattr(main, "datetime", Clock)
    monkeypatch.setattr(main, "phase_1_load_and_validate", lambda *args: (CONFIG, service, zenith, 0))
    assert main.run_worker(lookback_days=1, dry_run=True) == 0
    assert not service.get_audited_dates("u")
    assert main.run_worker(lookback_days=1) == 0
    audits = service.get_audited_dates("u")
    assert audits["2026-10-26"]["status"] == audits["2026-10-27"]["status"] == "GRACIA"
    assert audits["2026-10-28"]["penalty_amount"] == 10
    # En la semana en curso la cuota flexible sigue alcanzable: no hay cobros.
    assert not any(d.startswith("2026-11") for d in audits)


def test_mirror_only_streak_waits_for_actual_reward(worker):
    _, service = worker
    seed_clean(service)
    summary = calculate(CONFIG, {"1": "r"}, date(2026, 11, 23), service.get_audited_dates("u"),
                        issue_rewards=False)[3]
    assert summary["cleanWeeksStreak"] == 4
    assert summary["rewardsTotal"] == 0


def test_invalid_charged_audit_never_becomes_clean_for_reward(worker):
    db, service = worker
    seed_clean(service)
    db.collection("penalty_audit_logs").document("u_2026-10-26").set({
        "userId": "u", "date_str": "2026-10-26", "status": "MULTADO", "penalty_amount": 0,
    })
    with pytest.raises(ValidationError):
        service.execute_rules_v2(CONFIG, {"1": "r"}, date(2026, 11, 23), [])
    assert not service.get_rewards("u")
    assert not db.store.get("movimientos")
