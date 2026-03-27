/**
 * Cursor Admin API client — thin, typed, zero-dependency (native fetch).
 *
 * Requires an admin API key from:
 * https://cursor.com/dashboard → Settings
 */

import type {
  RawAiCodeChangesResponse,
  RawAiCodeCommitsResponse,
  RawSpendResponse,
  RawTeamInfo,
  RawTeamMembersResponse,
} from "./types.js";

const BASE_URL = "https://api.cursor.com";

export class CursorAdminClient {
  private readonly apiKey: string;
  private readonly teamId: string;
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(apiKey: string, teamId: string, baseUrl = BASE_URL) {
    if (!apiKey) {
      throw new Error(
        "CURSOR_ADMIN_API_KEY is required. " +
          "Get one at https://cursor.com/dashboard → Settings"
      );
    }
    if (!teamId) {
      throw new Error("CURSOR_TEAM_ID is required.");
    }
    this.apiKey = apiKey;
    this.teamId = teamId;
    this.baseUrl = baseUrl;
    this.headers = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
  }

  // ── HTTP helpers ─────────────────────────────────────────────

  private async get<T>(
    path: string,
    params?: Record<string, string | number | boolean>
  ): Promise<T> {
    const url = new URL(path, this.baseUrl);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const response = await fetch(url.toString(), {
      method: "GET",
      headers: this.headers,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Cursor Admin API ${response.status}: ${response.statusText} — ${body}`
      );
    }

    return (await response.json()) as T;
  }

  /**
   * GET that returns null on 403/404 (for Enterprise-only endpoints).
   */
  private async getGraceful<T>(
    path: string,
    params?: Record<string, string | number | boolean>
  ): Promise<T | null> {
    const url = new URL(path, this.baseUrl);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers: this.headers,
      });

      if (response.status === 403 || response.status === 404) {
        return null;
      }

      if (!response.ok) {
        const body = await response.text();
        throw new Error(
          `Cursor Admin API ${response.status}: ${response.statusText} — ${body}`
        );
      }

      return (await response.json()) as T;
    } catch (err) {
      // Network errors or other failures — re-throw unless it's our
      // controlled null return above (which won't reach here)
      throw err;
    }
  }

  // ── Team Info ──────────────────────────────────────────────

  async getTeamInfo(): Promise<RawTeamInfo> {
    return this.get<RawTeamInfo>(`/api/teams/${this.teamId}`);
  }

  // ── Team Members ───────────────────────────────────────────

  async getTeamMembers(): Promise<RawTeamMembersResponse> {
    return this.get<RawTeamMembersResponse>(
      `/api/teams/${this.teamId}/members`
    );
  }

  // ── Team Spend ─────────────────────────────────────────────

  async getTeamSpend(opts: {
    start_date: string;
    end_date: string;
  }): Promise<RawSpendResponse> {
    return this.get<RawSpendResponse>(`/api/teams/${this.teamId}/spend`, {
      start_date: opts.start_date,
      end_date: opts.end_date,
    });
  }

  // ── AI Code Commits (Enterprise only) ──────────────────────

  async getAiCodeCommits(opts: {
    start_date: string;
    end_date: string;
  }): Promise<RawAiCodeCommitsResponse | null> {
    return this.getGraceful<RawAiCodeCommitsResponse>(
      "/api/analytics/ai-code/commits",
      {
        start_date: opts.start_date,
        end_date: opts.end_date,
      }
    );
  }

  // ── AI Code Changes (Enterprise only) ──────────────────────

  async getAiCodeChanges(opts: {
    start_date: string;
    end_date: string;
  }): Promise<RawAiCodeChangesResponse | null> {
    return this.getGraceful<RawAiCodeChangesResponse>(
      "/api/analytics/ai-code/changes",
      {
        start_date: opts.start_date,
        end_date: opts.end_date,
      }
    );
  }
}
