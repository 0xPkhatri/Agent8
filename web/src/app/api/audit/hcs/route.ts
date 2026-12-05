import type { NextRequest } from "next/server";
import { readHcsAuditEntries } from "@/lib/hedera";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const rawLimit = Number(request.nextUrl.searchParams.get("limit") || "25");
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 25;

  try {
    const feed = await readHcsAuditEntries(limit);
    return Response.json(feed);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to read HCS audit feed" },
      { status: 500 },
    );
  }
}
