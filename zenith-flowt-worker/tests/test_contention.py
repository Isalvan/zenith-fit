"""Contención forzada antes del commit, con reintentos del SDK real."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
import threading
from unittest.mock import MagicMock

import pytest
from firebase_admin import firestore

import main
from src.exceptions import AuditConflictError, WorkoutAlreadyClaimedError
from src.flowt_service import FlowtService
from src.types import CompletedMatch, EvaluationResult, OperationStatus
from tests.fake_firestore import FakeFirestoreDB
from src.evaluator import evaluate_workouts, APP_TIMEZONE


def contend(db, first, second, ordered=False):
    barrier = threading.Barrier(2)
    committed = threading.Event()
    role = threading.local()

    def before_commit(transaction):
        if transaction.attempts_count == 1:
            barrier.wait(timeout=5)
            if ordered and role.index == 1:
                assert committed.wait(timeout=5)

    def run(index, operation):
        role.index = index
        try:
            return operation()
        finally:
            if index == 0:
                committed.set()

    db.before_commit = before_commit
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(run, i, op) for i, op in enumerate((first, second))]
        results = []
        for future in futures:
            try:
                results.append(future.result(timeout=10))
            except (AuditConflictError, WorkoutAlreadyClaimedError) as error:
                results.append(error)
    db.before_commit = None
    assert sum(tx.conflicts_count for tx in db.transactions) >= 1
    assert any(tx.attempts_count == 2 for tx in db.transactions)
    return results


@pytest.fixture
def funds():
    db = FakeFirestoreDB()
    db.store["huchas"] = {
        "source": {"id_propietario": "u"},
        "target": {"id_propietario": "u"},
    }
    return db, FlowtService(db)


@pytest.mark.parametrize("completed", [False, True])
def test_two_workers_same_day_retry_without_duplicate_money_or_claims(funds, monkeypatch, completed):
    db, service = funds
    day = date(2026, 8, 3)
    config = {"flowt_user_id": "u", "source_hucha_id": "source",
              "target_hucha_id": "target", "penalty_amount": 10}
    evaluation = (EvaluationResult(completed=[CompletedMatch(day, "workout")])
                  if completed else EvaluationResult(penalized=[day]))
    monkeypatch.setattr(main, "phase_1_load_and_validate",
                        lambda *args: (config, service, MagicMock(), 0))
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (evaluation, 0))
    assert contend(db, main.run_worker, main.run_worker) == [0, 0]
    assert len(db.store["penalty_audit_logs"]) == 1
    if completed:
        assert len(db.store["penalty_workout_claims"]) == 1
        assert all(version == 1 for (collection, _), version in db.store.versions.items()
                   if collection == "penalty_workout_claims")
        assert not db.store.get("movimientos")
    else:
        movements = list(db.store["movimientos"].values())
        assert len(movements) == 2
        assert sum(m["importe"] for m in movements if m["tipo"] == "gasto") == 10
        assert {m["tipo"] for m in movements} == {"gasto", "ingreso"}
        # También detectar sobrescrituras de los mismos IDs deterministas.
        assert all(version == 1 for (collection, _), version in db.store.versions.items()
                   if collection == "movimientos")


def test_competing_dates_cannot_claim_same_workout(funds):
    db, service = funds
    results = contend(db,
                      lambda: service.record_completed_audit("u", "2026-08-03", "shared"),
                      lambda: service.record_completed_audit("u", "2026-08-04", "shared"))
    assert results.count(OperationStatus.CREATED) == 1
    assert sum(isinstance(result, WorkoutAlreadyClaimedError) for result in results) == 1
    assert len(db.store["penalty_workout_claims"]) == 1
    assert len(db.store["penalty_audit_logs"]) == 1


def test_two_workers_frozen_deload_never_duplicate_claims_or_money(funds, monkeypatch):
    db, service = funds
    old = {"weeksCount": 1, "startDate": "2026-07-27", "weeks": {
        "0": {"1": "r", "2": "r", "3": "r", "4": "r", "deload": True}}}
    new = {**old, "weeks": {"0": {**old["weeks"]["0"], "5": "r", "deload": False}}}
    frozen = {**new, "_versions": {"1970-01-05": old, "2026-08-10": new}}
    workouts = [{"id": f"w{i}", "date": f"2026-08-0{3+i}T12:00:00+02:00", "status": "completed"}
                for i in range(2)]
    result = evaluate_workouts(frozen, workouts, {}, datetime(2026, 8, 9, 12, tzinfo=APP_TIMEZONE),
                               start_date=date(2026, 8, 3), flexible_weekly=True)
    assert len(result.completed) == 2 and len(result.protected) == 2 and not result.penalized
    config = {"flowt_user_id": "u", "source_hucha_id": "source", "target_hucha_id": "target", "penalty_amount": 10}
    monkeypatch.setattr(main, "phase_1_load_and_validate", lambda *args: (config, service, MagicMock(), 0))
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (result, 0))
    assert contend(db, main.run_worker, main.run_worker) == [0, 0]
    assert len(db.store["penalty_audit_logs"]) == 4
    assert len(db.store["penalty_workout_claims"]) == 2
    assert not db.store.get("movimientos")


def test_two_workers_reward_frozen_deload_only_once(funds):
    db, service = funds
    old = {"weeksCount": 1, "startDate": "2026-07-27", "weeks": {
        "0": {"1": "r", "2": "r", "3": "r", "4": "r", "deload": True}}}
    new = {**old, "weeks": {"0": {**old["weeks"]["0"], "5": "r", "deload": False}}}
    frozen = {**new, "_versions": {"1970-01-05": old, "2026-08-10": new}}
    for d in ("2026-08-03", "2026-08-04"):
        service.record_completed_audit("u", d, f"w-{d}")
    db.transactions.clear()
    config = {"flowt_user_id": "u", "source_hucha_id": "source", "target_hucha_id": "target",
              "penalty_amount": 10, "rules_v2_from": "2026-08-03", "reward_weeks": 1}
    execute = lambda: service.execute_rules_v2(config, frozen, date(2026, 8, 11), [])
    contend(db, execute, execute)
    assert len(db.store["penalty_reward_logs"]) == 1
    assert len(db.store["movimientos"]) == 2
    assert all(version == 1 for (collection, _), version in db.store.versions.items() if collection == "movimientos")


@pytest.mark.parametrize("already_charged", [False, True])
def test_penalty_and_refund_overlap_without_over_refunding(funds, already_charged):
    db, service = funds
    charge = lambda: service.apply_penalty("u", "2026-08-03", "source", "target", 10)
    refund = lambda: service.refund_penalty("u", "2026-08-03", "vacaciones")
    if already_charged:
        assert charge()[0] == OperationStatus.CREATED
        db.transactions.clear()
        # La multa concurrente lee MULTADO; la devolución gana el commit.
        results = contend(db, refund, charge, ordered=True)
        assert isinstance(results[1], AuditConflictError)
    else:
        # La devolución lee ausencia; la multa gana y obliga a releerla.
        results = contend(db, charge, refund, ordered=True)
        assert results[0][0] == OperationStatus.CREATED
    refunds = [r[1] for r in results if isinstance(r, tuple) and r[0] == OperationStatus.REVERTED]
    assert sum(refunds) == 10
    assert not db.store["movimientos"]
    assert all(version == 2 for (collection, _), version in db.store.versions.items()
               if collection == "movimientos")
    audit = db.store["penalty_audit_logs"]["u_2026-08-03"]
    assert audit["status"] == "PROTEGIDO"
    assert audit["reverted_penalty_amount"] == 10
    assert service.refund_penalty("u", "2026-08-03")[1] == 0
    with pytest.raises(AuditConflictError):
        charge()
    assert not db.store["movimientos"]


def test_two_refunds_return_at_most_the_charged_amount(funds):
    db, service = funds
    service.apply_penalty("u", "2026-08-03", "source", "target", 10)
    db.transactions.clear()
    refund = lambda: service.refund_penalty("u", "2026-08-03")
    results = contend(db, refund, refund)
    assert sorted(amount for _, amount in results) == [0, 10]
    assert not db.store["movimientos"]


@pytest.mark.parametrize("exhaust", [False, True])
def test_fake_retries_discard_staged_writes_and_limits_attempts(exhaust):
    db = FakeFirestoreDB()
    ref = db.collection("test").document("counter")
    ref.set({"value": 0})

    def conflict(tx):
        if exhaust or tx.attempts_count == 1:
            ref.set({"value": 40})

    db.before_commit = conflict

    @firestore.transactional
    def increment(tx):
        value = ref.get(transaction=tx).to_dict()["value"]
        tx.set(ref, {"value": value + 1})
        tx.set(db.collection("test").document(f"attempt-{tx.attempts_count}"), {})
        return value + 1

    tx = db.transaction()
    if exhaust:
        with pytest.raises(ValueError, match="5 attempts"):
            increment(tx)
        assert tx.attempts_count == 5
        assert tx.commits_count == 0
        assert list(db.store["test"]) == ["counter"]
    else:
        assert increment(tx) == 41
        assert tx.attempts_count == 2
        assert tx.commits_count == 1
        assert ref.get().to_dict() == {"value": 41}
        assert "attempt-1" not in db.store["test"]
        assert "attempt-2" in db.store["test"]
