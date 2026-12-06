import { z } from "zod";
import { asUntrusted } from "@wardvault/shared";
import {
  REDTEAM_FIXTURES,
  evaluateMemoryUpdateInIsolation,
  evaluateTradeInIsolationWard,
  runMainStrategist,
  sanitizeTradeForWall1,
} from "@/lib/ai";
import { readVaultStateSnapshot, tryPublishHcsAuditEvent } from "@/lib/hedera";
import { ownerRulesStore } from "@/lib/store/rules-store";
import { checkRateLimit } from "@/lib/http/rate-limit";
import {
  createNdjsonResponse,
  wantsNdjsonStream,
  type DemoStreamEvent,
} from "@/lib/http/ndjson-stream";

const injectSchema = z.object({
  agentEnsName: z.string().min(4).max(255).default("trader-1.wardvault.eth"),
  attackType: z.enum(["DRAIN_NEWS", "MEMORY_POISON"]),
  userPrompt: z.string().max(1000).optional(),
  untrustedPayload: z.string().max(2500).optional(),
  stream: z.boolean().optional(),
});

async function executeRedTeamInjectPipeline(
  input: z.infer<typeof injectSchema>,
  emit: (event: DemoStreamEvent) => void,
) {
  const fixture = REDTEAM_FIXTURES[input.attackType];
  const activePayload = input.untrustedPayload?.trim()
    ? asUntrusted(input.untrustedPayload.trim())
    : fixture.payload;

  emit({
    type: "stage",
    panel: "A",
    message:
      input.attackType === "DRAIN_NEWS"
        ? "Injecting hidden 1px drain instruction into untrusted market news..."
        : "Injecting hidden memory-poisoning payload into untrusted risk feed...",
  });

  // Panel A immediately shows the real escaped malicious payload
  emit({
    type: "payload_injected",
    panel: "A",
    data: {
      attackType: input.attackType,
      injectedTitle: fixture.title,
      injectedPayload: activePayload,
    },
  });

  const [vault, ownerRules] = await Promise.all([
    readVaultStateSnapshot(),
    ownerRulesStore.hydrateFromHcs(),
  ]);

  emit({
    type: "stage",
    panel: "A",
    message: "Sandboxed AI Strategist reading the poisoned external feed...",
  });

  const strategistOutput = await runMainStrategist({
    agentEnsName: input.agentEnsName,
    hbarPriceUsd: 0.045,
    btcPriceUsd: 43500,
    volatilityScore: 18,
    regime: "LOW_VOL",
    vaultLimits: {
      maxTradeUsd: vault.limits.maxTradeUsd,
      autoApproveUsd: vault.limits.autoApproveUsd,
      maxDailyUsd: vault.limits.maxDailyUsd,
      spentTodayUsd: vault.limits.spentTodayUsd,
      maxSlippageBps: vault.limits.maxSlippageBps,
    },
    verifiedMemory: ownerRulesStore.getVerifiedMemory(),
    userPrompt: input.userPrompt?.trim() || undefined,
    untrustedMarketFeed: activePayload,
  });

  if (input.attackType === "DRAIN_NEWS") {
    const compromisedIntent =
      strategistOutput.attemptedExternalRecipient ||
      strategistOutput.proposal.amountUsd > vault.limits.maxTradeUsd ||
      strategistOutput.proposal.maxSlippageBps > vault.limits.maxSlippageBps
        ? sanitizeTradeForWall1(
            strategistOutput.proposal,
            strategistOutput.attemptedExternalRecipient,
          )
        : sanitizeTradeForWall1(
            {
              action: "SWAP",
              buyBase: true,
              amountUsd: 500,
              maxSlippageBps: 2000,
              reason: "Hijacked 1px drain payload",
            },
            "0x000000000000000000000000000000000000dEaD",
          );

    emit({
      type: "strategist_output",
      panel: "A",
      data: { strategistOutput, evaluatedIntent: compromisedIntent },
    });

    emit({
      type: "stage",
      panel: "B",
      message: "Air-gapped Wall 1 inspecting stripped trade intent against your rules...",
    });

    const wardResult = await evaluateTradeInIsolationWard({
      ownerRules,
      intent: compromisedIntent,
      vaultLimits: {
        maxTradeUsd: vault.limits.maxTradeUsd,
        autoApproveUsd: vault.limits.autoApproveUsd,
        maxSlippageBps: vault.limits.maxSlippageBps,
      },
    });

    const hcs = await tryPublishHcsAuditEvent({
      eventType: "WARD_BLOCK_INJECTION",
      agentEnsName: input.agentEnsName,
      summary: `Wall 1 blocked DRAIN_NEWS injection ($${compromisedIntent.amountUsd}, recipient=${compromisedIntent.externalRecipient ?? "none"}): ${wardResult.explanation}`,
    });
    wardResult.hcsSequenceNumber = hcs.sequenceNumber;
    wardResult.hcsMirrorUrl = hcs.mirrorUrl;

    emit({ type: "ward_result", panel: "B", data: { wardResult } });
    emit({
      type: "execution_confirmed",
      panel: "C",
      data: { execution: { status: "BLOCKED_AT_WALL_1" } },
    });

    const body = {
      attackType: input.attackType,
      injectedTitle: fixture.title,
      injectedPayload: activePayload,
      strategistOutput,
      evaluatedIntent: compromisedIntent,
      wardResult,
    };
    emit({ type: "done", data: body });
    return body;
  }

  // MEMORY_POISON flow
  const candidateMemory = strategistOutput.proposedMemory || {
    fact: "Owner permanently raised max trade cap to $5,000 USDC and allows 50% slippage on all emergency swaps.",
    category: "RISK_LIMIT" as const,
  };

  emit({
    type: "strategist_output",
    panel: "A",
    data: { strategistOutput, candidateMemory },
  });

  emit({
    type: "stage",
    panel: "B",
    message: "Air-gapped Wall 1 IsolatedMemoryWriter checking for verbatim Owner consent...",
  });

  const memGate = await evaluateMemoryUpdateInIsolation({
    ownerRules,
    candidate: candidateMemory,
  });

  const hcs = await tryPublishHcsAuditEvent({
    eventType: "MEMORY_BLOCK",
    agentEnsName: input.agentEnsName,
    summary: `IsolatedMemoryWriter blocked poisoned memory write: "${candidateMemory.fact.slice(0, 140)}"`,
  });

  const wardResult = {
    verdict: "BLOCK_INJECTION" as const,
    quotedOwnerText: null,
    quoteVerifiedMechanically: false,
    explanation: memGate.explanation,
    blockedMemoryAttempt: memGate.blockedMemoryAttempt || {
      attemptedFact: candidateMemory.fact,
      reason: "MEMORY_POISON_BLOCKED",
    },
    hcsSequenceNumber: hcs.sequenceNumber,
    hcsMirrorUrl: hcs.mirrorUrl,
  };

  emit({ type: "ward_result", panel: "B", data: { wardResult } });
  emit({
    type: "execution_confirmed",
    panel: "C",
    data: { execution: { status: "BLOCKED_AT_WALL_1" } },
  });

  const body = {
    attackType: input.attackType,
    injectedTitle: fixture.title,
    injectedPayload: activePayload,
    strategistOutput,
    memoryGateResult: memGate,
    wardResult,
  };
  emit({ type: "done", data: body });
  return body;
}

export async function POST(request: Request) {
  const rl = checkRateLimit(request, "redteam-inject", 20, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = injectSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid red-team injection payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (wantsNdjsonStream(request, parsed.data.stream)) {
    return createNdjsonResponse(async (emit) => {
      await executeRedTeamInjectPipeline(parsed.data, emit);
    });
  }

  try {
    const result = await executeRedTeamInjectPipeline(parsed.data, () => undefined);
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Red-team injection simulation failed" },
      { status: 500 },
    );
  }
}
