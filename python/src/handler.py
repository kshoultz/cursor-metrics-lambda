"""
Lambda handler — entry point for the Cursor Metrics function (Python).

Fetches all data from the Cursor Admin API in parallel,
aggregates it into a CursorMetricsResponse, and returns it.
"""

from __future__ import annotations

import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from .aggregator import aggregate, get_billing_period
from .cursor_admin import CursorAdminClient


def handler(event=None, context=None):
    api_key = os.environ.get("CURSOR_ADMIN_API_KEY")
    if not api_key:
        return {
            "statusCode": 500,
            "headers": {"content-type": "application/json"},
            "body": json.dumps({
                "error": "CURSOR_ADMIN_API_KEY environment variable is not set",
            }),
        }

    team_id = os.environ.get("CURSOR_TEAM_ID")
    if not team_id:
        return {
            "statusCode": 500,
            "headers": {"content-type": "application/json"},
            "body": json.dumps({
                "error": "CURSOR_TEAM_ID environment variable is not set",
            }),
        }

    client = CursorAdminClient(api_key, team_id)
    now = datetime.now(timezone.utc)
    billing_period = get_billing_period(now)

    # Date range for spend and analytics queries (YYYY-MM-DD)
    start_date = billing_period["start"][:10]
    end_date = now.strftime("%Y-%m-%d")

    # Parse optional token limit from env
    token_limit = int(os.environ.get("CURSOR_TOKEN_LIMIT", "50000000"))

    try:
        # Fetch everything in parallel
        with ThreadPoolExecutor(max_workers=5) as executor:
            f_team_info = executor.submit(client.get_team_info)
            f_members = executor.submit(client.get_team_members)
            f_spend = executor.submit(
                client.get_team_spend,
                start_date=start_date,
                end_date=end_date,
            )
            f_commits = executor.submit(
                client.get_ai_code_commits,
                start_date=start_date,
                end_date=end_date,
            )
            f_changes = executor.submit(
                client.get_ai_code_changes,
                start_date=start_date,
                end_date=end_date,
            )

        team_info = f_team_info.result()
        members_response = f_members.result()
        spend_response = f_spend.result()
        ai_code_commits = f_commits.result()
        ai_code_changes = f_changes.result()

        response = aggregate({
            "team_info": team_info,
            "members": members_response.get("data") or [],
            "spend_events": spend_response.get("data") or [],
            "ai_code_commits": ai_code_commits,
            "ai_code_changes": ai_code_changes,
            "now": now,
            "token_limit": token_limit,
        })

        return {
            "statusCode": 200,
            "headers": {"content-type": "application/json"},
            "body": json.dumps(response, indent=2),
        }
    except Exception as err:
        message = str(err)
        print(f"Failed to fetch Cursor metrics: {message}")

        return {
            "statusCode": 502,
            "headers": {"content-type": "application/json"},
            "body": json.dumps({
                "error": "Failed to fetch metrics from Cursor Admin API",
                "detail": message,
            }),
        }
