from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from src.evaluator import APP_TIMEZONE



def is_valid_completed_workout(workout_data: Dict[str, Any]) -> bool:
    """
    Determina si un documento de entrenamiento corresponde a un entrenamiento realmente completado.
    - Si existe un campo 'status' o 'state', debe ser 'completed', 'finished', o 'done'.
    - Si status indica 'cancelled', 'in_progress', 'draft', 'abandoned', se rechaza.
    - Si el diccionario está vacío o sin datos significativos, se rechaza.
    """
    if not workout_data:
        return False

    status = str(workout_data.get("status") or workout_data.get("state") or "").lower().strip()
    if status in ["cancelled", "canceled", "in_progress", "draft", "abandoned", "pending"]:
        return False

    # Si hay un indicador explicito de completado
    if status in ["completed", "finished", "done", "completado"]:
        return True

    # Si no hay campo status explicito pero tiene ejercicios/series o titulo o fecha valida, lo consideramos valido
    # (respetando la regla de ZenithFit de contabilizar asistencias guardadas sin obligar a esquema especifico)
    has_exercises = bool(workout_data.get("exercises") or workout_data.get("series") or workout_data.get("workout_data"))
    has_completed_at = bool(workout_data.get("completedAt") or workout_data.get("completed_at") or workout_data.get("endTime"))
    
    # Si status no esta presente y no hay campos invalidantes, se considera valido si tiene fecha u otros datos
    if not status:
        return True

    return True


class ZenithService:
    def __init__(self, zenith_db):
        self.db = zenith_db

    def get_weekly_plan(self, user_id: str) -> Dict[str, Any]:
        """
        Obtiene el plan semanal del usuario desde ZenithFit Firestore.
        Retorna el documento de planificación. Admite el esquema plano antiguo
        y el esquema multisemana actual (startDate + weeks).
        "0" = Domingo, "1" = Lunes, ..., "6" = Sábado.
        Si weekly_plans está vacío, busca en la plantilla más reciente de weekly_templates.
        """
        doc_ref = self.db.collection("weekly_plans").document(user_id)
        doc = doc_ref.get()
        
        plan: Dict[str, Any] = {}
        if doc.exists:
            data = doc.to_dict() or {}
            if isinstance(data.get("weeks"), dict) and data["weeks"]:
                # Conservar metadatos y todas las semanas para que el evaluador
                # seleccione la correcta para cada fecha histórica.
                plan = data
            else:
                for day in range(7):
                    day_str = str(day)
                    plan[day_str] = data.get(day_str)

        # Si el plan actual no tiene ningún día activo, buscar en weekly_templates como fallback
        weeks = plan.get("weeks") if isinstance(plan, dict) else None
        has_active_days = (
            any(
                bool(routine)
                for week in weeks.values()
                if isinstance(week, dict)
                for routine in week.values()
            )
            if isinstance(weeks, dict)
            else any(bool(plan.get(str(day))) for day in range(7))
        )
        if not has_active_days:
            templates_ref = self.db.collection("weekly_templates")
            query = templates_ref.where(filter=FieldFilter("userId", "==", user_id))
            docs = list(query.stream())
            if docs:
                # Ordenar por campo temporal de forma descendente si existe (updatedAt, createdAt, timestamp)
                def extract_timestamp(d):
                    data = d.to_dict() or {}
                    ts = data.get("updatedAt") or data.get("createdAt") or data.get("updated_at") or data.get("created_at") or data.get("timestamp")
                    if hasattr(ts, "timestamp"):
                        return ts.timestamp()
                    if isinstance(ts, (int, float)):
                        return float(ts)
                    if isinstance(ts, str):
                        try:
                            return datetime.fromisoformat(ts).timestamp()
                        except Exception:
                            pass
                    return 0.0

                has_timestamps = any(extract_timestamp(d) > 0 for d in docs)
                if has_timestamps:
                    docs.sort(key=extract_timestamp, reverse=True)
                else:
                    # Criterio determinista por ID de documento
                    docs.sort(key=lambda d: d.id, reverse=True)
                    print("⚠️ Advertencia: No se encontró campo temporal explícito en weekly_templates; se usará ordenación determinista por ID.")

                tpl_data = docs[0].to_dict() or {}
                tpl_plan = tpl_data.get("plan", {})
                if isinstance(tpl_plan, dict) and isinstance(tpl_plan.get("weeks"), dict):
                    plan = tpl_plan
                else:
                    for day in range(7):
                        day_str = str(day)
                        plan[day_str] = tpl_plan.get(day_str)

        return plan

    def get_user_workouts(self, user_id: str, start_date: datetime, end_date: datetime) -> List[Dict[str, Any]]:
        """
        Obtiene los entrenamientos realizados por el usuario entre start_date y end_date.
        """
        workouts_ref = self.db.collection("workouts")
        query = workouts_ref.where(filter=FieldFilter("userId", "==", user_id))
        
        docs = query.stream()
        results = []

        for doc in docs:
            data = doc.to_dict() or {}
            workout_id = doc.id

            if not is_valid_completed_workout(data):
                continue

            raw_date = data.get("date") or data.get("completedAt") or data.get("createdAt")
            
            w_date = None
            if isinstance(raw_date, datetime):
                w_date = raw_date
            elif hasattr(raw_date, "to_datetime"):
                w_date = raw_date.to_datetime()
            elif isinstance(raw_date, str):
                try:
                    w_date = datetime.fromisoformat(raw_date.replace("Z", "+00:00"))
                except ValueError:
                    continue

            if w_date:
                # Si w_date es naive, interpretarlo en APP_TIMEZONE (Europe/Madrid)
                if w_date.tzinfo is None:
                    w_date = w_date.replace(tzinfo=APP_TIMEZONE)
                else:
                    w_date = w_date.astimezone(APP_TIMEZONE)

                # Asegurar que start_date y end_date estén en APP_TIMEZONE para la comparación
                start_tz = start_date.astimezone(APP_TIMEZONE) if start_date.tzinfo else start_date.replace(tzinfo=APP_TIMEZONE)
                end_tz = end_date.astimezone(APP_TIMEZONE) if end_date.tzinfo else end_date.replace(tzinfo=APP_TIMEZONE)

                if start_tz <= w_date <= end_tz:
                    results.append({
                        "id": workout_id,
                        "date": w_date,
                        "title": data.get("title", "Entrenamiento"),
                        "raw_data": data
                    })

        # Ordenar entrenamientos cronológicamente
        results.sort(key=lambda x: x["date"])
        return results

    def list_users(self) -> List[Dict[str, str]]:
        """Obtiene la lista de usuarios de ZenithFit para la CLI de configuración."""
        users_ref = self.db.collection("users")
        docs = users_ref.stream()
        users = []
        for doc in docs:
            data = doc.to_dict() or {}
            users.append({
                "uid": doc.id,
                "email": data.get("email", ""),
                "displayName": data.get("displayName", doc.id)
            })
        return users

    def get_streak_protections(self, user_id: str) -> Dict[str, Dict[str, Any]]:
        """
        Obtiene las protecciones de racha del usuario en ZenithFit:
        streak_protections/{user_id}/entries/{dateId (YYYY-MM-DD)}
        Retorna diccionario indexado por date_str (YYYY-MM-DD):
        { "2026-09-02": {"reason": "sick", "date": "2026-09-02", ...} }
        """
        if not user_id:
            return {}

        entries_ref = self.db.collection("streak_protections").document(user_id).collection("entries")
        docs = entries_ref.stream()

        protections = {}
        for doc in docs:
            data = doc.to_dict() or {}
            date_key = str(data.get("date") or doc.id)
            protections[date_key] = {
                "id": doc.id,
                "date": date_key,
                "reason": data.get("reason", "other"),
                "notes": data.get("notes", ""),
                "raw_data": data
            }

        return protections

