# Cursor Metrics Lambda (Python)

Python implementation of the Cursor Metrics Lambda — functionally identical to the TypeScript version. Fetches Cursor AI team usage metrics via the Admin API and returns a comprehensive JSON response.

## Zero Dependencies

Uses only Python standard library at runtime:
- `urllib.request` for HTTP calls
- `concurrent.futures` for parallel requests
- `json`, `datetime`, `math` for data processing

## Quick Start

```bash
# From the python/ directory
cd python

# Create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate

# Install dev dependencies
pip install -e ".[dev]"

# Run tests
python -m pytest -v

# Invoke locally (requires CURSOR_ADMIN_API_KEY + CURSOR_TEAM_ID in ../.env or .env)
python scripts/invoke_local.py

# Type check
mypy src/
```

## Deploy to LocalStack

```bash
# From project root
docker compose up -d
./python/scripts/deploy-local.sh

# Invoke
aws --endpoint-url http://localhost:4566 lambda invoke --function-name cursor-metrics-python --region us-east-1 /dev/stdout
```

## Project Structure

```
python/
├── src/
│   ├── handler.py            # Lambda entry point
│   ├── types.py              # TypedDict definitions
│   ├── cursor_admin.py       # Admin API client
│   └── aggregator.py         # Data aggregation logic
├── tests/
│   └── test_aggregator.py    # Unit tests (pytest)
├── scripts/
│   ├── invoke_local.py       # Local invocation
│   └── deploy-local.sh       # LocalStack deployment
├── Dockerfile                # Python 3.11 Lambda container
└── pyproject.toml            # Project config
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `CURSOR_ADMIN_API_KEY` | Yes | — | Admin API key from cursor.com/dashboard |
| `CURSOR_TEAM_ID` | Yes | — | Team identifier |
| `CURSOR_TOKEN_LIMIT` | No | `50000000` | Token limit for capacity calculations |
