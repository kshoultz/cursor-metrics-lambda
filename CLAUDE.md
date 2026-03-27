# CLAUDE.md

## Project Overview

TypeScript and Python Lambda functions that fetch Cursor AI team metrics via the Admin API. Both implementations produce identical JSON output.

## Architecture

- **TypeScript Lambda** (`src/`): Node.js 18, esbuild bundled, zero runtime deps (native fetch)
- **Python Lambda** (`python/src/`): Python 3.11, zero runtime deps (urllib.request, concurrent.futures)
- **Deployment**: LocalStack via Docker (primary), AWS Lambda (production)

## Critical Rules

### Zero Runtime Dependencies
Both implementations use only standard library. No npm packages in production. No pip packages in production. This is non-negotiable.

### Output Parity
Both implementations MUST produce identical JSON output for the same input. If you change the response shape in one, change it in both. Tests use identical mock data — keep them in sync.

### Cursor API Field Names
The Cursor Admin API field names in this project are based on common API patterns and should be verified against actual API responses. The raw types in `src/types.ts` and `python/src/types.py` may need adjustment once validated against the live API. Always verify field names against actual API responses before deploying to production.

### Enterprise-Only Endpoints Must Fail Gracefully
The AI Code endpoints (`/api/analytics/ai-code/commits` and `/api/analytics/ai-code/changes`) are Enterprise-only. The API client catches 403/404 errors and returns null. The aggregator handles null inputs for these sections. Never let Enterprise endpoint failures crash the entire Lambda.

### Spend Event Aggregation Pattern
Cursor uses per-request spend events (unlike bucket-based Anthropic API). The aggregator sums tokens and costs from individual events, groups by model, by day, and by user. This is different from claude-metrics-lambda's bucket-based approach but produces the same output shape for capacity/cost/usage.

### Rounding Parity
Python's `round()` uses banker's rounding. JavaScript's `Math.round()` uses round-half-up. The Python code uses custom rounding (`math.floor(n * K + 0.5) / K`) to match JS behavior. Do not replace this with Python's built-in `round()`.

### ISO Datetime Format
JavaScript `toISOString()` produces `YYYY-MM-DDTHH:MM:SS.mmmZ` (3-digit ms, Z suffix). Python `isoformat()` produces a different format. The Python code uses `_format_iso_utc()` to match JS output. Do not replace this with `datetime.isoformat()`.

## Testing

- **TypeScript**: vitest (`npm test`)
- **Python**: pytest (`cd python && python -m pytest`)
- **Docker** (preferred): `docker compose --profile test up test-ts test-python`
- Both test suites must have identical test cases with identical mock data

## Docker is Primary

`docker compose up` builds, deploys, and invokes both lambdas. No host dependencies beyond Docker. The host-based scripts (`scripts/deploy-local.sh`, `python/scripts/deploy-local.sh`) are secondary and require Node.js, Python, and AWS CLI installed locally.

## Deploy Scripts

All deploy scripts use `aws --endpoint-url` to talk to LocalStack. Do NOT use `awslocal` — it's an extra dependency that most developers won't have.

## Don't

- Don't add runtime dependencies
- Don't commit `.env` files
- Don't change one implementation without updating the other
- Don't use Python's `round()` for financial or percentage calculations
- Don't use `awslocal` in scripts
- Don't let Enterprise-only endpoint failures crash the Lambda
- Don't assume Cursor API field names are correct without verifying against actual responses
