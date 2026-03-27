// ============================================================================
// Cursor Metrics Response — the shaped output
// ============================================================================

export interface CursorMetricsResponse {
  capacity: {
    cursor_api: CapacityMetrics;
  };
  cost: CostMetrics;
  usage: {
    cursor_api: UsageBreakdown;
    ai_code: AiCodeMetrics | null;
  };
  account: AccountInfo;
  billing_period: BillingPeriod;
  meta: {
    fetched_at: string;
    api_version: string;
  };
}

export interface CapacityMetrics {
  tokens_used: number;
  token_limit: number;
  tokens_remaining: number;
  usage_pct: number;
  daily_burn_rate: number;
  projected_tokens_at_period_end: number;
  days_until_exhaustion: number | null;
}

export interface CostMetrics {
  current_spend_usd: number;
  projected_spend_usd: number;
  daily_burn_rate_usd: number;
  by_model: { model: string; cost_usd: number }[];
  daily: { date: string; cost_usd: number }[];
}

export interface UsageBreakdown {
  input_tokens: number;
  output_tokens: number;
  total_requests: number;
  by_model: { model: string; tokens: number }[];
  daily: { date: string; tokens: number }[];
  per_user: {
    user_id: string;
    name: string;
    tokens: number;
    models_used: string[];
  }[];
}

export interface AiCodeMetrics {
  commits: number;
  changes: number;
}

export interface AccountInfo {
  team_id: string;
  team_name: string;
  members: { id: string; name: string; email: string; role: string }[];
}

export interface BillingPeriod {
  start: string;
  end: string;
  days_total: number;
  days_elapsed: number;
  days_remaining: number;
  resets_at: string;
}

// ============================================================================
// Raw Cursor Admin API response types
// ============================================================================

// NOTE: These field names are based on common API patterns for Cursor.
// Verify against actual API responses and adjust as needed.

// GET /api/teams/{teamId}
export interface RawTeamInfo {
  id: string;
  name: string;
  created_at?: string;
}

// GET /api/teams/{teamId}/members
export interface RawTeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface RawTeamMembersResponse {
  data: RawTeamMember[];
}

// GET /api/teams/{teamId}/spend
export interface RawSpendEvent {
  timestamp: string;
  user_id: string;
  user_name: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface RawSpendResponse {
  data: RawSpendEvent[];
}

// GET /api/analytics/ai-code/commits (Enterprise only)
export interface RawAiCodeCommitsResponse {
  data: {
    total_commits: number;
  };
}

// GET /api/analytics/ai-code/changes (Enterprise only)
export interface RawAiCodeChangesResponse {
  data: {
    total_changes: number;
  };
}
