/**
 * Aggregator — shapes raw Cursor Admin API responses into CursorMetricsResponse.
 *
 * Ports proven math from claude-metrics-lambda's aggregator:
 * - Token summation across spend events
 * - Cost aggregation (USD)
 * - Monthly cost projection (linear extrapolation)
 *
 * Adds: burn rate, exhaustion projection, by-model grouping, per-user breakdown.
 */

import type {
  AccountInfo,
  AiCodeMetrics,
  BillingPeriod,
  CapacityMetrics,
  CostMetrics,
  CursorMetricsResponse,
  RawAiCodeChangesResponse,
  RawAiCodeCommitsResponse,
  RawSpendEvent,
  RawTeamInfo,
  RawTeamMember,
  UsageBreakdown,
} from "./types.js";

const DEFAULT_TOKEN_LIMIT = 50_000_000; // 50M tokens

// ============================================================================
// Billing Period
// ============================================================================

export function getBillingPeriod(now = new Date()): BillingPeriod {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  );
  const endOfMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
  );
  const daysTotal = Math.round(
    (endOfMonth.getTime() - start.getTime()) / 86_400_000
  );
  const daysElapsed = Math.max(
    (now.getTime() - start.getTime()) / 86_400_000,
    0
  );
  const daysRemaining = Math.max(daysTotal - daysElapsed, 0);

  return {
    start: start.toISOString(),
    end: endOfMonth.toISOString(),
    days_total: daysTotal,
    days_elapsed: round2(daysElapsed),
    days_remaining: round2(daysRemaining),
    resets_at: endOfMonth.toISOString(),
  };
}

// ============================================================================
// Token Summation from Spend Events
// ============================================================================

/** Sum all tokens (input + output) across spend events. */
export function sumTokens(events: RawSpendEvent[]): number {
  let total = 0;
  for (const event of events) {
    total += (event.input_tokens ?? 0) + (event.output_tokens ?? 0);
  }
  return total;
}

/** Sum tokens broken down by input/output. */
export function sumTokensByType(events: RawSpendEvent[]): {
  input: number;
  output: number;
} {
  let input = 0;
  let output = 0;
  for (const event of events) {
    input += event.input_tokens ?? 0;
    output += event.output_tokens ?? 0;
  }
  return { input, output };
}

// ============================================================================
// Cost Summation
// ============================================================================

/** Sum cost across spend events. Amounts are in USD. */
export function sumCostUsd(events: RawSpendEvent[]): number {
  let total = 0;
  for (const event of events) {
    total += event.cost_usd ?? 0;
  }
  return round2(total);
}

// ============================================================================
// Cost Projection (ported from claude-metrics-lambda)
// ============================================================================

/** Project monthly cost based on linear extrapolation of spend-to-date. */
export function projectMonthlyCost(
  currentCostUsd: number,
  daysElapsed: number,
  daysTotal: number
): number {
  if (daysElapsed <= 0) return currentCostUsd;
  const dailyRate = currentCostUsd / daysElapsed;
  return round2(dailyRate * daysTotal);
}

// ============================================================================
// By-Model Grouping
// ============================================================================

/** Group spend events by model, summing tokens per model. */
export function groupUsageByModel(
  events: RawSpendEvent[]
): { model: string; tokens: number }[] {
  const map = new Map<string, number>();
  for (const event of events) {
    const model = event.model ?? "unknown";
    const tokens = (event.input_tokens ?? 0) + (event.output_tokens ?? 0);
    map.set(model, (map.get(model) ?? 0) + tokens);
  }
  return Array.from(map.entries())
    .map(([model, tokens]) => ({ model, tokens }))
    .sort((a, b) => b.tokens - a.tokens);
}

/** Group spend events by model, summing cost per model. */
export function groupCostByModel(
  events: RawSpendEvent[]
): { model: string; cost_usd: number }[] {
  const map = new Map<string, number>();
  for (const event of events) {
    const model = event.model ?? "unknown";
    map.set(model, (map.get(model) ?? 0) + (event.cost_usd ?? 0));
  }
  return Array.from(map.entries())
    .map(([model, cost]) => ({ model, cost_usd: round2(cost) }))
    .sort((a, b) => b.cost_usd - a.cost_usd);
}

// ============================================================================
// Daily Breakdown
// ============================================================================

/** Build daily token totals from spend events. */
export function dailyTokenBreakdown(
  events: RawSpendEvent[]
): { date: string; tokens: number }[] {
  const map = new Map<string, number>();
  for (const event of events) {
    const date = (event.timestamp ?? "").slice(0, 10);
    if (date) {
      const tokens = (event.input_tokens ?? 0) + (event.output_tokens ?? 0);
      map.set(date, (map.get(date) ?? 0) + tokens);
    }
  }
  return Array.from(map.entries())
    .map(([date, tokens]) => ({ date, tokens }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Build daily cost totals from spend events. */
export function dailyCostBreakdown(
  events: RawSpendEvent[]
): { date: string; cost_usd: number }[] {
  const map = new Map<string, number>();
  for (const event of events) {
    const date = (event.timestamp ?? "").slice(0, 10);
    if (date) {
      map.set(date, (map.get(date) ?? 0) + (event.cost_usd ?? 0));
    }
  }
  return Array.from(map.entries())
    .map(([date, cost]) => ({ date, cost_usd: round2(cost) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ============================================================================
// Per-User Breakdown
// ============================================================================

/** Group spend events by user, building per-user usage. */
export function buildPerUser(
  events: RawSpendEvent[]
): {
  user_id: string;
  name: string;
  tokens: number;
  models_used: string[];
}[] {
  const map = new Map<
    string,
    { name: string; tokens: number; modelsUsed: Set<string> }
  >();
  for (const event of events) {
    const userId = event.user_id ?? "unknown";
    const userName = event.user_name ?? "Unknown";
    const entry = map.get(userId) ?? {
      name: userName,
      tokens: 0,
      modelsUsed: new Set<string>(),
    };
    entry.tokens += (event.input_tokens ?? 0) + (event.output_tokens ?? 0);
    if (event.model) {
      entry.modelsUsed.add(event.model);
    }
    map.set(userId, entry);
  }
  return Array.from(map.entries())
    .map(([user_id, data]) => ({
      user_id,
      name: data.name,
      tokens: data.tokens,
      models_used: Array.from(data.modelsUsed),
    }))
    .sort((a, b) => b.tokens - a.tokens);
}

// ============================================================================
// Capacity Metrics
// ============================================================================

function buildCapacity(
  tokensUsed: number,
  tokenLimit: number,
  daysElapsed: number,
  daysRemaining: number
): CapacityMetrics {
  const tokensRemaining = Math.max(tokenLimit - tokensUsed, 0);
  const usagePct =
    tokenLimit > 0 ? round1((tokensUsed / tokenLimit) * 100) : 0;
  const dailyBurnRate =
    daysElapsed > 0 ? Math.round(tokensUsed / daysElapsed) : 0;
  const projectedAtEnd = tokensUsed + dailyBurnRate * daysRemaining;

  let daysUntilExhaustion: number | null = null;
  if (dailyBurnRate > 0 && projectedAtEnd > tokenLimit) {
    daysUntilExhaustion = round1(tokensRemaining / dailyBurnRate);
  }

  return {
    tokens_used: tokensUsed,
    token_limit: tokenLimit,
    tokens_remaining: tokensRemaining,
    usage_pct: usagePct,
    daily_burn_rate: dailyBurnRate,
    projected_tokens_at_period_end: Math.round(projectedAtEnd),
    days_until_exhaustion: daysUntilExhaustion,
  };
}

// ============================================================================
// AI Code Metrics
// ============================================================================

export function buildAiCode(
  commits: RawAiCodeCommitsResponse | null,
  changes: RawAiCodeChangesResponse | null
): AiCodeMetrics | null {
  if (commits === null && changes === null) {
    return null;
  }
  return {
    commits: commits?.data?.total_commits ?? 0,
    changes: changes?.data?.total_changes ?? 0,
  };
}

// ============================================================================
// Account Info
// ============================================================================

export function buildAccount(
  teamInfo: RawTeamInfo,
  members: RawTeamMember[]
): AccountInfo {
  return {
    team_id: teamInfo.id ?? "",
    team_name: teamInfo.name ?? "Unknown",
    members: members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      role: m.role,
    })),
  };
}

// ============================================================================
// Main Aggregator
// ============================================================================

export interface AggregatorInput {
  teamInfo: RawTeamInfo;
  members: RawTeamMember[];
  spendEvents: RawSpendEvent[];
  aiCodeCommits: RawAiCodeCommitsResponse | null;
  aiCodeChanges: RawAiCodeChangesResponse | null;
  now?: Date;
  tokenLimit?: number;
}

export function aggregate(input: AggregatorInput): CursorMetricsResponse {
  const now = input.now ?? new Date();
  const billingPeriod = getBillingPeriod(now);
  const tokenLimit = input.tokenLimit ?? DEFAULT_TOKEN_LIMIT;
  const events = input.spendEvents ?? [];

  // ── Usage ──────────────────────────────────────────────────
  const tokensByType = sumTokensByType(events);
  const totalTokens = sumTokens(events);
  const totalRequests = events.length;

  // ── Cost ───────────────────────────────────────────────────
  const currentSpendUsd = sumCostUsd(events);
  const projectedSpendUsd = projectMonthlyCost(
    currentSpendUsd,
    billingPeriod.days_elapsed,
    billingPeriod.days_total
  );
  const dailyBurnRateUsd =
    billingPeriod.days_elapsed > 0
      ? round2(currentSpendUsd / billingPeriod.days_elapsed)
      : 0;

  // ── Capacity ───────────────────────────────────────────────
  const apiCapacity = buildCapacity(
    totalTokens,
    tokenLimit,
    billingPeriod.days_elapsed,
    billingPeriod.days_remaining
  );

  // ── Usage breakdown ────────────────────────────────────────
  const apiUsage: UsageBreakdown = {
    input_tokens: tokensByType.input,
    output_tokens: tokensByType.output,
    total_requests: totalRequests,
    by_model: groupUsageByModel(events),
    daily: dailyTokenBreakdown(events),
    per_user: buildPerUser(events),
  };

  // ── Cost metrics ───────────────────────────────────────────
  const cost: CostMetrics = {
    current_spend_usd: currentSpendUsd,
    projected_spend_usd: projectedSpendUsd,
    daily_burn_rate_usd: dailyBurnRateUsd,
    by_model: groupCostByModel(events),
    daily: dailyCostBreakdown(events),
  };

  // ── AI Code (Enterprise only) ──────────────────────────────
  const aiCode = buildAiCode(input.aiCodeCommits, input.aiCodeChanges);

  // ── Account ────────────────────────────────────────────────
  const account = buildAccount(input.teamInfo, input.members);

  return {
    capacity: {
      cursor_api: apiCapacity,
    },
    cost,
    usage: {
      cursor_api: apiUsage,
      ai_code: aiCode,
    },
    account,
    billing_period: billingPeriod,
    meta: {
      fetched_at: now.toISOString(),
      api_version: "2024-01-01",
    },
  };
}

// ============================================================================
// Helpers
// ============================================================================

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
