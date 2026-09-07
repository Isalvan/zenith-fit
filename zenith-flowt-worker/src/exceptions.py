"""
Excepciones de dominio explícitas para zenith-flowt-worker.
"""

class WorkerError(Exception):
    """Excepción base para todos los errores del worker."""
    pass


class ValidationError(WorkerError):
    """Lanzada cuando un parámetro o configuración no cumple con la validación de seguridad."""
    pass


class AuditConflictError(WorkerError):
    """Lanzada cuando existe un registro de auditoría en un estado contradictorio o incompatible."""
    pass


class WorkoutAlreadyClaimedError(WorkerError):
    """Lanzada cuando un entrenamiento ya ha sido reservado/reclamado por otro día o auditoría."""
    pass


class OwnershipError(WorkerError):
    """Lanzada cuando una hucha no pertenece exactamente al usuario evaluado o carece de propietario."""
    pass


class InsufficientBalanceError(WorkerError):
    """Lanzada cuando la hucha de origen no cuenta con saldo suficiente para cubrir la multa."""
    pass


class LegacyReconciliationError(WorkerError):
    """Lanzada cuando una auditoría antigua no puede reconciliarse de forma determinista."""
    pass
