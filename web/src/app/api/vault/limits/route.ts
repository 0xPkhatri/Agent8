import { z } from "zod";
import { tryPublishHcsAuditEvent, updateVaultLimits } from "@/lib/hedera";
import { ownerRulesStore } from "@/lib/store/rules-store";
import { checkRateLimit } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const limitsSchema = z.object({
  ownerRuleText: z.string().min(3).max(1000).optional(),
  limits: z
    .object({
      maxTradeUsd: z.number().positive().max(1000).optional(),
      autoApproveUsd: z.number().nonnegative().max(1000).optional(),
      maxDailyUsd: z.number().positive().max(5000).optional(),
      cooldownSec: z.number().int().nonnegative().max(86400).optional(),
      maxSlippageBps: z.number().int().min(1).max(5000).optional(),
      paused: z.boolean().optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const rl = checkRateLimit(request, "vault-limits", 15, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = limitsSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid limits/rule request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    let hcsSequenceNumber: number | undefined;
    let hcsMirrorUrl: string | undefined;
    let savedRule = null;

    if (parsed.data.ownerRuleText) {
      const hcs = await tryPublishHcsAuditEvent({
        eventType: "OWNER_RULE",
        summary: parsed.data.ownerRuleText.trim(),
        quotedOwnerText: parsed.data.ownerRuleText.trim(),
      });
      hcsSequenceNumber = hcs.sequenceNumber;
      hcsMirrorUrl = hcs.mirrorUrl;
      savedRule = ownerRulesStore.addOwnerRule(
        parsed.data.ownerRuleText.trim(),
        hcs.sequenceNumber,
      );
    }

    let txHash: string | undefined;
    let hashscanUrl: string | undefined;
    if (parsed.data.limits) {
      const res = await updateVaultLimits(parsed.data.limits);
      txHash = res.txHash;
      hashscanUrl = res.hashscanUrl;
    }

    return Response.json({
      ok: true,
      savedRule,
      hcsSequenceNumber,
      hcsMirrorUrl,
      txHash,
      hashscanUrl,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to update limits or owner rule" },
      { status: 500 },
    );
  }
}
