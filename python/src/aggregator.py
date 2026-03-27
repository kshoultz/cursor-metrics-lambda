"""
Aggregator — shapes raw Cursor Admin API responses into CursorMetricsResponse.

Ports proven math from claude-metrics-lambda's aggregator:
- Token summation across spend events
- Cost aggregation (USD)
- Monthly cost projection (linear extrapolation)

Adds: burn rate, exhaustion projection, by-model grouping, per-user breakdown.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Optional


DEFAULT_TOKEN_LIMIT = 50_000_000  # 50M tokens


# ============================================================================
# Helpers — rounding must match JavaScript Math.round (round-half-up)
# ============================================================================

def round1(n: float) -> float:
    """Round to 1 decimal place (JS Math.round semantics)."""
    return math.floor(n * 10 + 0.5) / 10


def round2(n: float) -> float:
    """Round to 2 decimal places (JS Math.round semantics)."""
    return math.floor(n * 100 + 0.5) / 100


def _format_iso_utc(dt: datetime) -> str:
    """Format datetime to JS-compatible ISO string: YYYY-MM-DDTHH:MM:SS.mmmZ."""
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


# ============================================================================
# Billing Period
# ============================================================================

def get_billing_period(now: Optional[datetime] = None) -> dict[str, Any]:
    if now is None:
        now = datetime.now(timezone.utc)

    start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)

    if now.month == 12:
        end_of_month = datetime(now.year + 1, 1, 1, tzinfo=timezone.utc)
    else:
        end_of_month = datetime(now.year, now.month + 1, 1, tzinfo=timezone.utc)

    days_total = round((end_of_month - start).total_seconds() / 86400)
    days_elapsed = max((now - start).total_seconds() / 86400, 0.0)
    days_remaining = max(days_total - days_elapsed, 0.0)

    return {
        "start": _format_iso_utc(start),
        "end": _format_iso_utc(end_of_month),
        "days_total": days_total,
        "days_elapsed": round2(days_elapsed),
        "days_remaining": round2(days_remaining),
        "resets_at": _format_iso_utc(end_of_month),
    }


# ============================================================================
# Token Summation from Spend Events
# ============================================================================

def sum_tokens(events: list[dict]) -> int:
    """Sum all tokens (input + output) across spend events."""
    total = 0
    for event in events:
        total += (event.get("input_tokens") or 0) + (event.get("output_tokens") or 0)
    return total


def sum_tokens_by_type(events: list[dict]) -> dict[str, int]:
    """Sum tokens broken down by input/output."""
    inp = 0
    output = 0
    for event in events:
        inp += event.get("input_tokens") or 0
        output += event.get("output_tokens") or 0
    return {"input": inp, "output": output}


# ============================================================================
# Cost Summation
# ============================================================================

def sum_cost_usd(events: list[dict]) -> float:
    """Sum cost across spend events. Amounts are in USD."""
    total = 0.0
    for event in events:
        total += event.get("cost_usd") or 0.0
    return round2(total)


# ============================================================================
# Cost Projection (ported from claude-metrics-lambda)
# ============================================================================

def project_monthly_cost(
    current_cost_usd: float,
    days_elapsed: float,
    days_total: int,
) -> float:
    """Project monthly cost based on linear extrapolation of spend-to-date."""
    if days_elapsed <= 0:
        return current_cost_usd
    daily_rate = current_cost_usd / days_elapsed
    return round2(daily_rate * days_total)


# ============================================================================
# By-Model Grouping
# ============================================================================

def group_usage_by_model(events: list[dict]) -> list[dict]:
    """Group spend events by model, summing tokens per model."""
    model_map: dict[str, int] = defaultdict(int)
    for event in events:
        model = event.get("model") or "unknown"
        tokens = (event.get("input_tokens") or 0) + (event.get("output_tokens") or 0)
        model_map[model] += tokens
    return sorted(
        [{"model": m, "tokens": t} for m, t in model_map.items()],
        key=lambda x: x["tokens"],
        reverse=True,
    )


def group_cost_by_model(events: list[dict]) -> list[dict]:
    """Group spend events by model, summing cost per model."""
    cost_map: dict[str, float] = defaultdict(float)
    for event in events:
        model = event.get("model") or "unknown"
        cost_map[model] += event.get("cost_usd") or 0.0
    return sorted(
        [{"model": m, "cost_usd": round2(c)} for m, c in cost_map.items()],
        key=lambda x: x["cost_usd"],
        reverse=True,
    )


# ============================================================================
# Daily Breakdown
# ============================================================================

def daily_token_breakdown(events: list[dict]) -> list[dict]:
    """Build daily token totals from spend events."""
    day_map: dict[str, int] = defaultdict(int)
    for event in events:
        date = (event.get("timestamp") or "")[:10]
        if date:
            tokens = (event.get("input_tokens") or 0) + (event.get("output_tokens") or 0)
            day_map[date] += tokens
    return sorted(
        [{"date": d, "tokens": t} for d, t in day_map.items()],
        key=lambda x: x["date"],
    )


def daily_cost_breakdown(events: list[dict]) -> list[dict]:
    """Build daily cost totals from spend events."""
    day_map: dict[str, float] = defaultdict(float)
    for event in events:
        date = (event.get("timestamp") or "")[:10]
        if date:
            day_map[date] += event.get("cost_usd") or 0.0
    return sorted(
        [{"date": d, "cost_usd": round2(c)} for d, c in day_map.items()],
        key=lambda x: x["date"],
    )


# ============================================================================
# Per-User Breakdown
# ============================================================================

def build_per_user(events: list[dict]) -> list[dict]:
    """Group spend events by user, building per-user usage."""
    user_map: dict[str, dict] = {}
    for event in events:
        user_id = event.get("user_id") or "unknown"
        user_name = event.get("user_name") or "Unknown"
        if user_id not in user_map:
            user_map[user_id] = {"name": user_name, "tokens": 0, "models_used": set()}
        tokens = (event.get("input_tokens") or 0) + (event.get("output_tokens") or 0)
        user_map[user_id]["tokens"] += tokens
        model = event.get("model")
        if model:
            user_map[user_id]["models_used"].add(model)
    return sorted(
        [
            {
                "user_id": uid,
                "name": data["name"],
                "tokens": data["tokens"],
                "models_used": sorted(list(data["models_used"])),
            }
            for uid, data in user_map.items()
        ],
        key=lambda x: x["tokens"],
        reverse=True,
    )


# ============================================================================
# Capacity Metrics
# ============================================================================

def _build_capacity(
    tokens_used: int,
    token_limit: int,
    days_elapsed: float,
    days_remaining: float,
) -> dict:
    tokens_remaining = max(token_limit - tokens_used, 0)
    usage_pct = round1((tokens_used / token_limit) * 100) if token_limit > 0 else 0.0
    daily_burn_rate = round(tokens_used / days_elapsed) if days_elapsed > 0 else 0
    projected_at_end = tokens_used + daily_burn_rate * days_remaining

    days_until_exhaustion: Optional[float] = None
    if daily_burn_rate > 0 and projected_at_end > token_limit:
        days_until_exhaustion = round1(tokens_remaining / daily_burn_rate)

    return {
        "tokens_used": tokens_used,
        "token_limit": token_limit,
        "tokens_remaining": tokens_remaining,
        "usage_pct": usage_pct,
        "daily_burn_rate": daily_burn_rate,
        "projected_tokens_at_period_end": round(projected_at_end),
        "days_until_exhaustion": days_until_exhaustion,
    }


# ============================================================================
# AI Code Metrics
# ============================================================================

def build_ai_code(
    commits: Optional[dict],
    changes: Optional[dict],
) -> Optional[dict]:
    """Build AI code metrics (or None if not available)."""
    if commits is None and changes is None:
        return None
    return {
        "commits": (commits.get("data") or {}).get("total_commits", 0) if commits else 0,
        "changes": (changes.get("data") or {}).get("total_changes", 0) if changes else 0,
    }


# ============================================================================
# Account Info
# ============================================================================

def build_account(team_info: dict, members: list[dict]) -> dict:
    """Shape account info from team and member data."""
    return {
        "team_id": team_info.get("id") or "",
        "team_name": team_info.get("name") or "Unknown",
        "members": [
            {
                "id": m["id"],
                "name": m["name"],
                "email": m["email"],
                "role": m["role"],
            }
            for m in members
        ],
    }


# ============================================================================
# Main Aggregator
# ============================================================================

def aggregate(input_data: dict) -> dict:
    now: datetime = input_data.get("now") or datetime.now(timezone.utc)
    billing_period = get_billing_period(now)
    token_limit = input_data.get("token_limit") or DEFAULT_TOKEN_LIMIT
    events = input_data.get("spend_events") or []

    # -- Usage --
    tokens_by_type = sum_tokens_by_type(events)
    total_tokens = sum_tokens(events)
    total_requests = len(events)

    # -- Cost --
    current_spend_usd = sum_cost_usd(events)
    projected_spend_usd = project_monthly_cost(
        current_spend_usd,
        billing_period["days_elapsed"],
        billing_period["days_total"],
    )
    daily_burn_rate_usd = (
        round2(current_spend_usd / billing_period["days_elapsed"])
        if billing_period["days_elapsed"] > 0
        else 0.0
    )

    # -- Capacity --
    api_capacity = _build_capacity(
        total_tokens,
        token_limit,
        billing_period["days_elapsed"],
        billing_period["days_remaining"],
    )

    # -- Usage breakdown --
    api_usage = {
        "input_tokens": tokens_by_type["input"],
        "output_tokens": tokens_by_type["output"],
        "total_requests": total_requests,
        "by_model": group_usage_by_model(events),
        "daily": daily_token_breakdown(events),
        "per_user": build_per_user(events),
    }

    # -- Cost metrics --
    cost = {
        "current_spend_usd": current_spend_usd,
        "projected_spend_usd": projected_spend_usd,
        "daily_burn_rate_usd": daily_burn_rate_usd,
        "by_model": group_cost_by_model(events),
        "daily": daily_cost_breakdown(events),
    }

    # -- AI Code (Enterprise only) --
    ai_code = build_ai_code(
        input_data.get("ai_code_commits"),
        input_data.get("ai_code_changes"),
    )

    # -- Account --
    account = build_account(
        input_data["team_info"],
        input_data.get("members") or [],
    )

    return {
        "capacity": {
            "cursor_api": api_capacity,
        },
        "cost": cost,
        "usage": {
            "cursor_api": api_usage,
            "ai_code": ai_code,
        },
        "account": account,
        "billing_period": billing_period,
        "meta": {
            "fetched_at": _format_iso_utc(now),
            "api_version": "2024-01-01",
        },
    }
