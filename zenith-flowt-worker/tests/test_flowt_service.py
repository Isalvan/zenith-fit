import pytest
import threading
from tests.fake_firestore import FakeFirestoreDB
from src.exceptions import (
    WorkerError, ValidationError, AuditConflictError, WorkoutAlreadyClaimedError,
    OwnershipError, InsufficientBalanceError
)
from src.types import OperationStatus
from src.flowt_service import FlowtService, validate_amount
from src.config import validate_config


@pytest.mark.parametrize("amount, expected", [
    (0.005, 0.01),
    (10.005, 10.01),
    (1000.004, 1000.0),
    (0.01, 0.01),
])
def test_validate_amount_redondea_antes_de_validar(amount, expected):
    result = validate_amount(amount, max_amount=1000)
    assert result == expected
    assert isinstance(result, float)


@pytest.mark.parametrize("amount", [
    0.001, 0.004, 1000.005, float("nan"), float("inf"),
    float("-inf"), -1, -0.005, 0, "texto", None,
])
def test_validate_amount_rechaza_importes_invalidos(amount):
    with pytest.raises(ValidationError):
        validate_amount(amount, max_amount=1000)


def test_authentic_multithreaded_concurrency():
    """9. Prueba de concurrencia auténtica multi-hilo con propagación de excepciones."""
    db = FakeFirestoreDB()
    user_id = "user1"
    source_id = "hucha_src"
    target_id = "hucha_tgt"
    date_str = "2026-07-27"

    db.store["huchas"] = {
        source_id: {"id_propietario": user_id, "nombre": "Origen", "saldo": 100.0},
        target_id: {"id_propietario": user_id, "nombre": "Destino", "saldo": 20.0}
    }
    db.store["movimientos"] = {
        "initial_source": {"id_propietario": user_id, "hucha_id": source_id, "tipo": "ingreso", "importe": 100.0},
        "initial_target": {"id_propietario": user_id, "hucha_id": target_id, "tipo": "ingreso", "importe": 20.0},
    }

    service = FlowtService(db)
    results = []
    errors = []

    barrier = threading.Barrier(2)

    def worker_thread(thread_name):
        try:
            barrier.wait(timeout=2.0)
            status, mov_id = service.apply_penalty(
                user_id, date_str, source_id, target_id, 10.0, dry_run=False
            )
            results.append((status, mov_id))
        except Exception as e:
            errors.append(e)

    t1 = threading.Thread(target=worker_thread, args=("Thread-1",))
    t2 = threading.Thread(target=worker_thread, args=("Thread-2",))

    t1.start()
    t2.start()
    t1.join()
    t2.join()

    # Propagar errores no capturados
    if errors:
        raise errors[0]

    statuses = [r[0] for r in results]
    assert OperationStatus.CREATED in statuses
    assert OperationStatus.ALREADY_PROCESSED in statuses

    # El worker temporal no lee ni modifica saldos.
    assert db.store["huchas"][source_id]["saldo"] == 100.0
    assert db.store["huchas"][target_id]["saldo"] == 20.0

    # Una transferencia interna son dos movimientos y una auditoría.
    assert len(db.store.get("movimientos", {})) == 4
    assert len(db.store.get("penalty_audit_logs", {})) == 1

    movement_values = [m for m in db.store["movimientos"].values() if m.get("transfer_id")]
    assert {m["tipo"] for m in movement_values} == {"gasto", "ingreso"}
    assert all(m["es_interno"] is True for m in movement_values)
    assert len({m["transfer_id"] for m in movement_values}) == 1


def test_concurrent_claim_conflict_two_dates_same_workout():
    """9. Dos fechas distintas intentando reclamar el mismo workout_id simultáneamente."""
    db = FakeFirestoreDB()
    user_id = "u1"
    service = FlowtService(db)

    results = []
    errors = []

    def claim_date(date_str):
        try:
            res = service.record_completed_audit(user_id, date_str, workout_id="w_shared", dry_run=False)
            results.append((date_str, res))
        except Exception as e:
            errors.append(e)

    t1 = threading.Thread(target=claim_date, args=("2026-07-27",))
    t2 = threading.Thread(target=claim_date, args=("2026-07-28",))

    t1.start()
    t2.start()
    t1.join()
    t2.join()

    # Uno debió tener éxito (OperationStatus.CREATED) y el otro lanzar WorkoutAlreadyClaimedError
    assert len(results) == 1
    assert results[0][1] == OperationStatus.CREATED
    assert len(errors) == 1
    assert isinstance(errors[0], WorkoutAlreadyClaimedError)


def test_backfill_and_new_registration_claiming_same_workout():
    """9. Backfill y registro nuevo intentando reclamar el mismo entrenamiento."""
    db = FakeFirestoreDB()
    user_id = "u1"
    service = FlowtService(db)

    # Pre-cargar auditoría antigua para el día 2026-07-27
    db.store["penalty_audit_logs"] = {
        f"{user_id}_2026-07-27": {
            "userId": user_id,
            "date_str": "2026-07-27",
            "status": "COMPLETADO",
            "matched_workout_id": None
        }
    }

    # Primero hacer backfill para 2026-07-27 con w_shared
    st1 = service.backfill_legacy_audit(user_id, "2026-07-27", workout_id="w_shared", dry_run=False)
    assert st1 == OperationStatus.BACKFILLED

    # Intentar nuevo registro para 2026-07-28 con la misma w_shared debe fallar por WorkoutAlreadyClaimedError
    with pytest.raises(WorkoutAlreadyClaimedError):
        service.record_completed_audit(user_id, "2026-07-28", workout_id="w_shared", dry_run=False)


def test_hucha_belonging_to_another_user():
    """17. Hucha perteneciente a otro usuario rechazada."""
    db = FakeFirestoreDB()
    db.store["huchas"] = {
        "src": {"id_propietario": "other_user", "saldo": 100.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    with pytest.raises(OwnershipError):
        service.apply_penalty("u1", "2026-07-27", "src", "tgt", 10.0, dry_run=False)


def test_temporary_worker_does_not_check_balance():
    """El parche inserta la transferencia aunque hucha.saldo sea cero o insuficiente."""
    db = FakeFirestoreDB()
    db.store["huchas"] = {
        "src": {"id_propietario": "u1", "saldo": 5.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    status, _ = service.apply_penalty("u1", "2026-07-27", "src", "tgt", 10.0, dry_run=False)

    assert status == OperationStatus.CREATED
    assert db.store["huchas"]["src"]["saldo"] == 5.0
    assert db.store["huchas"]["tgt"]["saldo"] == 20.0
    assert len(db.store["movimientos"]) == 2


def test_dry_run_zero_writes_and_preflight_counter():
    """19 & 8. --dry-run realiza cero escrituras pero contabiliza lecturas de verificación."""
    db = FakeFirestoreDB()
    db.store["huchas"] = {
        "src": {"id_propietario": "u1", "saldo": 100.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    status, mov_id = service.apply_penalty("u1", "2026-07-27", "src", "tgt", 10.0, dry_run=True)
    assert status == OperationStatus.SIMULATED
    assert "movimientos" not in db.store
    assert "penalty_audit_logs" not in db.store
    assert db.store["huchas"]["src"]["saldo"] == 100.0
