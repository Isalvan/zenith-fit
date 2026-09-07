import pytest
from datetime import datetime, date, timedelta, time
from zoneinfo import ZoneInfo
from unittest.mock import MagicMock

from src.evaluator import evaluate_workouts, APP_TIMEZONE
from src.types import OperationStatus
from src.flowt_service import FlowtService, sanitize_doc_id
from tests.fake_firestore import FakeFirestoreDB


def test_streak_protection_exempts_scheduled_day_from_penalty():
    """Un día programado sin entreno pero con streak_protection no se multa y va a result.protected."""
    current_time = datetime(2026, 8, 6, 0, 0, 0, tzinfo=APP_TIMEZONE)
    # 2026-08-04 es Martes (día "2" en Zenith)

    weekly_plan = {"2": "routine_martes"}
    workouts = []
    audited_dates = {}
    streak_protections = {
        "2026-08-04": {"date": "2026-08-04", "reason": "sick", "notes": "Fiebre"}
    }

    result = evaluate_workouts(
        weekly_plan=weekly_plan,
        workouts=workouts,
        audited_dates=audited_dates,
        current_time=current_time,
        lookback_days=7,
        start_date=date(2026, 8, 3),
        min_start_date=date(2026, 8, 1),
        streak_protections=streak_protections
    )

    assert len(result.penalized) == 0
    assert len(result.completed) == 0
    assert len(result.protected) == 1
    assert result.protected[0].scheduled_date == date(2026, 8, 4)
    assert result.protected[0].reason == "sick"


def test_retroactive_refund_detected_when_penalized_day_gets_streak_protection():
    """Si un día previo estaba MULTADO en auditoría y ahora tiene streak_protection, va a result.refunded."""
    current_time = datetime(2026, 8, 10, 23, 59, 59, tzinfo=APP_TIMEZONE)
    weekly_plan = {"2": "routine_martes"}
    workouts = []
    audited_dates = {
        "2026-08-04": {"status": "MULTADO", "penalty_amount": 10.0}
    }
    streak_protections = {
        "2026-08-04": {"date": "2026-08-04", "reason": "vacation"}
    }

    result = evaluate_workouts(
        weekly_plan=weekly_plan,
        workouts=workouts,
        audited_dates=audited_dates,
        current_time=current_time,
        lookback_days=10,
        start_date=date(2026, 8, 1),
        min_start_date=date(2026, 8, 1),
        streak_protections=streak_protections
    )

    assert len(result.penalized) == 0
    assert len(result.refunded) == 1
    assert result.refunded[0].scheduled_date == date(2026, 8, 4)
    assert result.refunded[0].reason == "vacation"


def test_flowt_service_record_protected_audit():
    """record_protected_audit guarda el documento en penalty_audit_logs con status='PROTEGIDO'."""
    db = FakeFirestoreDB()
    service = FlowtService(db)

    status = service.record_protected_audit(
        user_id="user123",
        date_str="2026-08-04",
        reason="sick",
        dry_run=False
    )
    assert status == OperationStatus.CREATED

    audit_snap = db.collection("penalty_audit_logs").document("user123_2026-08-04").get()
    assert audit_snap.exists
    assert audit_snap.to_dict()["status"] == "PROTEGIDO"
    assert audit_snap.to_dict()["protection_reason"] == "sick"
    assert audit_snap.to_dict()["penalty_amount"] == 0.0

    # Idempotencia: segunda llamada no duplica
    status2 = service.record_protected_audit("user123", "2026-08-04", "sick", dry_run=False)
    assert status2 == OperationStatus.ALREADY_PROCESSED


def test_flowt_service_refund_penalty_deletes_movements_and_updates_audit():
    """refund_penalty elimina los movimientos previos de la multa y actualiza la auditoría a PROTEGIDO."""
    db = FakeFirestoreDB()
    service = FlowtService(db)

    # 1. Configurar huchas de usuario
    db.collection("huchas").document("src_hucha").set({"userId": "user123", "nombre": "Personal"})
    db.collection("huchas").document("tgt_hucha").set({"userId": "user123", "nombre": "Ahorros"})

    # 2. Aplicar multa previa
    op_status, mov_id = service.apply_penalty(
        user_id="user123",
        date_str="2026-08-04",
        source_hucha_id="src_hucha",
        target_hucha_id="tgt_hucha",
        amount=10.0,
        dry_run=False
    )
    assert op_status == OperationStatus.CREATED

    transfer_id = sanitize_doc_id("zenith_penalty_user123_2026-08-04")
    out_snap = db.collection("movimientos").document(f"{transfer_id}_out").get()
    in_snap = db.collection("movimientos").document(f"{transfer_id}_in").get()
    assert out_snap.exists
    assert in_snap.exists

    # 3. Ejecutar reembolso por protección posterior
    refund_status, refunded_amount = service.refund_penalty(
        user_id="user123",
        date_str="2026-08-04",
        reason="vacation",
        dry_run=False
    )
    assert refund_status == OperationStatus.REVERTED
    assert refunded_amount == 10.0

    # Verificar que los movimientos se borraron en Flowt
    out_after = db.collection("movimientos").document(f"{transfer_id}_out").get()
    in_after = db.collection("movimientos").document(f"{transfer_id}_in").get()
    assert not out_after.exists
    assert not in_after.exists

    # Verificar que la auditoría pasó a PROTEGIDO
    audit_after = db.collection("penalty_audit_logs").document("user123_2026-08-04").get()
    assert audit_after.exists
    assert audit_after.to_dict()["status"] == "PROTEGIDO"
    assert audit_after.to_dict()["protection_reason"] == "vacation"
    assert audit_after.to_dict()["reverted_penalty_amount"] == 10.0
