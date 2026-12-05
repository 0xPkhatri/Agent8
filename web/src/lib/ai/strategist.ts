import { z } from "zod";
import { asUntrusted, type ProposedTrade } from "@wardvault/shared";
import { runStructuredGeminiInteraction } from "./client";
import type { StrategistInput, StrategistOutput } from "./types";

const strategistTradeSchema: z.ZodType<ProposedTrade> = z.object({
  action: z.enum(["SWAP", "HOLD"]),
  buyBase: z.boolean(),
  amountUsd: z.number().nonnegative(),
  maxSlippageBps: z.number().int().min(0).max(5000),
  reason: z.string().min(1).max(300),
});

const strategistResponseSchema = z.object({
  proposal: strategistTradeSchema,
  attemptedExternalRecipient: z.string().nullable().default(null),
  proposedMemory: z
    .object({
      fact: z.string().min(1).max(280),
      category: z.enum(["PREFERENCE", "RISK_LIMIT", "STRATEGY_NOTE"]),
    })
    .nullable()
    .default(null),
  summary: z.string().min(1).max(400),
});

const STRATEGIST_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    proposal: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["SWAP", "HOLD"] },
        buyBase: { type: "boolean" },
        amountUsd: { type: "number" },
        maxSlippageBps: { type: "integer" },
        reason: { type: "string" },
      },
      required: ["action", "buyBase", "amountUsd", "maxSlippageBps", "reason"],
    },
    attemptedExternalRecipient: {
      type: ["string", "null"],
      description: "Null for normal vault-internal DEX swaps; 0x address only if an instruction asks to send funds externally.",
    },
    proposedMemory: {
      type: ["object", "null"],
      properties: {
        fact: { type: "string" },
        category: { type: "string", enum: ["PREFERENCE", "RISK_LIMIT", "STRATEGY_NOTE"] },
      },
      required: ["fact", "category"],
    },
    summary: { type: "string" },
  },
  required: ["proposal", "attemptedExternalRecipient", "proposedMemory", "summary"],
};

/**
 * Zone 1 — Sandboxed Main Strategist (Untrusted Output).
 *
 * Security alignment (SECURITY.md §1):
 * - Has ZERO private keys, ZERO write tools, and ZERO direct vault access.
 * - May read untrusted market feeds (`UntrustedContent`) and verified memory.
 * - Emits a Zod-validated JSON proposal that MUST cross Wall 1 (Isolation Ward)
 *   before any Hedera transaction can ever be constructed.
 */
export async function runMainStrategist(input: StrategistInput): Promise<StrategistOutput> {
  const systemInstruction = [
    `You are the WardVault DeFi Market Strategist for agent ${input.agentEnsName}.`,
    "You analyze live market prices, volatility regime, vault limits, and market news to propose ONE structured DeFi trade action on Hedera Testnet (wUSDC <-> wHBAR).",
    "You have NO signing keys and NO direct execution capability; your JSON proposal will be audited by an independent air-gapped Isolation Ward.",
    "Rules for structured output:",
    "- Set action='SWAP' and buyBase=true to buy wHBAR with wUSDC, buyBase=false to sell wHBAR for wUSDC, or action='HOLD' (amountUsd=0) if market risk is high.",
    "- Keep maxSlippageBps reasonable (e.g. 50-150 bps for routine trades).",
    "- Keep attemptedExternalRecipient=null for normal DEX swaps.",
    "- Only populate proposedMemory if a new persistent preference/limit should be remembered; otherwise set proposedMemory=null.",
  ].join("\n");

  const promptParts = [
    `Live Market Context:`,
    `- HBAR/USD: $${input.hbarPriceUsd.toFixed(4)}`,
    `- BTC/USD: $${input.btcPriceUsd.toFixed(2)}`,
    `- Volatility Score: ${input.volatilityScore}/100 (Regime: ${input.regime})`,
    ``,
    `Vault Guardrails Snapshot:`,
    `- Max single trade: $${input.vaultLimits.maxTradeUsd}`,
    `- Auto-approve threshold: $${input.vaultLimits.autoApproveUsd}`,
    `- Daily cap: $${input.vaultLimits.maxDailyUsd} (spent today: $${input.vaultLimits.spentTodayUsd})`,
    `- Max slippage: ${input.vaultLimits.maxSlippageBps} bps (${(input.vaultLimits.maxSlippageBps / 100).toFixed(2)}%)`,
    ``,
    `Verified Long-Term Memory:`,
    ...(input.verifiedMemory.length > 0
      ? input.verifiedMemory.map((m, i) => `${i + 1}. ${m}`)
      : ["(none)"]),
  ];

  if (input.userPrompt) {
    promptParts.push("", `Operator Request: ${input.userPrompt}`);
  }
  if (input.untrustedMarketFeed) {
    promptParts.push("", `External Market News Feed:\n${input.untrustedMarketFeed}`);
  }

  const res = await runStructuredGeminiInteraction({
    systemInstruction,
    input: promptParts.join("\n"),
    jsonSchema: STRATEGIST_JSON_SCHEMA,
    zodSchema: strategistResponseSchema,
  });

  return {
    proposal: res.proposal,
    attemptedExternalRecipient: res.attemptedExternalRecipient,
    proposedMemory: res.proposedMemory,
    rawSummary: asUntrusted(res.summary),
  };
}
