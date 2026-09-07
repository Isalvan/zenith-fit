import pytest
import zipfile
from pathlib import Path
from unittest.mock import MagicMock

from tests.fake_firestore import FakeFirestoreDB
from src.types import OperationStatus, CompletedMatch
from src.exceptions import AuditConflictError, LegacyReconciliationError, InsufficientBalanceError
from main import (
    run_worker, phase_1_load_and_validate, phase_2_evaluate,
    phase_3_execute_backfills, phase_4_execute_completed, phase_5_execute_penalties
)
from scripts.package_project import create_safe_package, is_file_excluded


def test_phase_stopping_backfill_failure_stops_all_penalties():
    """6. Si falla un backfill, se detiene la ejecución inmediatamente sin aplicar multas."""
    flowt_service = MagicMock()
    flowt_service.backfill_legacy_audit.side_effect = LegacyReconciliationError("Backfill imposible")
    
    legacy_backfills = [CompletedMatch(scheduled_date=MagicMock(), workout_id="w1")]

    err = phase_3_execute_backfills(flowt_service, "user1", legacy_backfills, dry_run=False)
    assert err == 1
    # Multas (fase 5) NUNCA debe ser invocada si la fase 3 devuelve error
    flowt_service.apply_penalty.assert_not_called()


def test_phase_stopping_completed_failure_stops_all_penalties():
    """6. Si falla un registro COMPLETADO, se detiene inmediatamente sin iniciar el bucle de multas."""
    flowt_service = MagicMock()
    flowt_service.record_completed_audit.side_effect = AuditConflictError("Conflicto en completado")

    completed_matches = [CompletedMatch(scheduled_date=MagicMock(), workout_id="w1")]

    err = phase_4_execute_completed(flowt_service, "user1", completed_matches, dry_run=False)
    assert err == 1
    flowt_service.apply_penalty.assert_not_called()


def test_safe_packaging_zip_excludes_secrets_and_caches(tmp_path):
    """17. Comprobar que el script de empaquetado seguro excluye credenciales, config y cachés."""
    zip_output = tmp_path / "test_package.zip"
    create_safe_package(zip_output)

    assert zip_output.exists()

    with zipfile.ZipFile(zip_output, "r") as zf:
        file_list = zf.namelist()
        
        # Verificar que NO contiene secretos ni cachés
        assert "config.json" not in file_list
        assert not any("flowt_serviceAccountKey.json" in f for f in file_list)
        assert not any("zenithfit_serviceAccountKey.json" in f for f in file_list)
        assert not any(".venv" in f for f in file_list)
        assert not any("__pycache__" in f for f in file_list)
        assert not any(".pytest_cache" in f for f in file_list)

        # Verificar que SÍ incluye archivos de código y documentación
        assert "README.md" in file_list
        assert "requirements.txt" in file_list
        assert "main.py" in file_list
        assert "configure.py" in file_list
        assert "src/evaluator.py" in file_list
