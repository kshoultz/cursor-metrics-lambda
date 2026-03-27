import { describe, it, expect } from "vitest";
import {
  sumTokens,
  sumTokensByType,
  sumCostUsd,
  projectMonthlyCost,
  getBillingPeriod,
  dailyTokenBreakdown,
  dailyCostBreakdown,
  groupUsageByModel,
  groupCostByModel,
  buildPerUser,
  buildAiCode,
  buildAccount,
  aggregate,
} from "../src/aggregator.js";
import type { RawSpendEvent } from "../src/types.js";

// ============================================================================
// Shared Mock Data
// ============================================================================

const MOCK_SPEND_EVENTS: RawSpendEvent[] = [
  {
    timestamp: "2026-03-01T10:00:00Z",
    user_id: "user-1",
    user_name: "Alice",
    model: "gpt-4",
    input_tokens: 1000,
    output_tokens: 500,
    cost_usd: 0.05,
  },
  {
    timestamp: "2026-03-01T14:00:00Z",
    user_id: "user-2",
    user_name: "Bob",
    model: "gpt-4",
    input_tokens: 2000,
    output_tokens: 800,
    cost_usd: 0.08,
  },
  {
    timestamp: "2026-03-02T09:00:00Z",
    user_id: "user-1",
    user_name: "Alice",
    model: "claude-sonnet-4-20250514",
    input_tokens: 3000,
    output_tokens: 1200,
    cost_usd: 0.12,
  },
];

// ============================================================================
// Token Summation
// ============================================================================

describe("sumTokens", () => {
  it("sums input + output tokens across events", () => {
    expect(sumTokens(MOCK_SPEND_EVENTS)).toBe(
      1000 + 500 + 2000 + 800 + 3000 + 1200
    );
  });

  it("returns 0 for empty events", () => {
    expect(sumTokens([])).toBe(0);
  });
});

describe("sumTokensByType", () => {
  it("breaks down tokens by input/output", () => {
    const result = sumTokensByType(MOCK_SPEND_EVENTS);
    expect(result.input).toBe(1000 + 2000 + 3000);
    expect(result.output).toBe(500 + 800 + 1200);
  });
});

// ============================================================================
// Cost Summation
// ============================================================================

describe("sumCostUsd", () => {
  it("sums cost across events", () => {
    expect(sumCostUsd(MOCK_SPEND_EVENTS)).toBe(0.25);
  });

  it("returns 0 for empty events", () => {
    expect(sumCostUsd([])).toBe(0);
  });
});

// ============================================================================
// Cost Projection
// ============================================================================

describe("projectMonthlyCost", () => {
  it("projects monthly cost via linear extrapolation", () => {
    // $10 spent over 10 days in a 30-day month = $30 projected
    expect(projectMonthlyCost(10, 10, 30)).toBe(30);
  });

  it("returns current cost if no days elapsed", () => {
    expect(projectMonthlyCost(5, 0, 30)).toBe(5);
  });

  it("handles fractional days", () => {
    // $15 over 15.5 days in 31-day month ~ $30
    const result = projectMonthlyCost(15, 15.5, 31);
    expect(result).toBeCloseTo(30, 0);
  });
});

// ============================================================================
// Billing Period
// ============================================================================

describe("getBillingPeriod", () => {
  it("returns period starting on the 1st of the month", () => {
    const now = new Date("2026-03-15T12:00:00Z");
    const period = getBillingPeriod(now);

    expect(period.start).toBe("2026-03-01T00:00:00.000Z");
    expect(period.end).toBe("2026-04-01T00:00:00.000Z");
    expect(period.days_total).toBe(31);
    expect(period.days_elapsed).toBeGreaterThan(14);
    expect(period.days_remaining).toBeLessThan(17);
    expect(period.resets_at).toBe("2026-04-01T00:00:00.000Z");
  });
});

// ============================================================================
// Daily Breakdowns
// ============================================================================

describe("dailyTokenBreakdown", () => {
  it("produces date/token pairs from events", () => {
    const result = dailyTokenBreakdown(MOCK_SPEND_EVENTS);
    expect(result).toEqual([
      { date: "2026-03-01", tokens: 1000 + 500 + 2000 + 800 },
      { date: "2026-03-02", tokens: 3000 + 1200 },
    ]);
  });

  it("returns empty array for no events", () => {
    expect(dailyTokenBreakdown([])).toEqual([]);
  });
});

describe("dailyCostBreakdown", () => {
  it("produces date/cost pairs from events", () => {
    const result = dailyCostBreakdown(MOCK_SPEND_EVENTS);
    expect(result).toEqual([
      { date: "2026-03-01", cost_usd: 0.13 },
      { date: "2026-03-02", cost_usd: 0.12 },
    ]);
  });
});

// ============================================================================
// Model Grouping
// ============================================================================

describe("groupUsageByModel", () => {
  it("groups and sums tokens by model, sorted descending", () => {
    const result = groupUsageByModel(MOCK_SPEND_EVENTS);
    expect(result[0].model).toBe("gpt-4");
    expect(result[0].tokens).toBe(1000 + 500 + 2000 + 800);
    expect(result[1].model).toBe("claude-sonnet-4-20250514");
    expect(result[1].tokens).toBe(3000 + 1200);
  });
});

describe("groupCostByModel", () => {
  it("groups and sums cost by model, sorted descending", () => {
    const result = groupCostByModel(MOCK_SPEND_EVENTS);
    expect(result[0].model).toBe("gpt-4");
    expect(result[0].cost_usd).toBe(0.13);
    expect(result[1].model).toBe("claude-sonnet-4-20250514");
    expect(result[1].cost_usd).toBe(0.12);
  });
});

// ============================================================================
// Per-User Breakdown
// ============================================================================

describe("buildPerUser", () => {
  it("groups by user with token totals and models used", () => {
    const result = buildPerUser(MOCK_SPEND_EVENTS);
    expect(result.length).toBe(2);

    // Alice has more tokens (1000+500+3000+1200 = 5700)
    expect(result[0].user_id).toBe("user-1");
    expect(result[0].name).toBe("Alice");
    expect(result[0].tokens).toBe(5700);
    expect(result[0].models_used).toContain("gpt-4");
    expect(result[0].models_used).toContain("claude-sonnet-4-20250514");

    // Bob (2000+800 = 2800)
    expect(result[1].user_id).toBe("user-2");
    expect(result[1].name).toBe("Bob");
    expect(result[1].tokens).toBe(2800);
  });

  it("returns empty array for no events", () => {
    expect(buildPerUser([])).toEqual([]);
  });
});

// ============================================================================
// AI Code Metrics
// ============================================================================

describe("buildAiCode", () => {
  it("returns metrics when data is available", () => {
    const result = buildAiCode(
      { data: { total_commits: 42 } },
      { data: { total_changes: 150 } }
    );
    expect(result).toEqual({ commits: 42, changes: 150 });
  });

  it("returns null when both inputs are null", () => {
    expect(buildAiCode(null, null)).toBeNull();
  });

  it("returns partial data when one input is null", () => {
    const result = buildAiCode({ data: { total_commits: 10 } }, null);
    expect(result).toEqual({ commits: 10, changes: 0 });
  });
});

// ============================================================================
// Account Info
// ============================================================================

describe("buildAccount", () => {
  it("shapes team info and members", () => {
    const result = buildAccount(
      { id: "team-1", name: "My Team" },
      [{ id: "u-1", name: "Alice", email: "alice@test.com", role: "admin" }]
    );
    expect(result.team_id).toBe("team-1");
    expect(result.team_name).toBe("My Team");
    expect(result.members.length).toBe(1);
    expect(result.members[0].name).toBe("Alice");
  });
});

// ============================================================================
// Full Aggregation
// ============================================================================

describe("aggregate", () => {
  it("produces a complete CursorMetricsResponse", () => {
    const now = new Date("2026-03-15T12:00:00Z");

    const result = aggregate({
      teamInfo: { id: "team-123", name: "Test Team" },
      members: [
        { id: "u-1", name: "Alice", email: "alice@test.com", role: "admin" },
      ],
      spendEvents: MOCK_SPEND_EVENTS,
      aiCodeCommits: null,
      aiCodeChanges: null,
      now,
    });

    // Capacity
    expect(result.capacity.cursor_api.tokens_used).toBe(8500);
    expect(result.capacity.cursor_api.token_limit).toBe(50_000_000);

    // Cost
    expect(result.cost.current_spend_usd).toBe(0.25);
    expect(result.cost.projected_spend_usd).toBeGreaterThan(0.25);
    expect(result.cost.daily.length).toBe(2);

    // Usage
    expect(result.usage.cursor_api.input_tokens).toBe(6000);
    expect(result.usage.cursor_api.output_tokens).toBe(2500);
    expect(result.usage.cursor_api.total_requests).toBe(3);
    expect(result.usage.cursor_api.per_user.length).toBe(2);

    // AI Code
    expect(result.usage.ai_code).toBeNull();

    // Account
    expect(result.account.team_name).toBe("Test Team");
    expect(result.account.members.length).toBe(1);

    // Billing
    expect(result.billing_period.days_total).toBe(31);

    // Meta
    expect(result.meta.fetched_at).toBe(now.toISOString());
  });

  it("includes ai_code when Enterprise data is available", () => {
    const now = new Date("2026-03-15T12:00:00Z");

    const result = aggregate({
      teamInfo: { id: "team-123", name: "Test Team" },
      members: [],
      spendEvents: [],
      aiCodeCommits: { data: { total_commits: 42 } },
      aiCodeChanges: { data: { total_changes: 150 } },
      now,
    });

    expect(result.usage.ai_code).toEqual({ commits: 42, changes: 150 });
  });

  it("handles empty spend events", () => {
    const now = new Date("2026-03-15T12:00:00Z");

    const result = aggregate({
      teamInfo: { id: "team-123", name: "Test Team" },
      members: [],
      spendEvents: [],
      aiCodeCommits: null,
      aiCodeChanges: null,
      now,
    });

    expect(result.capacity.cursor_api.tokens_used).toBe(0);
    expect(result.cost.current_spend_usd).toBe(0);
    expect(result.usage.cursor_api.total_requests).toBe(0);
    expect(result.usage.cursor_api.per_user).toEqual([]);
  });
});
