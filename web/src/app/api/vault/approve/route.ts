import { z } from "zod";
import { resolveVaultProposal, tryPublishHcsAuditEvent } from "@/lib/hedera";
import { checkRateLimit } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const approveSchema = z.object({
  proposalId: z.number().int().nonnegative(),
  decision: z.enum(["APPROVE", "CANCEL"]),
});

export async function POST(request: Request) {
  const rl = checkRateLimit(request, "vault-approve", 20, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid approval payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const res = await resolveVaultProposal(parsed.data.proposalId, parsed.data.decision);
    await tryPublishHcsAuditEvent({
      eventType: "TRADE_EXECUTED",
      summary: `Owner ${parsed.data.decision === "APPROVE" ? "approved & executed" : "cancelled"} pending WardVault proposal #${parsed.data.proposalId}`,
      txHash: res.txHash,
      hashscanUrl: res.hashscanUrl,
    });
    return Response.json({
      ok: true,
      proposalId: parsed.data.proposalId,
      decision: parsed.data.decision,
      txHash: res.txHash,
      hashscanUrl: res.hashscanUrl,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Proposal resolution failed" },
      { status: 500 },
    );
  }
}
