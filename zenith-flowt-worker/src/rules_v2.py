"""Reglas puras: calendario Madrid y decisiones sobre auditorías confirmadas."""
from datetime import date, timedelta
from decimal import Decimal
import math

from src.evaluator import is_day_scheduled, is_deload_week, weekly_quota
from src.exceptions import ValidationError
from src.flowt_service import validate_amount


DEFAULTS = {
    "rules_v2_from": "2026-10-26", "grace_days_per_month": 2,
    "escalation_factor": 1.2, "escalation_cap": 2,
    "reward_amount": 20, "reward_weeks": 4,
}


def monday(day):
    return day - timedelta(days=day.weekday())


def calendar_days(config, plan, today):
    start = date.fromisoformat(config.get("rules_v2_from", DEFAULTS["rules_v2_from"]))
    effective = date.fromisoformat(config.get("plan_effective_from", "2026-07-27"))
    day = max(start, effective)
    days = []
    while day <= monday(today) + timedelta(days=6):
        if is_day_scheduled(day, plan):
            days.append(day.isoformat())
        day += timedelta(days=1)
    return days


def calculate(config, plan, today, audits, rewards=None, pending=(), issue_rewards=True):
    """No presume limpia una semana con auditorías pendientes; no reescribe días."""
    cfg = {**DEFAULTS, **config}
    start = date.fromisoformat(cfg["rules_v2_from"])
    first_week = monday(start)
    if first_week < start:
        first_week += timedelta(days=7)
    scheduled = set(calendar_days(cfg, plan, today))
    # Las auditorías conservan evidencia de días programados de planes anteriores.
    scheduled.update(d for d in audits if start.isoformat() <= d <= today.isoformat())
    scheduled.update(d for d in pending if d >= start.isoformat())
    state = {d: dict(a) for d, a in audits.items()}
    rewards = rewards or {}
    for day, audit in state.items():
        for field in ("penalty_amount", "reverted_penalty_amount"):
            value = float(audit.get(field) or 0)
            if not math.isfinite(value) or value < 0:
                raise ValidationError("Importe de auditoría inválido; no se puede determinar la multa neta.")
        if day >= start.isoformat() and audit.get("status") == "MULTADO" and not audit.get("penalty_amount"):
            raise ValidationError("Una multa no tiene importe confirmado; no se puede cerrar su semana.")
    consumed = {w for r in rewards.values() for w in r.get("qualifying_weeks", [r["week_start"]])}
    grace_used = {}
    for d, a in state.items():
        if d >= start.isoformat() and a.get("status") == "GRACIA":
            grace_used[d[:7]] = grace_used.get(d[:7], 0) + 1
    penalties, grants, new_rewards = {}, [], {}
    failed, clean, clean_block = 0, 0, []
    multiplier = 1.0
    week = monday(start)
    while week <= monday(today):
        multiplier = 1.0
        if week >= first_week:
            # Saturar en cada paso evita desbordamientos en rachas muy largas.
            for _ in range(failed):
                multiplier = min(float(cfg["escalation_cap"]), multiplier * float(cfg["escalation_factor"]))
        ids = sorted(d for d in scheduled if week.isoformat() <= d <= (week + timedelta(days=6)).isoformat())
        if is_deload_week(week, plan) and sum(state.get(d, {}).get("status") == "COMPLETADO" for d in ids) >= weekly_quota(week, plan):
            # La cuota cumplida cubre el resto, incluso si faltan auditorías exentas.
            for d in ids:
                state.setdefault(d, {"status": "PROTEGIDO", "penalty_amount": 0.0})
        for d in ids:
            if d not in pending or d in state:
                continue
            month = d[:7]
            if grace_used.get(month, 0) < cfg["grace_days_per_month"]:
                grace_used[month] = grace_used.get(month, 0) + 1
                state[d] = {"status": "GRACIA", "penalty_amount": 0.0}
                grants.append(d)
            else:
                amount = validate_amount(Decimal(str(cfg["penalty_amount"])) * Decimal(str(multiplier)),
                                         cfg.get("max_penalty_amount", 1000))
                state[d] = {"status": "MULTADO", "penalty_amount": amount}
                penalties[d] = amount
        if week >= first_week and week + timedelta(days=6) < today and ids:
            if any(d not in state or state[d].get("status") not in
                   ("COMPLETADO", "PROTEGIDO", "GRACIA", "MULTADO") for d in ids):
                # Semana sin resolver (p. ej. un día que el plan actual programa y nunca se
                # auditó): ni cuenta como limpia ni escala la multa, pero no bloquea cobros.
                clean, failed, clean_block = 0, 0, []
            else:
                net = sum(max(0, float(state[d].get("penalty_amount") or 0)
                              - float(state[d].get("reverted_penalty_amount") or 0)) for d in ids)
                if net > 0:
                    failed += 1
                    clean, clean_block = 0, []
                else:
                    failed = 0
                    if week.isoformat() in consumed:
                        clean, clean_block = 0, []
                    else:
                        clean = min(cfg["reward_weeks"], clean + 1)
                        clean_block.append(week.isoformat())
                        if clean == cfg["reward_weeks"] and issue_rewards:
                            key = f"reward-{week.isoformat()}"
                            if key not in rewards:
                                new_rewards[key] = {
                                    "week_start": week.isoformat(), "qualifying_weeks": list(clean_block),
                                    "amount": validate_amount(cfg["reward_amount"], cfg.get("max_penalty_amount", 1000)),
                                }
                            clean, clean_block = 0, []
        week += timedelta(days=7)
    base = float(cfg["penalty_amount"])
    summary = {
        "cleanWeeksStreak": clean, "rewardWeeks": cfg["reward_weeks"],
        "rewardAmount": float(cfg["reward_amount"]),
        "graceDaysLeftThisMonth": max(0, cfg["grace_days_per_month"] - grace_used.get(today.isoformat()[:7], 0)),
        "currentMultiplier": multiplier,
        "nextPenaltyAmount": validate_amount(Decimal(str(base)) * Decimal(str(multiplier)), cfg.get("max_penalty_amount", 1000)),
        "rewardsTotal": sum(float(r["amount"]) for r in rewards.values()),
        "protectedAmountYear": round(base * sum(1 for d, a in audits.items()
            if d[:4] == str(today.year) and d <= today.isoformat()
            and a.get("status") in ("COMPLETADO", "PROTEGIDO", "GRACIA")), 2),
    }
    if today < start:
        summary.update(cleanWeeksStreak=0, currentMultiplier=1.0, nextPenaltyAmount=base)
    return penalties, grants, new_rewards, summary
