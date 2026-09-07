"""
Tipos y Enums explícitos para zenith-flowt-worker.
"""

from enum import Enum
from dataclasses import dataclass, field
from datetime import date
from typing import List, Optional


class OperationStatus(Enum):
    CREATED = "CREATED"
    ALREADY_PROCESSED = "ALREADY_PROCESSED"
    SIMULATED = "SIMULATED"
    BACKFILLED = "BACKFILLED"
    REVERTED = "REVERTED"


class WorkoutValidity(Enum):
    VALID = "VALID"
    INVALID = "INVALID"
    AMBIGUOUS = "AMBIGUOUS"


@dataclass(frozen=True)
class CompletedMatch:
    scheduled_date: date
    workout_id: str


@dataclass(frozen=True)
class ProtectedMatch:
    scheduled_date: date
    reason: str


@dataclass
class EvaluationResult:
    completed: List[CompletedMatch] = field(default_factory=list)
    penalized: List[date] = field(default_factory=list)
    protected: List[ProtectedMatch] = field(default_factory=list)
    refunded: List[ProtectedMatch] = field(default_factory=list)
    legacy_backfills: List[CompletedMatch] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)
    ambiguous_workouts: List[str] = field(default_factory=list)

