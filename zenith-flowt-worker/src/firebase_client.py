import os
os.environ["PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION"] = "python"

import json
from pathlib import Path
import firebase_admin
from firebase_admin import credentials, firestore

def _get_credential(key_path_str: str, env_var_name: str, alt_local_path: str = None):
    """Obtiene la credencial de Firebase ya sea desde variable de entorno JSON o archivo local."""
    env_json = os.getenv(env_var_name)
    if env_json and env_json.strip():
        try:
            cert_dict = json.loads(env_json)
            return credentials.Certificate(cert_dict)
        except Exception as e:
            raise ValueError(f"❌ La variable de entorno {env_var_name} no contiene un JSON válido: {e}")

    path = Path(key_path_str) if key_path_str else None
    if path and path.exists():
        return credentials.Certificate(str(path))

    if alt_local_path:
        alt_path = Path(alt_local_path)
        if alt_path.exists():
            return credentials.Certificate(str(alt_path))

    return None


def get_firebase_clients(flowt_key_path: str, zenith_key_path: str):
    """
    Inicializa y devuelve los clientes de Firestore para Flowt y ZenithFit.
    Retorna tuple: (flowt_db, zenith_db)
    """
    flowt_app = None
    zenith_app = None

    # 1. Flowt App
    cred_flowt = _get_credential(
        flowt_key_path,
        "FLOWT_SERVICE_ACCOUNT_JSON",
        alt_local_path=r"C:\Users\isalvan2\Documents\00_AETHER_HUB\flowt\tracker-backend\serviceAccountKey.json"
    )
    if cred_flowt:
        try:
            flowt_app = firebase_admin.get_app("flowt")
        except ValueError:
            flowt_app = firebase_admin.initialize_app(cred_flowt, name="flowt")
    else:
        raise FileNotFoundError(
            f"❌ No se encontró la clave de servicio de Flowt ni en el archivo ({flowt_key_path}) ni en FLOWT_SERVICE_ACCOUNT_JSON.\n"
            f"Por favor coloca flowt_serviceAccountKey.json en la carpeta credentials/ o define la variable de entorno."
        )

    # 2. ZenithFit App
    cred_zenith = _get_credential(
        zenith_key_path,
        "ZENITH_SERVICE_ACCOUNT_JSON"
    )
    if cred_zenith:
        try:
            zenith_app = firebase_admin.get_app("zenithfit")
        except ValueError:
            zenith_app = firebase_admin.initialize_app(cred_zenith, name="zenithfit")
    else:
        # Intento fallback si comparte credencial
        try:
            try:
                zenith_app = firebase_admin.get_app("zenithfit")
            except ValueError:
                zenith_app = firebase_admin.initialize_app(
                    cred_flowt,
                    options={"projectId": "zenithfit-gym"},
                    name="zenithfit"
                )
        except Exception:
            raise FileNotFoundError(
                f"❌ No se encontró la clave de servicio de ZenithFit ni en ({zenith_key_path}) ni en ZENITH_SERVICE_ACCOUNT_JSON.\n"
                f"Por favor coloca zenithfit_serviceAccountKey.json en la carpeta credentials/ o define la variable de entorno."
            )


    flowt_db = firestore.client(app=flowt_app)
    zenith_db = firestore.client(app=zenith_app)

    return flowt_db, zenith_db
