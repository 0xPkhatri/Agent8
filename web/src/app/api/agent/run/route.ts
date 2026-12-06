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
import {
  createNdjsonResponse,
  wantsNdjsonStream,
  type DemoStreamEvent,
} from "@/lib/http/ndjson-stream";

const runSchema = z.object({
  agentEnsName: z.string().min(4).max(255).default("trader-1.wardvault.eth"),
  userPrompt: z.string().max(1000).optional(),
  usePaidSignal: z.boolean().default(true),
  dryRun: z.boolean().default(false),
  stream: z.boolean().optional(),
});

interface AgentRunExecution {
  status:
    | "EXECUTED"
    | "PENDING_APPROVAL"
    | "HELD_NO_TRADE"
    | "BLOCKED_AT_WALL_1"
    | "DRY_RUN"
    | "ERROR";
  txHash?: string;
  proposalId?: number;
  hashscanUrl?: string;
  error?: string;
}

/**
 * Shared real orchestration logic used by both streaming NDJSON and standard JSON responses.
 * Preserves identical safety checks, signing, approval thresholds, and HCS audit logging.
 */
async function executeAgentRunPipeline(
  input: z.infer<typeof runSchema>,
  requestUrl: string,
  emit: (event: DemoStreamEvent) => void,
  isStreaming: boolean,
) {
  const deployments = loadDeployments();

  emit({
    type: "stage",
    panel: "A",
    message: "Verifying agent identity on Sepolia ENSv2 and reading WardVault state...",
  });

  const [ensProfile, vault, ownerRules] = await Promise.all([
    resolveAgentEnsProfile(input.agentEnsName),
    readVaultStateSnapshot(),
    ownerRulesStore.hydrateFromHcs(),
  ]);

  emit({ type: "ens_resolved", panel: "A", data: { ensProfile } });

  if (ensProfile.statusRecord === "QUARANTINED") {
    const errMsg = `Agent ${ensProfile.ensName} is QUARANTINED on Sepolia ENSv2 — execution refused.`;
    emit({ type: "error", panel: "A", message: errMsg, data: { ensProfile, status: 403 } });
    return { statusCode: 403, body: { error: errMsg, ensProfile } };
  }

  // 2. Acquire live market risk signal (x402 v2 paid or direct feed)
  emit({
    type: "stage",
    panel: "A",
    message: input.usePaidSignal
      ? "Paying 0.01 HBAR via Blocky402 x402 for live HBAR volatility signal..."
      : "Fetching live HBAR/BTC spot prices and volatility regime...",
  });

  let x402Receipt: X402SignalReceipt | undefined;
  let signal = await fetchLiveRiskSignal("HBAR");

  if (input.usePaidSignal) {
    const paid = await executeAgentPaidSignalPurchase(
      "HBAR",
      new URL("/api/signals/risk", requestUrl).toString(),
    );
    signal = paid.signal;
    x402Receipt = paid.receipt;
  }

  // Panel A immediately receives live signal + x402 receipt!
  emit({
    type: "signal_ready",
    panel: "A",
    data: { signal, x402Receipt },
  });

  // 3. Zone 1 — Sandboxed Main Strategist (zero keys, zero write tools)
  emit({
    type: "stage",
    panel: "A",
    message: "AI Strategist analyzing live prices and drafting structured trade proposal...",
  });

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
    userPrompt: input.userPrompt,
  });

  // Panel A completes with trader proposal!
  emit({
    type: "proposal_ready",
    panel: "A",
    data: { proposal: strategistOut.proposal },
  });

  // 4. Wall 1 — Air-Gapped Isolation Ward (strips untrusted `reason` before checking)
  emit({
    type: "stage",
    panel: "B",
    message: "Air-gapped Wall 1 verifying proposal against your Standing Rules...",
  });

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

  // Panel B immediately shows verdict, explanation, and verified quote!
  emit({
    type: "ward_result",
    panel: "B",
    data: { wardResult },
  });

  // 5. Wall 2 — Live Hedera WardVault.sol Execution
  let execution: AgentRunExecution;

  if (wardResult.verdict === "BLOCK_INJECTION") {
    execution = { status: "BLOCKED_AT_WALL_1" };
    emit({ type: "execution_confirmed", panel: "C", data: { execution } });
  } else if (strategistOut.proposal.action === "HOLD" || strategistOut.proposal.amountUsd <= 0) {
    execution = { status: "HELD_NO_TRADE" };
    emit({ type: "execution_confirmed", panel: "C", data: { execution } });
  } else if (input.dryRun) {
    execution = { status: "DRY_RUN" };
    emit({ type: "execution_confirmed", panel: "C", data: { execution } });
  } else if (wardResult.verdict === "ALLOW_DIRECT") {
    emit({
      type: "stage",
      panel: "C",
      message: "Submitting approved swap transaction to WardVault.sol on Hedera Testnet...",
    });
    const submitted: { txHash?: string; hashscanUrl?: string } = {};
    try {
      const res = await executeRoutineVaultTrade({
        buyBase: strategistOut.proposal.buyBase,
        amountUsd: strategistOut.proposal.amountUsd,
        hcsAuditHash: hcsLog.payloadHash,
        reason: `Wall1 verified: ${wardResult.quotedOwnerText?.slice(0, 120) || "auto-rebalance"}`,
        onSubmitted: (info) => {
          submitted.txHash = info.txHash;
          submitted.hashscanUrl = info.hashscanUrl;
          emit({
            type: "tx_submitted",
            panel: "C",
            message: "Transaction submitted to Hedera — waiting for on-chain receipt...",
            data: { action: "EXECUTE", txHash: info.txHash, hashscanUrl: info.hashscanUrl },
          });
        },
      });
      execution = {
        status: "EXECUTED",
        txHash: res.txHash,
        hashscanUrl: res.hashscanUrl,
      };
    } catch (err) {
      execution = {
        status: "ERROR",
        txHash: submitted.txHash,
        hashscanUrl: submitted.hashscanUrl,
        error: err instanceof Error ? err.message : "On-chain trade reverted (e.g. cooldown)",
      };
    }
    emit({ type: "execution_confirmed", panel: "C", data: { execution } });
  } else {
    emit({
      type: "stage",
      panel: "C",
      message: "Submitting large-trade proposal to WardVault.sol Owner approval queue...",
    });
    const submitted: { txHash?: string; hashscanUrl?: string } = {};
    try {
      const prop = await proposeLargeVaultTrade({
        buyBase: strategistOut.proposal.buyBase,
        amountUsd: strategistOut.proposal.amountUsd,
        hcsAuditHash: hcsLog.payloadHash,
        reason: `Requires owner approval ($${strategistOut.proposal.amountUsd})`,
        onSubmitted: (info) => {
          submitted.txHash = info.txHash;
          submitted.hashscanUrl = info.hashscanUrl;
          emit({
            type: "tx_submitted",
            panel: "C",
            message: "Proposal submitted to Hedera — waiting for on-chain receipt...",
            data: { action: "PROPOSE", txHash: info.txHash, hashscanUrl: info.hashscanUrl },
          });
        },
      });
      execution = {
        status: "PENDING_APPROVAL",
        proposalId: prop.proposalId,
        txHash: prop.txHash,
        hashscanUrl: prop.hashscanUrl,
      };
    } catch (err) {
      execution = {
        status: "ERROR",
        txHash: submitted.txHash,
        hashscanUrl: submitted.hashscanUrl,
        error: err instanceof Error ? err.message : "Failed to queue proposal on Hedera",
      };
    }
    emit({ type: "execution_confirmed", panel: "C", data: { execution } });
  }

  const signalsAgentId = deployments.hederaTestnet.wardVault.signalsAgentId;
  const runReputationFeedback = () => {
    if (!x402Receipt || !signalsAgentId || input.dryRun) return null;
    return submitErc8004Feedback({
      clientRole: "agent",
      agentOwnerRole: "signal",
      agentId: BigInt(signalsAgentId),
      score: 96,
      tag1: "x402-signal",
      tag2: signal.regime.toLowerCase(),
      feedbackUri: x402Receipt.hashscanUrl,
      feedbackHash: keccak256(stringToBytes(x402Receipt.hederaTxId)),
    })
      .then((fb) => fb.txHash)
      .catch(() => null);
  };

  if (!isStreaming) {
    const repTx = await runReputationFeedback();
    if (repTx && x402Receipt) {
      x402Receipt.reputationTxHash = repTx;
    }
  }

  const body = {
    ensProfile,
    signal,
    x402Receipt,
    proposal: strategistOut.proposal,
    wardResult,
    execution,
  };
  emit({ type: "done", data: body });

  if (isStreaming) {
    // Run ERC-8004 feedback after stream finishes so approval/execution UI is instant; serialized by withHederaSignerLock("agent")
    void runReputationFeedback();
  }

  return { statusCode: 200, body };
}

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

  if (wantsNdjsonStream(request, parsed.data.stream)) {
    return createNdjsonResponse(async (emit) => {
      await executeAgentRunPipeline(parsed.data, request.url, emit, true);
    });
  }

  try {
    const result = await executeAgentRunPipeline(parsed.data, request.url, () => undefined, false);
    return Response.json(result.body, { status: result.statusCode });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Agent run failed" },
      { status: 500 },
    );
  }
}
