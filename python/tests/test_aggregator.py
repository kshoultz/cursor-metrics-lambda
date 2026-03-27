"""
Unit tests for the aggregator module — mirrors the TypeScript Vitest tests
with identical mock data and expected values.
"""

from datetime import datetime, timezone

import pytest

from src.aggregator import (
    aggregate,
    build_ai_code,
    build_account,
    build_per_user,
    daily_cost_breakdown,
    daily_token_breakdown,
    get_billing_period,
    group_cost_by_model,
    group_usage_by_model,
    project_monthly_cost,
    sum_cost_usd,
    sum_tokens,
    sum_tokens_by_type,
)


# ============================================================================
# Shared Mock Data
# ============================================================================

MOCK_SPEND_EVENTS = [
    {
        "timestamp": "2026-03-01T10:00:00Z",
        "user_id": "user-1",
        "user_name": "Alice",
        "model": "gpt-4",
        "input_tokens": 1000,
        "output_tokens": 500,
        "cost_usd": 0.05,
    },
    {
        "timestamp": "2026-03-01T14:00:00Z",
        "user_id": "user-2",
        "user_name": "Bob",
        "model": "gpt-4",
        "input_tokens": 2000,
        "output_tokens": 800,
        "cost_usd": 0.08,
    },
    {
        "timestamp": "2026-03-02T09:00:00Z",
        "user_id": "user-1",
        "user_name": "Alice",
        "model": "claude-sonnet-4-20250514",
        "input_tokens": 3000,
        "output_tokens": 1200,
        "cost_usd": 0.12,
    },
]


# ============================================================================
# Token Summation
# ============================================================================


class TestSumTokens:
    def test_sums_input_output_tokens_across_events(self):
        assert sum_tokens(MOCK_SPEND_EVENTS) == 1000 + 500 + 2000 + 800 + 3000 + 1200

    def test_returns_zero_for_empty_events(self):
        assert sum_tokens([]) == 0


class TestSumTokensByType:
    def test_breaks_down_tokens_by_input_output(self):
        result = sum_tokens_by_type(MOCK_SPEND_EVENTS)
        assert result["input"] == 1000 + 2000 + 3000
        assert result["output"] == 500 + 800 + 1200


# ============================================================================
# Cost Summation
# ============================================================================


class TestSumCostUsd:
    def test_sums_cost_across_events(self):
        assert sum_cost_usd(MOCK_SPEND_EVENTS) == 0.25

    def test_returns_zero_for_empty_events(self):
        assert sum_cost_usd([]) == 0


# ============================================================================
# Cost Projection
# ============================================================================


class TestProjectMonthlyCost:
    def test_projects_monthly_cost_via_linear_extrapolation(self):
        # $10 spent over 10 days in a 30-day month = $30 projected
        assert project_monthly_cost(10, 10, 30) == 30

    def test_returns_current_cost_if_no_days_elapsed(self):
        assert project_monthly_cost(5, 0, 30) == 5

    def test_handles_fractional_days(self):
        # $15 over 15.5 days in 31-day month ~ $30
        result = project_monthly_cost(15, 15.5, 31)
        assert abs(result - 30) < 1


# ============================================================================
# Billing Period
# ============================================================================


class TestGetBillingPeriod:
    def test_returns_period_starting_on_first_of_month(self):
        now = datetime(2026, 3, 15, 12, 0, 0, tzinfo=timezone.utc)
        period = get_billing_period(now)

        assert period["start"] == "2026-03-01T00:00:00.000Z"
        assert period["end"] == "2026-04-01T00:00:00.000Z"
        assert period["days_total"] == 31
        assert period["days_elapsed"] > 14
        assert period["days_remaining"] < 17
        assert period["resets_at"] == "2026-04-01T00:00:00.000Z"


# ============================================================================
# Daily Breakdowns
# ============================================================================


class TestDailyTokenBreakdown:
    def test_produces_date_token_pairs_from_events(self):
        result = daily_token_breakdown(MOCK_SPEND_EVENTS)
        assert result == [
            {"date": "2026-03-01", "tokens": 1000 + 500 + 2000 + 800},
            {"date": "2026-03-02", "tokens": 3000 + 1200},
        ]

    def test_returns_empty_for_no_events(self):
        assert daily_token_breakdown([]) == []


class TestDailyCostBreakdown:
    def test_produces_date_cost_pairs_from_events(self):
        result = daily_cost_breakdown(MOCK_SPEND_EVENTS)
        assert result == [
            {"date": "2026-03-01", "cost_usd": 0.13},
            {"date": "2026-03-02", "cost_usd": 0.12},
        ]


# ============================================================================
# Model Grouping
# ============================================================================


class TestGroupUsageByModel:
    def test_groups_and_sums_tokens_by_model_sorted_descending(self):
        result = group_usage_by_model(MOCK_SPEND_EVENTS)
        assert result[0]["model"] == "gpt-4"
        assert result[0]["tokens"] == 1000 + 500 + 2000 + 800
        assert result[1]["model"] == "claude-sonnet-4-20250514"
        assert result[1]["tokens"] == 3000 + 1200


class TestGroupCostByModel:
    def test_groups_and_sums_cost_by_model_sorted_descending(self):
        result = group_cost_by_model(MOCK_SPEND_EVENTS)
        assert result[0]["model"] == "gpt-4"
        assert result[0]["cost_usd"] == 0.13
        assert result[1]["model"] == "claude-sonnet-4-20250514"
        assert result[1]["cost_usd"] == 0.12


# ============================================================================
# Per-User Breakdown
# ============================================================================


class TestBuildPerUser:
    def test_groups_by_user_with_token_totals_and_models_used(self):
        result = build_per_user(MOCK_SPEND_EVENTS)
        assert len(result) == 2

        # Alice has more tokens (1000+500+3000+1200 = 5700)
        assert result[0]["user_id"] == "user-1"
        assert result[0]["name"] == "Alice"
        assert result[0]["tokens"] == 5700
        assert "gpt-4" in result[0]["models_used"]
        assert "claude-sonnet-4-20250514" in result[0]["models_used"]

        # Bob (2000+800 = 2800)
        assert result[1]["user_id"] == "user-2"
        assert result[1]["name"] == "Bob"
        assert result[1]["tokens"] == 2800

    def test_returns_empty_for_no_events(self):
        assert build_per_user([]) == []


# ============================================================================
# AI Code Metrics
# ============================================================================


class TestBuildAiCode:
    def test_returns_metrics_when_data_available(self):
        result = build_ai_code(
            {"data": {"total_commits": 42}},
            {"data": {"total_changes": 150}},
        )
        assert result == {"commits": 42, "changes": 150}

    def test_returns_none_when_both_inputs_none(self):
        assert build_ai_code(None, None) is None

    def test_returns_partial_data_when_one_input_none(self):
        result = build_ai_code({"data": {"total_commits": 10}}, None)
        assert result == {"commits": 10, "changes": 0}


# ============================================================================
# Account Info
# ============================================================================


class TestBuildAccount:
    def test_shapes_team_info_and_members(self):
        result = build_account(
            {"id": "team-1", "name": "My Team"},
            [{"id": "u-1", "name": "Alice", "email": "alice@test.com", "role": "admin"}],
        )
        assert result["team_id"] == "team-1"
        assert result["team_name"] == "My Team"
        assert len(result["members"]) == 1
        assert result["members"][0]["name"] == "Alice"


# ============================================================================
# Full Aggregation
# ============================================================================


class TestAggregate:
    def test_produces_a_complete_cursor_metrics_response(self):
        now = datetime(2026, 3, 15, 12, 0, 0, tzinfo=timezone.utc)

        result = aggregate({
            "team_info": {"id": "team-123", "name": "Test Team"},
            "members": [
                {"id": "u-1", "name": "Alice", "email": "alice@test.com", "role": "admin"},
            ],
            "spend_events": MOCK_SPEND_EVENTS,
            "ai_code_commits": None,
            "ai_code_changes": None,
            "now": now,
        })

        # Capacity
        assert result["capacity"]["cursor_api"]["tokens_used"] == 8500
        assert result["capacity"]["cursor_api"]["token_limit"] == 50_000_000

        # Cost
        assert result["cost"]["current_spend_usd"] == 0.25
        assert result["cost"]["projected_spend_usd"] > 0.25
        assert len(result["cost"]["daily"]) == 2

        # Usage
        assert result["usage"]["cursor_api"]["input_tokens"] == 6000
        assert result["usage"]["cursor_api"]["output_tokens"] == 2500
        assert result["usage"]["cursor_api"]["total_requests"] == 3
        assert len(result["usage"]["cursor_api"]["per_user"]) == 2

        # AI Code
        assert result["usage"]["ai_code"] is None

        # Account
        assert result["account"]["team_name"] == "Test Team"
        assert len(result["account"]["members"]) == 1

        # Billing
        assert result["billing_period"]["days_total"] == 31

        # Meta
        assert result["meta"]["fetched_at"] == "2026-03-15T12:00:00.000Z"

    def test_includes_ai_code_when_enterprise_data_available(self):
        now = datetime(2026, 3, 15, 12, 0, 0, tzinfo=timezone.utc)

        result = aggregate({
            "team_info": {"id": "team-123", "name": "Test Team"},
            "members": [],
            "spend_events": [],
            "ai_code_commits": {"data": {"total_commits": 42}},
            "ai_code_changes": {"data": {"total_changes": 150}},
            "now": now,
        })

        assert result["usage"]["ai_code"] == {"commits": 42, "changes": 150}

    def test_handles_empty_spend_events(self):
        now = datetime(2026, 3, 15, 12, 0, 0, tzinfo=timezone.utc)

        result = aggregate({
            "team_info": {"id": "team-123", "name": "Test Team"},
            "members": [],
            "spend_events": [],
            "ai_code_commits": None,
            "ai_code_changes": None,
            "now": now,
        })

        assert result["capacity"]["cursor_api"]["tokens_used"] == 0
        assert result["cost"]["current_spend_usd"] == 0
        assert result["usage"]["cursor_api"]["total_requests"] == 0
        assert result["usage"]["cursor_api"]["per_user"] == []
