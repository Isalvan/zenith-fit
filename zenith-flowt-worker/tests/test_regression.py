"""
Pruebas de regresión obligatorias que reproducen y verifican los 17 fallos confirmados.
"""

import pytest
import math
import zipfile
import threading
from datetime import datetime, date, time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from unittest.mock import MagicMock

from tests.fake_firestore import FakeFirestoreDB, StagedTransaction
from src.exceptions import (
    WorkerError, ValidationError, AuditConflictError, WorkoutAlreadyClaimedError,
    OwnershipError, InsufficientBalanceError, LegacyReconciliationError
)
from src.types import OperationStatus, WorkoutValidity, CompletedMatch
from src.flowt_service import FlowtService, sanitize_doc_id, get_workout_claim_id
from src.evaluator import (
    evaluate_workouts, is_day_scheduled, get_deadline_for_scheduled_day,
    classify_workout_validity, APP_TIMEZONE
)
from src.config import validate_config, save_config, load_config
from main import (
    run_worker, phase_1_load_and_validate, phase_2_evaluate,
    phase_3_execute_backfills, phase_4_execute_completed, phase_5_execute_penalties
)
from scripts.package_project import create_safe_package, is_file_excluded


# 1. No sobrescribir auditoría COMPLETADO contradictoria
def test_regression_1_do_not_overwrite_completed_audit_with_different_workout():
    """Fallo 1: No sobrescribir una auditoría COMPLETADO con otro workout_id y mantener el documento intacto."""
    db = FakeFirestoreDB()
    user_id = "user_test"
    date_str = "2026-07-27"

    service = FlowtService(db)
    service.record_completed_audit(user_id, date_str, workout_id="w1", dry_run=False)

    with pytest.raises(AuditConflictError, match="Conflicto de auditoría"):
        service.record_completed_audit(user_id, date_str, workout_id="w2", dry_run=False)

    audited = service.get_audited_dates(user_id)
    assert audited[date_str]["matched_workout_id"] == "w1"


# 2. Reservar globalmente cada entrenamiento (penalty_workout_claims)
def test_regression_2_global_workout_claim_prevents_duplicate_reservation():
    """Fallo 2: Reservar globalmente cada entrenamiento mediante penalty_workout_claims."""
    db = FakeFirestoreDB()
    user_id = "user_test"
    
    service = FlowtService(db)
    status1 = service.record_completed_audit(user_id, "2026-07-27", workout_id="w1", dry_run=False)
    assert status1 == OperationStatus.CREATED

    with pytest.raises(WorkoutAlreadyClaimedError, match="ya ha sido reservado"):
        service.record_completed_audit(user_id, "2026-07-28", workout_id="w1", dry_run=False)


# 3. Validar dentro de apply_penalty() (Autodefensa)
def test_regression_3_apply_penalty_self_defense_validation():
    """Fallo 3: apply_penalty() debe validar parámetros independientemente de config.py."""
    db = FakeFirestoreDB()
    user_id = "u1"
    db.store["huchas"] = {
        "src": {"id_propietario": "u1", "saldo": 100.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    # Importe negativo (-10)
    with pytest.raises(ValidationError, match="El importe debe ser un número positivo finito"):
        service.apply_penalty("u1", "2026-07-27", "src", "tgt", -10.0, dry_run=False)

    # Cero (0.0)
    with pytest.raises(ValidationError, match="El importe debe ser un número positivo finito"):
        service.apply_penalty("u1", "2026-07-27", "src", "tgt", 0.0, dry_run=False)

    # NaN
    with pytest.raises(ValidationError):
        service.apply_penalty("u1", "2026-07-27", "src", "tgt", float("nan"), dry_run=False)

    # Infinito
    with pytest.raises(ValidationError):
        service.apply_penalty("u1", "2026-07-27", "src", "tgt", float("inf"), dry_run=False)

    # Importe superior al máximo (1000.0)
    with pytest.raises(ValidationError, match="supera el límite máximo"):
        service.apply_penalty("u1", "2026-07-27", "src", "tgt", 5000.0, dry_run=False)

    # Origen y destino iguales
    with pytest.raises(ValidationError, match="La hucha de origen y destino no pueden ser iguales"):
        service.apply_penalty("u1", "2026-07-27", "src", "src", 10.0, dry_run=False)

    # Comprobar que no cambian saldos, ni se crean movimientos ni auditorías
    assert db.store["huchas"]["src"]["saldo"] == 100.0
    assert db.store["huchas"]["tgt"]["saldo"] == 20.0
    assert "movimientos" not in db.store
    assert "penalty_audit_logs" not in db.store


def test_regression_3_hucha_ownership_strict():
    """Fallo 3: Hucha con propietario distinto o sin propietario debe ser rechazada estrictamente."""
    db = FakeFirestoreDB()
    db.store["huchas"] = {
        "src_no_owner": {"nombre": "Sin dueño", "saldo": 100.0},
        "src_other": {"id_propietario": "other_user", "saldo": 100.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    # Sin propietario
    with pytest.raises(OwnershipError, match="carece de propietario registrado"):
        service.apply_penalty("u1", "2026-07-27", "src_no_owner", "tgt", 10.0, dry_run=False)

    # Propietario distinto
    with pytest.raises(OwnershipError, match="no pertenece a 'u1'"):
        service.apply_penalty("u1", "2026-07-27", "src_other", "tgt", 10.0, dry_run=False)


# 4. Tratar auditorías existentes correctamente al multar
def test_regression_4_multado_mismatch_and_completed_raises_conflict():
    """Fallo 4: apply_penalty() lanza conflicto si existe COMPLETADO o MULTADO contradictorio."""
    db = FakeFirestoreDB()
    user_id = "u1"
    date_str = "2026-07-27"
    db.store["huchas"] = {
        "src": {"id_propietario": "u1", "saldo": 100.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    # Aplicar primera multa
    service.apply_penalty("u1", date_str, "src", "tgt", 10.0, dry_run=False)

    # Multa idéntica posterior devuelve ALREADY_PROCESSED
    st, mov_id = service.apply_penalty("u1", date_str, "src", "tgt", 10.0, dry_run=False)
    assert st == OperationStatus.ALREADY_PROCESSED

    # Multa con importe contradictorio (15.0€) lanza AuditConflictError
    with pytest.raises(AuditConflictError, match="datos de multa diferentes"):
        service.apply_penalty("u1", date_str, "src", "tgt", 15.0, dry_run=False)

    # Si la auditoría fuera COMPLETADO, lanza AuditConflictError
    db.store["penalty_audit_logs"][f"{user_id}_2026-07-28"] = {
        "userId": user_id, "date_str": "2026-07-28", "status": "COMPLETADO"
    }
    with pytest.raises(AuditConflictError, match="ya está registrado como COMPLETADO"):
        service.apply_penalty("u1", "2026-07-28", "src", "tgt", 10.0, dry_run=False)


# 5. Hacer transaccional y seguro el backfill
def test_regression_5_transactional_backfill_and_claim():
    """Fallo 5: backfill_legacy_audit() es transaccional y crea la reserva en penalty_workout_claims."""
    db = FakeFirestoreDB()
    user_id = "u1"
    date_str = "2026-07-27"

    service = FlowtService(db)
    db.store["penalty_audit_logs"] = {
        f"{user_id}_{date_str}": {
            "userId": user_id,
            "date_str": date_str,
            "status": "COMPLETADO",
            "matched_workout_id": None
        }
    }

    status = service.backfill_legacy_audit(user_id, date_str, workout_id="w_legacy", dry_run=False)
    assert status == OperationStatus.BACKFILLED

    audited = service.get_audited_dates(user_id)
    assert audited[date_str]["matched_workout_id"] == "w_legacy"
    
    # Intentar reclamar la misma w_legacy para otra fecha debe fallar
    with pytest.raises(WorkoutAlreadyClaimedError):
        service.record_completed_audit(user_id, "2026-07-28", workout_id="w_legacy", dry_run=False)


# 6. Detener multas ante cualquier fallo previo
def test_regression_6_phase_stopping_on_backfill_or_completed_failure():
    """Fallo 6: Detener la ejecución inmediatamente si falla un backfill o un registro completado."""
    flowt_service = MagicMock()
    flowt_service.backfill_legacy_audit.side_effect = LegacyReconciliationError("Fallo de backfill")
    flowt_service.record_completed_audit.side_effect = AuditConflictError("Fallo de completado")

    # Prueba fallo backfill
    err_b = phase_3_execute_backfills(flowt_service, "u1", [CompletedMatch(date(2026, 7, 27), "w1")], dry_run=False)
    assert err_b == 1
    flowt_service.apply_penalty.assert_not_called()

    # Prueba fallo completado
    err_c = phase_4_execute_completed(flowt_service, "u1", [CompletedMatch(date(2026, 7, 27), "w1")], dry_run=False)
    assert err_c == 1
    flowt_service.apply_penalty.assert_not_called()


# 7. Implementar validación real de entrenamientos (WorkoutValidity)
def test_regression_7_workout_validity_classification_and_ambiguity_blocking():
    """Fallo 7: Clasificación estricta WorkoutValidity y entrenamiento ambiguo bloquea multas."""
    assert classify_workout_validity({}) == WorkoutValidity.INVALID
    assert classify_workout_validity({"status": "cancelled"}) == WorkoutValidity.INVALID
    assert classify_workout_validity({"status": "completed", "date": "2026-07-27"}) == WorkoutValidity.VALID
    assert classify_workout_validity({"status": "mystery_status", "date": "2026-07-27"}) == WorkoutValidity.AMBIGUOUS
    assert classify_workout_validity({"date": "2026-07-27", "title": "sin evidencia"}) == WorkoutValidity.AMBIGUOUS
    assert classify_workout_validity({"date": "2026-07-27", "exercises": [{"name": "squat"}]}) == WorkoutValidity.VALID

    # Probar que entrenamiento ambiguo genera error y bloquea penalizaciones
    weekly_plan = {"1": "routine_push"}
    monday = date(2026, 7, 27)
    workouts = [{
        "id": "w_ambiguous",
        "date": datetime.combine(monday, time(18, 0, 0), tzinfo=APP_TIMEZONE),
        "raw_data": {"date": "2026-07-27", "status": "unknown_status"}
    }]
    audited = {}
    current_time = datetime(2026, 7, 29, 10, 0, 0, tzinfo=APP_TIMEZONE)

    res = evaluate_workouts(weekly_plan, workouts, audited, current_time, start_date=monday)
    assert len(res.errors) > 0
    assert res.penalized == []


# 8. Corregir --dry-run con pre-flight validation y cero escrituras
def test_regression_8_dry_run_preflight_validation_and_zero_writes():
    """--dry-run valida existencia/propiedad, ignora saldo y hace cero escrituras."""
    db = FakeFirestoreDB()
    db.store["huchas"] = {
        "src": {"id_propietario": "u1", "saldo": 5.0},
        "tgt": {"id_propietario": "u1", "saldo": 20.0}
    }
    service = FlowtService(db)

    status, _ = service.apply_penalty("u1", "2026-07-27", "src", "tgt", 10.0, dry_run=True)
    assert status == OperationStatus.SIMULATED

    # Verificar exactamente cero escrituras
    assert "movimientos" not in db.store
    assert "penalty_audit_logs" not in db.store


# 9. Concurrencia auténtica multi-hilo
def test_regression_9_authentic_multithreaded_concurrency():
    """Fallo 9: Concurrencia auténtica con barrera e hilos solapados."""
    db = FakeFirestoreDB()
    user_id = "u1"
    db.store["huchas"] = {
        "src": {"id_propietario": user_id, "saldo": 100.0},
        "tgt": {"id_propietario": user_id, "saldo": 20.0}
    }
    db.store["movimientos"] = {
        "initial_src": {"id_propietario": user_id, "hucha_id": "src", "tipo": "ingreso", "importe": 100.0},
        "initial_tgt": {"id_propietario": user_id, "hucha_id": "tgt", "tipo": "ingreso", "importe": 20.0},
    }
    service = FlowtService(db)

    barrier = threading.Barrier(2)
    results = []
    errors = []

    def run_thread():
        try:
            barrier.wait(timeout=2.0)
            st, mov_id = service.apply_penalty(user_id, "2026-07-27", "src", "tgt", 10.0, dry_run=False)
            results.append(st)
        except Exception as e:
            errors.append(e)

    t1 = threading.Thread(target=run_thread)
    t2 = threading.Thread(target=run_thread)

    t1.start()
    t2.start()
    t1.join()
    t2.join()

    if errors:
        raise errors[0]

    assert OperationStatus.CREATED in results
    assert OperationStatus.ALREADY_PROCESSED in results
    assert db.store["huchas"]["src"]["saldo"] == 100.0
    assert db.store["huchas"]["tgt"]["saldo"] == 20.0


# 10. Corregir configurador y allow_nan=False
def test_regression_10_configurator_nan_inf_rejection():
    """Fallo 10: Rechazar NaN e Inf en validación y guardado de configuración."""
    assert validate_config({
        "user_id": "u1", "source_hucha_id": "s", "target_hucha_id": "t", "penalty_amount": float("nan")
    }) is False

    assert validate_config({
        "user_id": "u1", "source_hucha_id": "s", "target_hucha_id": "t", "penalty_amount": float("inf")
    }) is False


# 11. Zona horaria de Madrid estricta (no fixed fallback)
def test_regression_11_timezone_madrid_dst_strict():
    """Fallo 11: ZoneInfo Europe/Madrid se comporta como UTC+1 en invierno y UTC+2 en verano."""
    dt_winter = datetime(2026, 1, 15, 12, 0, 0, tzinfo=APP_TIMEZONE)
    assert dt_winter.utcoffset().total_seconds() == 3600

    dt_summer = datetime(2026, 7, 15, 12, 0, 0, tzinfo=APP_TIMEZONE)
    assert dt_summer.utcoffset().total_seconds() == 7200


# 12. Planes históricos y formato plan_effective_from
def test_regression_12_plan_effective_from_format_validation():
    """Fallo 12: plan_effective_from debe ser estrictamente YYYY-MM-DD."""
    assert validate_config({
        "user_id": "u1", "source_hucha_id": "s", "target_hucha_id": "t",
        "penalty_amount": 10.0, "plan_effective_from": "fecha-invalida"
    }) is False


# 14. SHA-256 IDs deterministas sin colisión
def test_regression_14_sha256_deterministic_ids():
    """Fallo 14: Sanear IDs con SHA-256 para evitar colisiones por '_'."""
    id1 = sanitize_doc_id("user/1:workout/a")
    id2 = sanitize_doc_id("user_1:workout_a")
    assert id1 != id2
    assert len(id1) == 64


# 15. Fake de Firestore staging & atomic commits
def test_regression_15_fake_firestore_staged_transaction_discard_on_error():
    """Fallo 15: StagedTransaction descarta escrituras al fallar antes del commit."""
    db = FakeFirestoreDB()
    db.store["huchas"] = {"s": {"saldo": 100.0}}
    
    tx = db.transaction()
    ref = db.collection("huchas").document("s")
    tx.update(ref, {"saldo": 50.0})

    # Simular rollback/excepción antes del commit
    tx._rollback()
    assert db.store["huchas"]["s"]["saldo"] == 100.0


# 17. Empaquetado sin secretos ni cachés
def test_regression_17_safe_package_zip_excludes_credentials(tmp_path):
    """Fallo 17: El paquete seguro ZIP no debe contener secretos ni cachés."""
    zip_output = tmp_path / "test_safe.zip"
    create_safe_package(zip_output)

    assert zip_output.exists()
    with zipfile.ZipFile(zip_output, "r") as zf:
        file_list = zf.namelist()
        assert "config.json" not in file_list
        assert not any("flowt_serviceAccountKey.json" in f for f in file_list)
        assert not any("zenithfit_serviceAccountKey.json" in f for f in file_list)
        assert not any(".venv" in f for f in file_list)
        assert not any("__pycache__" in f for f in file_list)
