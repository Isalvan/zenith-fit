import os
import json
import math
from pathlib import Path
from datetime import datetime
from typing import Dict, Any, Optional

from src.exceptions import ValidationError

BASE_DIR = Path(__file__).resolve().parent.parent
CONFIG_FILE = BASE_DIR / "config.json"
CREDENTIALS_DIR = BASE_DIR / "credentials"

DEFAULT_CONFIG = {
    # ``user_id`` se conserva únicamente para migrar configuraciones antiguas
    # en las que Zenith y Flowt compartían por error un único UID.
    "user_id": "",
    "zenith_user_id": "",
    "flowt_user_id": "",
    "source_hucha_id": "",
    "source_hucha_name": "",
    "target_hucha_id": "",
    "target_hucha_name": "",
    "penalty_amount": 10.0,
    "max_penalty_amount": 1000.0,
    "lookback_days": 30,
    "plan_effective_from": "2026-07-27",
    "flexible_weekly": True,
    "rules_v2_from": "2026-10-26",
    "grace_days_per_month": 2,
    "escalation_factor": 1.2,
    "escalation_cap": 2.0,
    "reward_amount": 20.0,
    "reward_weeks": 4,
    "flowt_key_path": str(CREDENTIALS_DIR / "flowt_serviceAccountKey.json"),
    "zenith_key_path": str(CREDENTIALS_DIR / "zenithfit_serviceAccountKey.json")
}


def load_config() -> dict:
    """Carga la configuración desde config.json y/o variables de entorno."""
    data = {}
    if CONFIG_FILE.exists():
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception as e:
            print(f"⚠️ Error al leer config.json: {e}")

    merged = dict(DEFAULT_CONFIG)
    merged.update(data)

    # Sobrescribir con variables de entorno si están presentes (útil para CI/CD y GitHub Actions)
    env_mappings = {
        "ZENITH_USER_ID": "zenith_user_id",
        "FLOWT_USER_ID": "flowt_user_id",
        "SOURCE_HUCHA_ID": "source_hucha_id",
        "SOURCE_HUCHA_NAME": "source_hucha_name",
        "TARGET_HUCHA_ID": "target_hucha_id",
        "TARGET_HUCHA_NAME": "target_hucha_name",
        "FLOWT_KEY_PATH": "flowt_key_path",
        "ZENITH_KEY_PATH": "zenith_key_path",
        "PLAN_EFFECTIVE_FROM": "plan_effective_from",
        "RULES_V2_FROM": "rules_v2_from",
    }
    for env_var, config_key in env_mappings.items():
        val = os.getenv(env_var)
        if val:
            merged[config_key] = val

    for key in ("grace_days_per_month", "escalation_factor", "escalation_cap", "reward_amount", "reward_weeks"):
        if os.getenv(key.upper()) is not None:
            try:
                merged[key] = float(os.environ[key.upper()])
            except ValueError:
                merged[key] = None  # Un entorno inválido bloquea la ejecución.

    if os.getenv("PENALTY_AMOUNT"):
        try:
            merged["penalty_amount"] = float(os.environ["PENALTY_AMOUNT"])
        except ValueError:
            pass

    if os.getenv("MAX_PENALTY_AMOUNT"):
        try:
            merged["max_penalty_amount"] = float(os.environ["MAX_PENALTY_AMOUNT"])
        except ValueError:
            pass

    if os.getenv("LOOKBACK_DAYS"):
        try:
            merged["lookback_days"] = int(os.environ["LOOKBACK_DAYS"])
        except ValueError:
            pass

    if os.getenv("FLEXIBLE_WEEKLY") is not None:
        merged["flexible_weekly"] = os.getenv("FLEXIBLE_WEEKLY").strip().lower() in ["true", "1", "yes"]


    legacy_user_id = merged.get("user_id", "")
    if not merged.get("zenith_user_id"):
        merged["zenith_user_id"] = legacy_user_id
    if not merged.get("flowt_user_id"):
        merged["flowt_user_id"] = legacy_user_id

    return merged



def save_config(config_data: dict) -> None:
    """Guarda la configuración en config.json asegurando allow_nan=False."""
    if not validate_config(config_data):
        raise ValidationError("No se puede guardar una configuración que no pasa las validaciones de seguridad.")

    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(config_data, f, indent=2, ensure_ascii=False, allow_nan=False)
    print(f"✅ Configuración guardada en {CONFIG_FILE}")


def validate_config(config_data: dict) -> bool:
    """
    Valida estrictamente la configuración:
    - zenith_user_id y flowt_user_id no vacíos.
    - Compatibilidad temporal con user_id para configuraciones antiguas.
    - source_hucha_id y target_hucha_id no vacíos y distintos.
    - penalty_amount numérico, finito, > 0 y <= max_penalty_amount.
    - lookback_days entero positivo.
    - plan_effective_from fecha válida YYYY-MM-DD.
    """
    legacy_user_id = config_data.get("user_id")
    zenith_user_id = config_data.get("zenith_user_id") or legacy_user_id
    flowt_user_id = config_data.get("flowt_user_id") or legacy_user_id
    source_hucha = config_data.get("source_hucha_id")
    target_hucha = config_data.get("target_hucha_id")

    for user_id in (zenith_user_id, flowt_user_id):
        if not user_id or not isinstance(user_id, str) or not user_id.strip():
            return False

    if not source_hucha or not target_hucha or not isinstance(source_hucha, str) or not isinstance(target_hucha, str):
        return False

    if source_hucha == target_hucha:
        return False

    try:
        amount = float(config_data.get("penalty_amount", 0))
        if math.isnan(amount) or math.isinf(amount) or amount <= 0:
            return False
        max_amount = float(config_data.get("max_penalty_amount", 1000.0))
        if not math.isfinite(max_amount) or max_amount <= 0 or amount > max_amount:
            return False
    except (ValueError, TypeError):
        return False

    try:
        lookback = int(config_data.get("lookback_days", 30))
        if lookback <= 0 or lookback > 365:
            return False
    except (ValueError, TypeError):
        return False

    eff_from = config_data.get("plan_effective_from")
    if not eff_from or not isinstance(eff_from, str):
        return False
    try:
        datetime.strptime(eff_from, "%Y-%m-%d")
    except ValueError:
        return False

    from src.rules_v2 import DEFAULTS
    from src.flowt_service import validate_amount
    cfg = {**DEFAULTS, **config_data}
    try:
        rules_from = cfg["rules_v2_from"]
        if datetime.strptime(rules_from, "%Y-%m-%d").strftime("%Y-%m-%d") != rules_from:
            return False
        for key, minimum in (("grace_days_per_month", 0), ("reward_weeks", 1)):
            val = cfg[key]
            if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val) or val < minimum or val != int(val):
                return False
        for key in ("escalation_factor", "escalation_cap"):
            val = cfg[key]
            if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val) or val < 1:
                return False
        validate_amount(cfg["reward_amount"], max_amount)
        validate_amount(amount * cfg["escalation_cap"], max_amount)
    except (ValueError, TypeError, OverflowError, ValidationError):
        return False
    return True
