"""
Script de empaquetado seguro para zenith-flowt-worker.
Genera un archivo ZIP excluyendo obligatoriamente credenciales, configuración privada y cachés.
"""

import sys
import os
import zipfile
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUT_ZIP = BASE_DIR / "zenith-flowt-worker.zip"

EXCLUDED_PATHS = {
    "config.json",
    ".env",
    ".venv",
    ".test-venv",
    ".pytest_cache",
    ".coverage",
    "htmlcov",
    ".git",
    "zenith-flowt-worker.zip"
}

EXCLUDED_EXTENSIONS = {".pyc", ".pyo", ".log"}


def is_file_excluded(relative_path: Path) -> bool:
    """Comprueba si un archivo o directorio debe ser excluido del paquete seguro."""
    parts = relative_path.parts

    for part in parts:
        if part in EXCLUDED_PATHS:
            return True
        if part == "__pycache__":
            return True

    # Regla específica para credenciales: solo permitir README.md y .gitkeep dentro de credentials/
    if len(parts) >= 2 and parts[0] == "credentials":
        file_name = parts[-1]
        if file_name not in ("README.md", ".gitkeep"):
            return True

    if relative_path.suffix in EXCLUDED_EXTENSIONS:
        return True

    return False


def create_safe_package(zip_path: Path = OUTPUT_ZIP) -> Path:
    """Crea el archivo ZIP de forma segura."""
    print(f"Creando paquete seguro en {zip_path}...")
    
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zip_file:
        for root, dirs, files in os.walk(BASE_DIR):
            for file in files:
                full_path = Path(root) / file
                rel_path = full_path.relative_to(BASE_DIR)

                if not is_file_excluded(rel_path):
                    zip_file.write(full_path, arcname=rel_path)

    print(f"Paquete seguro creado con éxito sin secretos ni cachés ({zip_path.stat().st_size} bytes).")
    return zip_path


if __name__ == "__main__":
    create_safe_package()
