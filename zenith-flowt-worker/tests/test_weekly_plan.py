import pytest

from src.zenith_service import ZenithService
from tests.fake_firestore import FakeFirestoreDB


@pytest.mark.parametrize("plan", [None, {}, {"1": None}, {
    "startDate": "2026-03-16",
    "weeksCount": 2,
    "manualActiveWeek": 1,
    "weeks": {"0": {}, "1": {"1": None}},
}])
def test_plan_ausente_o_vacio_no_activa_plantillas(plan):
    db = FakeFirestoreDB()
    if plan is not None:
        db.store["weekly_plans"] = {"user1": plan}
    db.store["weekly_templates"] = {
        "actual": {"userId": "user1", "weeksCount": 1, "weeks": {"0": {"1": "rutina"}}},
        "antigua": {"userId": "user1", "plan": {"1": "rutina"}},
    }

    # Solo se permite leer el documento del plan, nunca consultar plantillas.
    original_collection = db.collection

    def collection(name):
        assert name == "weekly_plans"
        return original_collection(name)

    db.collection = collection
    assert ZenithService(db).get_weekly_plan("user1") == (plan if plan is not None else {})


def test_plan_activo_conserva_todos_los_metadatos():
    db = FakeFirestoreDB()
    plan = {
        "startDate": "2026-03-18", "weeksCount": 3,
        "manualActiveWeek": 2, "weeks": {"2": {"1": "rutina"}},
    }
    db.store["weekly_plans"] = {"user1": plan}
    assert ZenithService(db).get_weekly_plan("user1") == plan
