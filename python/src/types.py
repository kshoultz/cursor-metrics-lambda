"""
TypedDict definitions for Cursor Metrics Lambda.

Output types mirror CursorMetricsResponse from the TypeScript version.
Raw types mirror the Cursor Admin API response shapes.
"""

from __future__ import annotations

from typing import NotRequired, Optional, TypedDict


# ============================================================================
# Cursor Metrics Response — the shaped output
# ============================================================================


class CapacityMetrics(TypedDict):
    tokens_used: int
    token_limit: int
    tokens_remaining: int
    usage_pct: float
    daily_burn_rate: int
    projected_tokens_at_period_end: int
    days_until_exhaustion: Optional[float]


class CostByModel(TypedDict):
    model: str
    cost_usd: float


class DailyCost(TypedDict):
    date: str
    cost_usd: float


class CostMetrics(TypedDict):
    current_spend_usd: float
    projected_spend_usd: float
    daily_burn_rate_usd: float
    by_model: list[CostByModel]
    daily: list[DailyCost]


class ModelUsage(TypedDict):
    model: str
    tokens: int


class DailyTokens(TypedDict):
    date: str
    tokens: int


class PerUserUsage(TypedDict):
    user_id: str
    name: str
    tokens: int
    models_used: list[str]


class UsageBreakdown(TypedDict):
    input_tokens: int
    output_tokens: int
    total_requests: int
    by_model: list[ModelUsage]
    daily: list[DailyTokens]
    per_user: list[PerUserUsage]


class AiCodeMetrics(TypedDict):
    commits: int
    changes: int


class MemberInfo(TypedDict):
    id: str
    name: str
    email: str
    role: str


class AccountInfo(TypedDict):
    team_id: str
    team_name: str
    members: list[MemberInfo]


class BillingPeriod(TypedDict):
    start: str
    end: str
    days_total: int
    days_elapsed: float
    days_remaining: float
    resets_at: str


class MetaInfo(TypedDict):
    fetched_at: str
    api_version: str


class CursorMetricsResponse(TypedDict):
    capacity: dict  # {cursor_api: CapacityMetrics}
    cost: CostMetrics
    usage: dict  # {cursor_api: UsageBreakdown, ai_code: AiCodeMetrics | None}
    account: AccountInfo
    billing_period: BillingPeriod
    meta: MetaInfo


# ============================================================================
# Raw Cursor Admin API response types
# ============================================================================

# NOTE: These field names are based on common API patterns for Cursor.
# Verify against actual API responses and adjust as needed.


# GET /api/teams/{teamId}
class RawTeamInfo(TypedDict):
    id: str
    name: str
    created_at: NotRequired[str]


# GET /api/teams/{teamId}/members
class RawTeamMember(TypedDict):
    id: str
    name: str
    email: str
    role: str


class RawTeamMembersResponse(TypedDict):
    data: list[RawTeamMember]


# GET /api/teams/{teamId}/spend
class RawSpendEvent(TypedDict):
    timestamp: str
    user_id: str
    user_name: str
    model: str
    input_tokens: int
    output_tokens: int
    cost_usd: float


class RawSpendResponse(TypedDict):
    data: list[RawSpendEvent]


# GET /api/analytics/ai-code/commits (Enterprise only)
class RawAiCodeCommitsData(TypedDict):
    total_commits: int


class RawAiCodeCommitsResponse(TypedDict):
    data: RawAiCodeCommitsData


# GET /api/analytics/ai-code/changes (Enterprise only)
class RawAiCodeChangesData(TypedDict):
    total_changes: int


class RawAiCodeChangesResponse(TypedDict):
    data: RawAiCodeChangesData
