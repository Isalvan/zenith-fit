"""Contrato y aislamiento del espejo de multas en ZenithFit."""

from datetime import date, datetime, timedelta, timezone
from unittest.mock import MagicMock
import copy
import subprocess
import sys

import pytest
from firebase_admin import firestore

import main
from src.evaluator import APP_TIMEZONE
from src.flowt_service import FlowtService
from src.types import CompletedMatch, EvaluationResult, OperationStatus, ProtectedMatch
from src.zenith_service import ZenithService
from tests.fake_firestore import FakeFirestoreDB


@pytest.fixture
def worker(monkeypatch):
    config = {
        "zenith_user_id": "zenith-uid", "flowt_user_id": "flowt-uid",
        "source_hucha_id": "hucha-origen", "target_hucha_id": "hucha-destino",
        "penalty_amount": 12.5, "flexible_weekly": False,
        "plan_effective_from": "2026-07-27", "lookback_days": 30,
    }
    db = FakeFirestoreDB()
    zenith = ZenithService(db)
    flowt = MagicMock()
    flowt.get_rewards.return_value = {}
    audits = {}
    flowt.get_audited_dates.side_effect = lambda uid: dict(audits)
    flowt.apply_penalty.return_value = (OperationStatus.CREATED, "movimiento-secreto")
    flowt.refund_penalty.return_value = (OperationStatus.REVERTED, 12.5)
    for method in ("record_completed_audit", "record_protected_audit", "backfill_legacy_audit"):
        getattr(flowt, method).return_value = OperationStatus.CREATED
    monkeypatch.setattr(main, "phase_1_load_and_validate", lambda *args: (config, flowt, zenith, 0))
    return config, db, zenith, flowt, audits


def status_data(db):
    return db.collection("penalty_status").document("zenith-uid").get().to_dict()


def test_success_contract_and_final_reread(worker, monkeypatch):
    config, db, zenith, flowt, audits = worker
    today = datetime.now(APP_TIMEZONE).date()
    completed, protected, penalized, refunded = [today - timedelta(days=i) for i in range(2, 6)]
    result = EvaluationResult(
        completed=[CompletedMatch(completed, "entreno-1")],
        protected=[ProtectedMatch(protected, "vacaciones")],
        penalized=[penalized], refunded=[ProtectedMatch(refunded, "enfermedad")],
    )
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (result, 0))
    # Las auditorías aparecen en la fase financiera, después de la evaluación.
    def apply(**kwargs):
        audits.update({
            completed.isoformat(): {"status": "COMPLETADO", "matched_workout_id": "entreno-1"},
            protected.isoformat(): {"status": "PROTEGIDO", "protection_reason": "vacaciones"},
            penalized.isoformat(): {
                "status": "MULTADO", "penalty_amount": 12.5,
                "movement_id": "secreto", "movement_ids": ["secreto"],
                "source_hucha_id": config["source_hucha_id"], "target_hucha_id": config["target_hucha_id"],
                "flowt_user_id": config["flowt_user_id"], "reverted_movements": ["secreto"],
            },
            refunded.isoformat(): {"status": "PROTEGIDO", "penalty_amount": 0,
                                   "reverted_penalty_amount": 12.5, "protection_reason": "enfermedad"},
        })
        return OperationStatus.CREATED, "secreto"
    flowt.apply_penalty.side_effect = apply
    assert main.run_worker() == 0
    state = status_data(db)
    assert set(state) == {"userId", "evaluatedAt", "updatedAt", "timezone", "penaltyAmount",
                          "currency", "flexibleWeekly", "planEffectiveFrom", "lastRun",
                          "cleanWeeksStreak", "rewardWeeks", "rewardAmount", "graceDaysLeftThisMonth",
                          "currentMultiplier", "nextPenaltyAmount", "rewardsTotal", "protectedAmountYear"}
    assert state["lastRun"] == {
        "ok": True, "at": state["evaluatedAt"], "message": None,
        "counts": {"completed": 1, "protected": 1, "penalized": 1, "refunded": 1},
    }
    assert state["evaluatedAt"].utcoffset() == timedelta(0)
    assert state["timezone"] == "Europe/Madrid"
    assert state["currency"] == "EUR"
    assert state["penaltyAmount"] == 12.5
    assert state["flexibleWeekly"] is False
    assert state["planEffectiveFrom"] == config["plan_effective_from"]
    days = db.store["penalty_status/zenith-uid/days"]
    for day, audit in audits.items():
        expected = {
            "date": day, "status": audit["status"], "amount": float(audit.get("penalty_amount", 0)),
            "refundedAmount": audit.get("reverted_penalty_amount"),
            "reason": audit.get("protection_reason"), "workoutId": audit.get("matched_workout_id"),
            "updatedAt": days[day]["updatedAt"],
        }
        assert days[day] == expected
        assert isinstance(days[day]["amount"], float)
    # El fake conserva el sentinel como dato; Firestore real lo resuelve al escribir.
    assert type(state["updatedAt"]) is type(firestore.SERVER_TIMESTAMP)
    forbidden = {"movement_id", "movement_ids", "source_hucha_id", "target_hucha_id",
                 "reverted_movements", "flowt_user_id"}
    def check(value):
        if isinstance(value, dict):
            assert not forbidden.intersection(value)
            for child in value.values():
                check(child)
        elif isinstance(value, list):
            for child in value:
                check(child)
        else:
            assert value != config["flowt_user_id"]
    check(state)
    check(days)
    flowt.get_audited_dates.assert_called_once_with(config["flowt_user_id"])


def test_dry_run_zero_writes(worker, monkeypatch, capsys):
    _, db, _, _, audits = worker
    audits["2020-01-01"] = {"status": "MULTADO", "penalty_amount": 10}
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (EvaluationResult(), 0))
    assert main.run_worker(dry_run=True) == 0
    assert db.writes_count == 0
    assert db.batch_sizes == []
    assert all(not documents for documents in db.store.values())
    assert "actualizaría penalty_status/zenith-uid y 1 días" in capsys.readouterr().out


@pytest.mark.parametrize("phase_error", [0, 1])
def test_mirror_failure_returns_nonzero(worker, monkeypatch, capsys, phase_error):
    _, db, zenith, _, _ = worker
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (EvaluationResult(), phase_error))
    db.fail_writes = True
    assert main.run_worker() == (2 if phase_error == 0 else 1)
    output = capsys.readouterr()
    assert "No se pudo actualizar el espejo en Zenith:" in output.err
    assert "--mirror-only" in output.err
    assert "PROCESO COMPLETADO EXITOSAMENTE" not in output.out
    monkeypatch.setattr(zenith, "update_penalty_mirror", lambda *args, **kwargs: None)
    assert main.run_worker() == phase_error


def test_failed_mirror_then_mirror_only_preserves_real_transfer(worker, monkeypatch):
    config, mirror_db, zenith, _, _ = worker
    flowt_db = FakeFirestoreDB()
    flowt_db.store["huchas"] = {
        config[key]: {"id_propietario": config["flowt_user_id"]}
        for key in ("source_hucha_id", "target_hucha_id")
    }
    flowt = FlowtService(flowt_db)
    monkeypatch.setattr(main, "phase_1_load_and_validate", lambda *args: (config, flowt, zenith, 0))
    day = date(2026, 8, 3)
    # Incluso con una evaluación obsoleta, mirror-only no vuelve a ejecutar la multa.
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (EvaluationResult(penalized=[day]), 0))
    mirror_db.fail_writes = True
    assert main.run_worker() == 2
    assert len(flowt_db.store["movimientos"]) == 2
    before = copy.deepcopy(dict(flowt_db.store))
    transactions = len(flowt_db.transactions)
    mirror_db.fail_writes = False
    assert main.run_worker(mirror_only=True) == 0
    assert dict(flowt_db.store) == before
    assert len(flowt_db.transactions) == transactions
    assert status_data(mirror_db)["lastRun"]["ok"] is True
    assert mirror_db.store["penalty_status/zenith-uid/days"][day.isoformat()]["status"] == "MULTADO"


@pytest.mark.parametrize("dry_run", [False, True])
def test_mirror_only_skips_all_flowt_writes(worker, monkeypatch, dry_run):
    _, db, _, flowt, _ = worker
    day = date(2026, 8, 3)
    result = EvaluationResult(
        legacy_backfills=[CompletedMatch(day, "legacy")],
        refunded=[ProtectedMatch(day, "vacaciones")],
        protected=[ProtectedMatch(day, "enfermedad")],
        completed=[CompletedMatch(day, "workout")], penalized=[day],
    )
    evaluate = MagicMock(return_value=(result, 0))
    monkeypatch.setattr(main, "phase_2_evaluate", evaluate)
    assert main.run_worker(mirror_only=True, dry_run=dry_run) == 0
    evaluate.assert_called_once()
    for method in ("apply_penalty", "refund_penalty", "record_completed_audit",
                   "record_protected_audit", "backfill_legacy_audit"):
        getattr(flowt, method).assert_not_called()
    assert (db.writes_count == 0) is dry_run


def test_cli_documents_mirror_only():
    result = subprocess.run([sys.executable, main.__file__, "--help"], capture_output=True, text=True)
    assert result.returncode == 0
    assert "--mirror-only" in result.stdout


def test_evaluation_error_mirrored_without_penalties(worker, monkeypatch):
    config, db, zenith, flowt, _ = worker
    monkeypatch.setattr(zenith, "get_weekly_plan", lambda uid: {})
    monkeypatch.setattr(zenith, "get_user_workouts", lambda *args: [])
    monkeypatch.setattr(main, "evaluate_workouts", lambda *args, **kwargs: EvaluationResult(
        errors=["Entrenamiento ambiguo: " + "x" * 400]))
    assert main.run_worker() == 1
    last_run = status_data(db)["lastRun"]
    assert last_run["ok"] is False
    assert last_run["message"].startswith("Fase 2 (evaluación): Entrenamiento ambiguo")
    assert len(last_run["message"]) == 300
    assert last_run["counts"] == dict(completed=0, protected=0, penalized=0, refunded=0)
    for method in ("apply_penalty", "refund_penalty", "record_completed_audit",
                   "record_protected_audit", "backfill_legacy_audit"):
        getattr(flowt, method).assert_not_called()
    assert flowt.get_audited_dates.call_count == 2


@pytest.mark.parametrize("lookback", [10, 50])
def test_initial_load_and_recent_days(worker, lookback):
    config, db, zenith, _, audits = worker
    config["lookback_days"] = lookback
    today = datetime.now(APP_TIMEZONE).date()
    cutoff = today - timedelta(days=max(lookback, 35))
    dates = [date(2020, 1, 1), cutoff - timedelta(days=1), cutoff, today]
    audits.update({day.isoformat(): {"status": "COMPLETADO"} for day in dates})
    at = datetime.now(timezone.utc)
    zenith.update_penalty_mirror(config, audits, None, at, True, None)
    assert set(db.store["penalty_status/zenith-uid/days"]) == {day.isoformat() for day in dates}
    # Con estado previo solo se actualizan los recientes; no se borra el historial.
    for audit in audits.values():
        audit["matched_workout_id"] = "nuevo"
    zenith.update_penalty_mirror(config, audits, None, at, True, None)
    for day in dates:
        data = db.store["penalty_status/zenith-uid/days"][day.isoformat()]
        assert data["workoutId"] == ("nuevo" if day >= cutoff else None)


def test_batches_at_most_400_and_status_last(worker):
    config, db, zenith, _, audits = worker
    audits.update({(date(2020, 1, 1) + timedelta(days=i)).isoformat(): {"status": "COMPLETADO"}
                   for i in range(801)})
    zenith.update_penalty_mirror(config, audits, None, datetime.now(timezone.utc), True, None)
    assert db.batch_sizes == [400, 400, 2]
    assert len(db.store["penalty_status/zenith-uid/days"]) == 801


def test_no_mirror_when_phase_1_fails(monkeypatch):
    monkeypatch.setattr(main, "phase_1_load_and_validate", lambda *args: (None, None, None, 1))
    assert main.run_worker() == 1


@pytest.mark.parametrize("mirror_fails", [False, True])
def test_unexpected_phase_exception_preserved(worker, monkeypatch, mirror_fails):
    _, db, _, _, _ = worker
    db.fail_writes = mirror_fails
    def fail(*args, **kwargs):
        raise RuntimeError("Error inesperado")
    monkeypatch.setattr(main, "phase_2_evaluate", fail)
    with pytest.raises(RuntimeError, match="Error inesperado"):
        main.run_worker()
    if not mirror_fails:
        assert status_data(db)["lastRun"]["ok"] is False


@pytest.mark.parametrize("phase, method", [
    (3, "backfill_legacy_audit"), (4, "refund_penalty"),
    (5, "record_protected_audit"), (6, "record_completed_audit"), (7, "apply_penalty"),
])
def test_financial_phase_failure_mirrored_after_stop(worker, monkeypatch, phase, method):
    _, db, _, flowt, _ = worker
    day = datetime.now(APP_TIMEZONE).date() - timedelta(days=3)
    result = EvaluationResult(
        legacy_backfills=[CompletedMatch(day, "antiguo")],
        refunded=[ProtectedMatch(day, "enfermedad")],
        protected=[ProtectedMatch(day, "vacaciones")],
        completed=[CompletedMatch(day, "entreno")], penalized=[day],
    )
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (result, 0))
    getattr(flowt, method).side_effect = RuntimeError("Operación rechazada")
    assert main.run_worker() == 1
    last_run = status_data(db)["lastRun"]
    assert last_run["ok"] is False
    assert last_run["message"].startswith(f"Fase {phase}:")
    assert flowt.mock_calls[-1][0] == "get_rewards"
    if phase < 7:
        flowt.apply_penalty.assert_not_called()


def test_final_audit_read_failure_returns_nonzero(worker, monkeypatch, capsys):
    _, db, _, flowt, _ = worker
    monkeypatch.setattr(main, "phase_2_evaluate", lambda *args, **kwargs: (EvaluationResult(), 0))
    flowt.get_audited_dates.side_effect = RuntimeError("Lectura rechazada")
    assert main.run_worker() == 2
    assert db.writes_count == 0
    assert "No se pudo actualizar el espejo en Zenith: Lectura rechazada" in capsys.readouterr().err


def test_incomplete_legacy_audits_do_not_block_mirror(worker):
    config, db, zenith, _, audits = worker
    today = datetime.now(APP_TIMEZONE).date().isoformat()
    audits.update({
        "2026-08-01": {"penalty_amount": 10.0},                       # sin estado
        "2026-08-02": {"status": "DESCONOCIDO"},                      # estado no reconocido
        today: {"status": "COMPLETADO", "penalty_amount": None},      # importe nulo
    })
    zenith.update_penalty_mirror(config, audits, None, datetime.now(timezone.utc), True, None)
    days = db.store["penalty_status/zenith-uid/days"]
    assert set(days) == {today}
    assert days[today]["amount"] == 0.0
    assert status_data(db)["lastRun"]["ok"] is True
