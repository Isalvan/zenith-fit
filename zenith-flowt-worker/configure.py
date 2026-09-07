import sys
import os
import math
os.environ["PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION"] = "python"
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")
from pathlib import Path

# Añadir el directorio raíz al path de Python
sys.path.insert(0, str(Path(__file__).resolve().parent))

from src.config import load_config, save_config, validate_config
from src.exceptions import ValidationError
from src.firebase_client import get_firebase_clients
from src.flowt_service import FlowtService
from src.zenith_service import ZenithService


def run_configure_cli():
    print("=" * 60)
    print(" 🛠️  ZENITH-FLOWT WORKER - CONFIGURADOR INTERACTIVO  🛠️")
    print("=" * 60)

    config = load_config()

    try:
        flowt_db, zenith_db = get_firebase_clients(
            config.get("flowt_key_path"),
            config.get("zenith_key_path")
        )
        flowt_service = FlowtService(flowt_db)
        zenith_service = ZenithService(zenith_db)
    except Exception as e:
        print(f"\n⚠️  Error al conectar con Firebase: {e}")
        print("Asegúrate de que los archivos serviceAccountKey.json estén en la carpeta credentials/\n")
        return

    legacy_uid = config.get("user_id", "")
    current_zenith_uid = config.get("zenith_user_id") or legacy_uid
    current_flowt_uid = config.get("flowt_user_id") or legacy_uid

    print(f"\n1. UID DE ZENITH (Actual: '{current_zenith_uid}')")
    zenith_uid_input = input(f"   Introduce el UID de Firebase Authentication de Zenith [{current_zenith_uid}]: ").strip()
    zenith_uid = zenith_uid_input or current_zenith_uid
    config["zenith_user_id"] = zenith_uid

    print(f"\n2. UID DE FLOWT (Actual: '{current_flowt_uid}')")
    flowt_uid_input = input(f"   Introduce el UID de Firebase Authentication de Flowt [{current_flowt_uid}]: ").strip()
    flowt_uid = flowt_uid_input or current_flowt_uid
    config["flowt_user_id"] = flowt_uid

    # Evitar que el campo antiguo vuelva a confundirse con uno de los dos UID.
    config.pop("user_id", None)

    print(f"\n🔍 Buscando huchas en Flowt para el usuario '{flowt_uid}'...")
    try:
        huchas = flowt_service.get_user_huchas(flowt_uid)
    except Exception as e:
        print(f"❌ Error al consultar huchas: {e}")
        return

    if not huchas:
        print("⚠️  No se encontraron huchas en Flowt para este usuario.")
        print("Creando o seleccionando IDs manualmente...")
        source_id = input("   ID Hucha Origen: ").strip()
        target_id = input("   ID Hucha Destino: ").strip()
        if source_id == target_id:
            print("❌ La hucha de origen y destino no pueden ser iguales.")
            return
        config["source_hucha_id"] = source_id
        config["target_hucha_id"] = target_id
    else:
        print("\n=== HUCHAS DISPONIBLES EN FLOWT ===")
        for idx, h in enumerate(huchas, 1):
            print(f"  [{idx}] {h['nombre']} (ID: {h['id']})")
        
        # Selección de Hucha Origen
        print("\n3. HUCHA DE ORIGEN (De donde se descontará la multa)")
        while True:
            sel_src = input(f"   Selecciona número [1-{len(huchas)}]: ").strip()
            if sel_src.isdigit() and 1 <= int(sel_src) <= len(huchas):
                src_hucha = huchas[int(sel_src) - 1]
                config["source_hucha_id"] = src_hucha["id"]
                config["source_hucha_name"] = src_hucha["nombre"]
                break
            print("   ❌ Selección no válida. Inténtalo de nuevo.")

        # Selección de Hucha Destino
        print("\n4. HUCHA DE DESTINO (Donde ingresará el dinero descontado)")
        while True:
            sel_tgt = input(f"   Selecciona número [1-{len(huchas)}]: ").strip()
            if sel_tgt.isdigit() and 1 <= int(sel_tgt) <= len(huchas):
                tgt_hucha = huchas[int(sel_tgt) - 1]
                if tgt_hucha["id"] == config["source_hucha_id"]:
                    print("   ❌ La hucha de destino no puede ser igual a la de origen.")
                    continue
                config["target_hucha_id"] = tgt_hucha["id"]
                config["target_hucha_name"] = tgt_hucha["nombre"]
                break
            print("   ❌ Selección no válida. Inténtalo de nuevo.")

    # 5. Importe de la Multa
    curr_amount = config.get("penalty_amount", 10.0)
    max_amount = config.get("max_penalty_amount", 1000.0)
    print(f"\n5. IMPORTE DE LA MULTA (Actual: {curr_amount:.2f} €)")
    amount_input = input(f"   Introduce el importe en € [{curr_amount}]: ").strip()
    if amount_input:
        try:
            val = float(amount_input)
            if math.isnan(val) or math.isinf(val) or val <= 0:
                print("   ❌ El importe debe ser un número positivo finito.")
            elif val > max_amount:
                print(f"   ❌ El importe supera el máximo permitido ({max_amount:.2f} €).")
            else:
                config["penalty_amount"] = round(val, 2)
        except ValueError:
            print("   ❌ Valor no válido. Se conserva el valor anterior.")

    # 5. Guardar previa validación completa
    print("\n" + "=" * 60)
    if not validate_config(config):
        print("❌ La configuración resultante no es válida. No se han guardado los cambios.")
        return

    try:
        save_config(config)
        print("\n🎉 Configuración completada con éxito.")
        print(f"   • UID Zenith:     {config['zenith_user_id']}")
        print(f"   • UID Flowt:      {config['flowt_user_id']}")
        print(f"   • Hucha Origen:  {config.get('source_hucha_name', config['source_hucha_id'])}")
        print(f"   • Hucha Destino: {config.get('target_hucha_name', config['target_hucha_id'])}")
        print(f"   • Multa:         {config['penalty_amount']:.2f} €")
        print("=" * 60)
    except ValidationError as e:
        print(f"❌ Error al guardar configuración: {e}")


if __name__ == "__main__":
    run_configure_cli()
