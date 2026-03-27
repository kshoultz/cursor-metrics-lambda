/**
 * Lambda handler — entry point for the Cursor Metrics function.
 *
 * Fetches all data from the Cursor Admin API in parallel,
 * aggregates it into a CursorMetricsResponse, and returns it.
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { CursorAdminClient } from "./cursor-admin.js";
import { aggregate, getBillingPeriod } from "./aggregator.js";

export const handler = async (
  event?: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  const apiKey = process.env.CURSOR_ADMIN_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        error: "CURSOR_ADMIN_API_KEY environment variable is not set",
      }),
    };
  }

  const teamId = process.env.CURSOR_TEAM_ID;
  if (!teamId) {
    return {
      statusCode: 500,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        error: "CURSOR_TEAM_ID environment variable is not set",
      }),
    };
  }

  const client = new CursorAdminClient(apiKey, teamId);
  const now = new Date();
  const billingPeriod = getBillingPeriod(now);

  // Date range for spend and analytics queries (YYYY-MM-DD)
  const startDate = billingPeriod.start.slice(0, 10);
  const endDate = now.toISOString().slice(0, 10);

  // Parse optional token limit from env
  const tokenLimit = parseInt(
    process.env.CURSOR_TOKEN_LIMIT ?? "50000000",
    10
  );

  try {
    // Fetch everything in parallel
    const [teamInfo, membersResponse, spendResponse, aiCodeCommits, aiCodeChanges] =
      await Promise.all([
        client.getTeamInfo(),
        client.getTeamMembers(),
        client.getTeamSpend({ start_date: startDate, end_date: endDate }),
        client.getAiCodeCommits({ start_date: startDate, end_date: endDate }),
        client.getAiCodeChanges({ start_date: startDate, end_date: endDate }),
      ]);

    const response = aggregate({
      teamInfo,
      members: membersResponse.data ?? [],
      spendEvents: spendResponse.data ?? [],
      aiCodeCommits,
      aiCodeChanges,
      now,
      tokenLimit,
    });

    return {
      statusCode: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(response, null, 2),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Failed to fetch Cursor metrics:", message);

    return {
      statusCode: 502,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        error: "Failed to fetch metrics from Cursor Admin API",
        detail: message,
      }),
    };
  }
};
