"""
Cursor Admin API client — thin, typed, zero-dependency (urllib.request).

Requires an admin API key from:
https://cursor.com/dashboard -> Settings
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional

BASE_URL = "https://api.cursor.com"


class CursorAdminClient:
    def __init__(
        self, api_key: str, team_id: str, base_url: str = BASE_URL
    ) -> None:
        if not api_key:
            raise ValueError(
                "CURSOR_ADMIN_API_KEY is required. "
                "Get one at https://cursor.com/dashboard -> Settings"
            )
        if not team_id:
            raise ValueError("CURSOR_TEAM_ID is required.")
        self._api_key = api_key
        self._team_id = team_id
        self._base_url = base_url
        self._headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

    # -- HTTP helpers ----------------------------------------------------------

    def _get(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
    ) -> dict:
        url = f"{self._base_url}{path}"
        if params:
            filtered = {
                k: str(v) for k, v in params.items() if v is not None
            }
            if filtered:
                url = f"{url}?{urllib.parse.urlencode(filtered)}"

        req = urllib.request.Request(url, headers=self._headers, method="GET")

        try:
            with urllib.request.urlopen(req) as resp:
                body = resp.read().decode("utf-8")
                return json.loads(body)
        except urllib.error.HTTPError as e:
            error_body = e.read().decode("utf-8") if e.fp else ""
            raise RuntimeError(
                f"Cursor Admin API {e.code}: {e.reason} — {error_body}"
            ) from e

    def _get_graceful(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
    ) -> Optional[dict]:
        """GET that returns None on 403/404 (for Enterprise-only endpoints)."""
        url = f"{self._base_url}{path}"
        if params:
            filtered = {
                k: str(v) for k, v in params.items() if v is not None
            }
            if filtered:
                url = f"{url}?{urllib.parse.urlencode(filtered)}"

        req = urllib.request.Request(url, headers=self._headers, method="GET")

        try:
            with urllib.request.urlopen(req) as resp:
                body = resp.read().decode("utf-8")
                return json.loads(body)
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                return None
            error_body = e.read().decode("utf-8") if e.fp else ""
            raise RuntimeError(
                f"Cursor Admin API {e.code}: {e.reason} — {error_body}"
            ) from e

    # -- Team Info -------------------------------------------------------------

    def get_team_info(self) -> dict:
        return self._get(f"/api/teams/{self._team_id}")

    # -- Team Members ----------------------------------------------------------

    def get_team_members(self) -> dict:
        return self._get(f"/api/teams/{self._team_id}/members")

    # -- Team Spend ------------------------------------------------------------

    def get_team_spend(
        self,
        *,
        start_date: str,
        end_date: str,
    ) -> dict:
        return self._get(f"/api/teams/{self._team_id}/spend", {
            "start_date": start_date,
            "end_date": end_date,
        })

    # -- AI Code Commits (Enterprise only) -------------------------------------

    def get_ai_code_commits(
        self,
        *,
        start_date: str,
        end_date: str,
    ) -> Optional[dict]:
        return self._get_graceful("/api/analytics/ai-code/commits", {
            "start_date": start_date,
            "end_date": end_date,
        })

    # -- AI Code Changes (Enterprise only) -------------------------------------

    def get_ai_code_changes(
        self,
        *,
        start_date: str,
        end_date: str,
    ) -> Optional[dict]:
        return self._get_graceful("/api/analytics/ai-code/changes", {
            "start_date": start_date,
            "end_date": end_date,
        })
