import json
from datetime import datetime, timezone

import pytest

from backup_export import BACKUP_COLLECTIONS, build_backup, create_zenith_client
from fake_firestore import FakeFirestoreDB


def test_backup_matches_app_format_and_scopes_records_to_user():
    db = FakeFirestoreDB()
    now = datetime(2026, 10, 18, 1, 2, 3, 456000, tzinfo=timezone.utc)
    db.collection("workouts").document("mine").set({"userId": "u1", "createdAt": now, "nested": {"at": now}})
    db.collection("workouts").document("other").set({"userId": "u2"})
    db.collection("weekly_plans").document("u1").set({"weeksCount": 2, "updatedAt": now})
    db.collection("weekly_plans").document("u2").set({"weeksCount": 8})
    db.collection("weight_logs").document("u1").collection("entries").document("2026-10-18").set({"weight": 70, "date": now})
    db.collection("weight_logs").document("u2").collection("entries").document("2026-10-18").set({"weight": 90})
    db.collection("streak_protections").document("u1").collection("entries").document("2026-10-17").set({"reason": "salud", "date": "2026-10-17"})

    backup = build_backup(db, "u1", exported_at="2026-10-18T01:02:03.456Z")
    encoded = json.loads(json.dumps(backup))
    assert set(encoded) == {"format", "version", "exportedAt", "collections"}
    assert encoded["format"] == "zenithfit-backup"
    assert encoded["version"] == 1
    assert encoded["exportedAt"] == "2026-10-18T01:02:03.456Z"
    assert list(encoded["collections"]) == list(BACKUP_COLLECTIONS)
    assert [item["id"] for item in encoded["collections"]["workouts"]] == ["mine"]
    assert encoded["collections"]["workouts"][0]["createdAt"] == "2026-10-18T01:02:03.456Z"
    assert encoded["collections"]["workouts"][0]["nested"]["at"] == "2026-10-18T01:02:03.456Z"
    assert encoded["collections"]["weekly_plans"] == [{"id": "u1", "weeksCount": 2, "updatedAt": "2026-10-18T01:02:03.456Z"}]
    assert encoded["collections"]["weight_logs"][0]["id"] == "2026-10-18"
    assert len(encoded["collections"]["streak_protections"]) == 1
    assert all(not docs for name, docs in encoded["collections"].items() if name not in {"workouts", "weekly_plans", "weight_logs", "streak_protections"})


@pytest.mark.parametrize("value", ["", "{no-es-json"])
def test_client_requires_valid_credential_without_leaking_it(monkeypatch, value):
    monkeypatch.setenv("ZENITH_SERVICE_ACCOUNT_JSON", value)
    with pytest.raises(RuntimeError) as error:
        create_zenith_client()
    assert "no-es-json" not in str(error.value)
    assert error.value.__suppress_context__ or error.value.__context__ is None
