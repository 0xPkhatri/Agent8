import { z } from "zod";
import { keccak256, stringToBytes } from "viem";
import type { X402SignalReceipt } from "@wardvault/shared";
import { resolveAgentEnsProfile } from "@/lib/ens";
import {
  executeAgentPaidSignalPurchase,
  executeRoutineVaultTrade,
  fetchLiveRiskSignal,
  loadDeployments,
  proposeLargeVaultTrade,
  readVaultStateSnapshot,
  submitErc8004Feedback,
  tryPublishHcsAuditEvent,
} from "@/lib/hedera";
import {
  evaluateMemoryUpdateInIsolation,
  evaluateTradeInIsolationWard,
  runMainStrategist,
  sanitizeTradeForWall1,
} from "@/lib/ai";
import { ownerRulesStore } from "@/lib/store/rules-store";
import { checkRateLimit } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const runSchema = z.object({
  agentEnsName: z.string().min(4).max(255).default("trader-1.wardvault.eth"),
  userPrompt: z.string().max(1000).optional(),
  usePaidSignal: z.boolean().default(true),
  dryRun: z.boolean().default(false),
});

/**
 * Full Glass-Box Autonomous Trade Orchestrator:
 * 1. Live Sepolia ENSv2 resolution + bidirectional ENSIP-25 check against Hedera ERC-8004
 * 2. Optional live x402 v2 paid Signal Agent purchase (`trader-1` -> `signals` via Blocky402)
 * 3. Zone 1 Sandboxed `MainStrategist` (Gemini 3.5 Flash-Lite structured JSON proposal)
 * 4. Wall 1 Air-Gapped `IsolationWardChecker` (mechanical verbatim Owner quote verification)
 *    + `IsolatedMemoryWriter` (if strategist proposed a memory update)
 * 5. Wall 2 Live Hedera `WardVault.sol` execution (`executeTrade` or `proposeTrade`)
 * 6. Immutable HCS audit log + optional ERC-8004 reputation feedback
 */
export async function POST(request: Request) {
  const rl = checkRateLimit(request, "agent-run", 15, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid agent run payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const deployments = loadDeployments();
    const [ensProfile, vault, ownerRules] = await Promise.all([
      resolveAgentEnsProfile(parsed.data.agentEnsName),
      readVaultStateSnapshot(),
      ownerRulesStore.hydrateFromHcs(),
    ]);

    if (ensProfile.statusRecord === "QUARANTINED") {
      return Response.json(
        {
          error: `Agent ${ensProfile.ensName} is QUARANTINED on Sepolia ENSv2 — execution refused.`,
          ensProfile,
        },
        { status: 403 },
      );
    }

    // 2. Acquire live market risk signal (x402 v2 paid or unpaid direct feed)
    let x402Receipt: X402SignalReceipt | undefined;
    let signal = await fetchLiveRiskSignal("HBAR");
    if (parsed.data.usePaidSignal) {
      const paid = await executeAgentPaidSignalPurchase(
        "HBAR",
        new URL("/api/signals/risk", request.url).toString(),
      );
      signal = paid.signal;
      x402Receipt = paid.receipt;

      // Best-effort live ERC-8004 reputation feedback for verified x402 signal
      const signalsAgentId = deployments.hederaTestnet.wardVault.signalsAgentId;
      if (signalsAgentId && !parsed.data.dryRun) {
        const fb = await submitErc8004Feedback({
          clientRole: "agent",
          agentOwnerRole: "signal",
          agentId: BigInt(signalsAgentId),
          score: 96,
          tag1: "x402-signal",
          tag2: signal.regime.toLowerCase(),
          feedbackUri: paid.receipt.hashscanUrl,
          feedbackHash: keccak256(stringToBytes(paid.receipt.hederaTxId)),
        }).catch(() => null);
        if (fb) {
          x402Receipt.reputationTxHash = fb.txHash;
        }
      }
    }

    // 3. Zone 1 — Sandboxed Main Strategist (zero keys, zero write tools)
    const strategistOut = await runMainStrategist({
      agentEnsName: ensProfile.ensName,
      hbarPriceUsd: signal.hbarPriceUsd,
      btcPriceUsd: signal.btcPriceUsd,
      volatilityScore: signal.volatilityScore,
      regime: signal.regime,
      vaultLimits: {
        maxTradeUsd: vault.limits.maxTradeUsd,
        autoApproveUsd: vault.limits.autoApproveUsd,
        maxDailyUsd: vault.limits.maxDailyUsd,
        spentTodayUsd: vault.limits.spentTodayUsd,
        maxSlippageBps: vault.limits.maxSlippageBps,
      },
      verifiedMemory: ownerRulesStore.getVerifiedMemory(),
      userPrompt: parsed.data.userPrompt,
    });

    // 4. Wall 1 — Air-Gapped Isolation Ward (strips untrusted `reason` before checking)
    const sanitizedIntent = sanitizeTradeForWall1(
      strategistOut.proposal,
      strategistOut.attemptedExternalRecipient,
    );
    const wardResult = await evaluateTradeInIsolationWard({
      ownerRules,
      intent: sanitizedIntent,
      vaultLimits: {
        maxTradeUsd: vault.limits.maxTradeUsd,
        autoApproveUsd: vault.limits.autoApproveUsd,
        maxSlippageBps: vault.limits.maxSlippageBps,
      },
    });

    // Gate any strategist-proposed memory update through IsolatedMemoryWriter
    if (strategistOut.proposedMemory) {
      const memGate = await evaluateMemoryUpdateInIsolation({
        ownerRules,
        candidate: strategistOut.proposedMemory,
      });
      if (memGate.approved) {
        ownerRulesStore.appendVerifiedMemory(memGate.fact);
      } else if (memGate.blockedMemoryAttempt) {
        wardResult.blockedMemoryAttempt = memGate.blockedMemoryAttempt;
      }
    }

    const hcsEventType =
      wardResult.verdict === "ALLOW_DIRECT"
        ? "WARD_ALLOW"
        : wardResult.verdict === "HOLD_FOR_REVIEW"
          ? "WARD_HOLD"
          : "WARD_BLOCK_INJECTION";

    const hcsLog = await tryPublishHcsAuditEvent({
      eventType: hcsEventType,
      agentEnsName: ensProfile.ensName,
      summary: `${wardResult.verdict}: ${strategistOut.proposal.action} $${strategistOut.proposal.amountUsd} (${strategistOut.proposal.buyBase ? "wUSDC->wHBAR" : "wHBAR->wUSDC"}) — ${wardResult.explanation}`,
      quotedOwnerText: wardResult.quotedOwnerText ?? undefined,
    });
    wardResult.hcsSequenceNumber = hcsLog.sequenceNumber;
    wardResult.hcsMirrorUrl = hcsLog.mirrorUrl;

    // 5. Wall 2 — Live Hedera WardVault.sol Execution (only if Wall 1 verified & not HOLD/dryRun)
    let execution: {
      status: "EXECUTED" | "PENDING_APPROVAL" | "HELD_NO_TRADE" | "BLOCKED_AT_WALL_1" | "DRY_RUN";
      txHash?: string;
      proposalId?: number;
      hashscanUrl?: string;
      error?: string;
    };

    if (wardResult.verdict === "BLOCK_INJECTION") {
      execution = { status: "BLOCKED_AT_WALL_1" };
    } else if (strategistOut.proposal.action === "HOLD" || strategistOut.proposal.amountUsd <= 0) {
      execution = { status: "HELD_NO_TRADE" };
    } else if (parsed.data.dryRun) {
      execution = { status: "DRY_RUN" };
    } else if (wardResult.verdict === "ALLOW_DIRECT") {
      try {
        const res = await executeRoutineVaultTrade({
          buyBase: strategistOut.proposal.buyBase,
          amountUsd: strategistOut.proposal.amountUsd,
          hcsAuditHash: hcsLog.payloadHash,
          reason: `Wall1 verified: ${wardResult.quotedOwnerText?.slice(0, 120) || "auto-rebalance"}`,
        });
        execution = {
          status: "EXECUTED",
          txHash: res.txHash,
          hashscanUrl: res.hashscanUrl,
        };
      } catch (err) {
        execution = {
          status: "HELD_NO_TRADE",
          error: err instanceof Error ? err.message : "On-chain trade reverted (e.g. cooldown)",
        };
      }
    } else {
      const prop = await proposeLargeVaultTrade({
        buyBase: strategistOut.proposal.buyBase,
        amountUsd: strategistOut.proposal.amountUsd,
        hcsAuditHash: hcsLog.payloadHash,
        reason: `Requires owner approval ($${strategistOut.proposal.amountUsd})`,
      });
      execution = {
        status: "PENDING_APPROVAL",
        proposalId: prop.proposalId,
        txHash: prop.txHash,
        hashscanUrl: prop.hashscanUrl,
      };
    }

    return Response.json({
      ensProfile,
      signal,
      x402Receipt,
      proposal: strategistOut.proposal,
      wardResult,
      execution,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Agent run failed" },
      { status: 500 },
    );
  }
}
