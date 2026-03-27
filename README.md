# cursor-metrics-lambda

> **TL;DR:** One Lambda call → your complete Cursor AI team metrics (tokens, spend, projections, per-user breakdown) as a single JSON response.

Lambda that fetches your Cursor AI team metrics via the Admin API and returns a single shaped response: token capacity, cost tracking, usage breakdown, per-user stats, and optional Enterprise AI code analytics.

Available in **TypeScript** and **Python** — both produce identical JSON output.

## Quick Start

Only Docker required. No local Node.js, Python, or AWS CLI needed.

```bash
cp .env.example .env          # add CURSOR_ADMIN_API_KEY + CURSOR_TEAM_ID
docker compose up              # deploys and invokes both lambdas
```

Get an Admin API key from: https://cursor.com/dashboard → Settings

## Dashboard

View your metrics in a formatted terminal display — no Docker or Lambda needed. Calls the Cursor API directly from Node.js.

```bash
npm install                    # first time only
npm run dashboard
```

Requires Node.js >= 18 and `CURSOR_ADMIN_API_KEY` + `CURSOR_TEAM_ID` in your `.env`.

## Run Tests

```bash
docker compose --profile test up test-ts test-python
```

## What You Get

A single JSON response answering two questions:

**Will I run out of tokens?** — tokens used/remaining/limit, daily burn rate, projected end-of-month usage, days until exhaustion

**How much have I spent?** — current spend, projected monthly, daily burn rate, cost by model, daily trend

Plus: full usage breakdown (input/output tokens, requests), per-user stats, optional Enterprise AI code metrics (commits, changes), account info (team, members), and billing period details.

## Response Shape

```typescript
{
  capacity: {
    cursor_api: { tokens_used, token_limit, tokens_remaining, usage_pct, daily_burn_rate, projected_tokens_at_period_end, days_until_exhaustion }
  },
  cost: {
    current_spend_usd, projected_spend_usd, daily_burn_rate_usd,
    by_model: [{ model, cost_usd }],
    daily: [{ date, cost_usd }]
  },
  usage: {
    cursor_api: { input_tokens, output_tokens, total_requests, by_model, daily, per_user: [{ user_id, name, tokens, models_used }] },
    ai_code: { commits, changes } | null  // Enterprise only
  },
  account: { team_id, team_name, members: [{ id, name, email, role }] },
  billing_period: { start, end, days_total, days_elapsed, days_remaining, resets_at },
  meta: { fetched_at, api_version }
}
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `CURSOR_ADMIN_API_KEY` | Yes | — | Admin API key from cursor.com/dashboard |
| `CURSOR_TEAM_ID` | Yes | — | Team identifier |
| `CURSOR_TOKEN_LIMIT` | No | `50000000` | Token limit for capacity calculations |

## Project Structure

Two functionally identical Lambda implementations that produce the same JSON output.

```
src/                          # TypeScript Lambda
├── index.ts
├── cursor-admin.ts
├── aggregator.ts
└── types.ts

python/src/                   # Python Lambda
├── handler.py
├── cursor_admin.py
├── aggregator.py
└── types.py
```

## Alternative: Run Without Docker

Requires Node.js >= 18, Python >= 3.11, and AWS CLI on your host.

```bash
# TypeScript — run directly
npm install
npm run invoke

# TypeScript — deploy to LocalStack
npm run deploy:local

# Python — run directly
cd python && python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]" && python scripts/invoke_local.py

# Python — deploy to LocalStack
./python/scripts/deploy-local.sh

# Unit tests
npm test
cd python && source .venv/bin/activate && python -m pytest -v
```

## API Endpoints Used

| Endpoint | Description | Notes |
|----------|-------------|-------|
| `GET /api/teams/{teamId}` | Team metadata | Required |
| `GET /api/teams/{teamId}/members` | Team member list | Required |
| `GET /api/teams/{teamId}/spend` | Detailed usage events | Required |
| `GET /api/analytics/ai-code/commits` | AI-assisted commits | Enterprise only, graceful fail |
| `GET /api/analytics/ai-code/changes` | AI-assisted changes | Enterprise only, graceful fail |

## License

MIT
