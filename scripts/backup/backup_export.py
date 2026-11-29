"""Exporta una copia compatible con Ajustes → Importar copia JSON."""

import json
import os
from datetime import date, datetime, timezone
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, firestore

BACKUP_COLLECTIONS = (
    "workouts", "routines", "weekly_plans", "weekly_templates",
    "custom_exercises", "weight_logs", "streak_protections",
)


def _json_value(value):
    """Serializa timestamps igual que toISOString() en la app."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    if isinstance(value, dict):
        return {key: _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return value


def _snapshot_documents(collection_ref, user_id=None):
    for snapshot in collection_ref.stream():
        data = snapshot.to_dict() or {}
        if user_id is None or data.get("userId") == user_id:
            yield {"id": snapshot.id, **data}


def build_backup(db, user_id, exported_at=None):
    """Lee solo documentos de las rutas que forman parte de la copia de la app."""
    collections = {name: [] for name in BACKUP_COLLECTIONS}
    for name in ("workouts", "routines", "weekly_templates", "custom_exercises", "streak_protections"):
        collections[name] = list(_snapshot_documents(db.collection(name), user_id))

    plan = db.collection("weekly_plans").document(user_id).get()
    if plan.exists:
        collections["weekly_plans"] = [{"id": plan.id, **(plan.to_dict() or {})}]

    for name in ("weight_logs", "streak_protections"):
        entries = db.collection(name).document(user_id).collection("entries")
        # Las subcolecciones ya están aisladas por UID; protecciones también se representan en la colección raíz.
        if name == "weight_logs":
            collections[name] = list(_snapshot_documents(entries))
        else:
            root_ids = {item["id"] for item in collections[name]}
            for item in _snapshot_documents(entries):
                if item["id"] not in root_ids:
                    collections[name].append(item)

    return {
        "format": "zenithfit-backup",
        "version": 1,
        "exportedAt": exported_at or datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "collections": _json_value(collections),
    }


def create_zenith_client():
    """Cliente de Firestore con la credencial de ZENITH_SERVICE_ACCOUNT_JSON."""
    raw = os.getenv("ZENITH_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        raise RuntimeError("Falta configurar ZENITH_SERVICE_ACCOUNT_JSON.")
    try:
        info = json.loads(raw)
    except json.JSONDecodeError:
        # Sin encadenar el error: incluiría el contenido del secreto
        raise RuntimeError("ZENITH_SERVICE_ACCOUNT_JSON no contiene un JSON válido.") from None
    try:
        app = firebase_admin.get_app("zenithfit")
    except ValueError:
        app = firebase_admin.initialize_app(credentials.Certificate(info), name="zenithfit")
    return firestore.client(app=app)


def main():
    user_id = os.getenv("ZENITH_USER_ID", "").strip()
    if not user_id:
        raise RuntimeError("Falta configurar ZENITH_USER_ID.")
    backup = build_backup(create_zenith_client(), user_id)
    filename = f"zenith-backup-{date.today().isoformat()}.json"
    Path(filename).write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Copia creada: {filename}")


if __name__ == "__main__":
    main()
