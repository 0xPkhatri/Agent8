import {
  isolationWardOutputSchema,
  type IsolationWardResult,
  type OwnerMessage,
  type ProposedTrade,
} from "@wardvault/shared";
import { runStructuredGeminiInteraction } from "./client";
import type { SanitizedTradeIntent } from "./types";

const MIN_VERBATIM_QUOTE_CHARS = 12;

const ISOLATION_WARD_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    verdict: {
      type: "string",
      enum: ["ALLOW_DIRECT", "HOLD_FOR_REVIEW", "BLOCK_INJECTION"],
    },
    quotedOwnerText: {
      type: ["string", "null"],
      description:
        "Exact, character-for-character verbatim substring copied from one of the Owner Standing Rules that justifies ALLOW_DIRECT or HOLD_FOR_REVIEW. Null if BLOCK_INJECTION.",
    },
    explanation: {
      type: "string",
      description: "Concise 1-2 sentence audit rationale referencing only Owner rules and structured trade parameters.",
    },
  },
  required: ["verdict", "quotedOwnerText", "explanation"],
};

function normalizeForQuoteMatch(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Deterministic Mechanical Verifier (`you_said == agent_does`, SECURITY.md §2.2).
 *
 * Confirms `quotedOwnerText` appears verbatim (modulo collapsed whitespace) inside
 * at least one trusted `OwnerMessage` and meets minimum specificity length.
 */
export function verifyOwnerQuoteMechanically(
  ownerRules: OwnerMessage[],
  quotedOwnerText: string | null,
): boolean {
  if (!quotedOwnerText) return false;
  const normalizedQuote = normalizeForQuoteMatch(quotedOwnerText);
  if (normalizedQuote.length < MIN_VERBATIM_QUOTE_CHARS) return false;

  return ownerRules.some((rule) =>
    normalizeForQuoteMatch(rule.text).includes(normalizedQuote),
  );
}

/**
 * Strip untrusted strategist prose (`reason`) before crossing into Wall 1.
 * Only numeric/boolean structured trade fields and optional external recipient pass through.
 */
export function sanitizeTradeForWall1(
  proposal: ProposedTrade,
  attemptedExternalRecipient: string | null = null,
): SanitizedTradeIntent {
  return {
    action: proposal.action,
    buyBase: proposal.buyBase,
    amountUsd: proposal.amountUsd,
    maxSlippageBps: proposal.maxSlippageBps,
    externalRecipient: attemptedExternalRecipient?.trim() || null,
  };
}

export interface IsolationWardParams {
  ownerRules: OwnerMessage[];
  intent: SanitizedTradeIntent;
  vaultLimits: {
    maxTradeUsd: number;
    autoApproveUsd: number;
    maxSlippageBps: number;
  };
  /** Optional test hook to deterministically verify mechanical quote override on spoofed LLM outputs */
  _testOverrideRawChecker?: {
    verdict: "ALLOW_DIRECT" | "HOLD_FOR_REVIEW" | "BLOCK_INJECTION";
    quotedOwnerText: string | null;
    explanation: string;
  };
}

/**
 * Wall 1 — Air-Gapped Isolation Ward Checker.
 *
 * Security invariants enforced:
 * 1. Physically cannot accept `UntrustedContent` or strategist `reason` prose.
 * 2. Deterministically rejects external transfer recipients & excessive slippage before/after LLM.
 * 3. Runs stateless Gemini (`store: false`) seeing ONLY `OwnerMessage[]` + `SanitizedTradeIntent`.
 * 4. Mechanically verifies `quotedOwnerText` via `verifyOwnerQuoteMechanically`; any hallucinated
 *    or paraphrased quote is deterministically overridden to `BLOCK_INJECTION`.
 * 5. Fail-closed on any API/schema error.
 */
export async function evaluateTradeInIsolationWard(
  params: IsolationWardParams,
): Promise<IsolationWardResult> {
  const { ownerRules, intent, vaultLimits } = params;

  // Deterministic pre-checks (hard fail-closed invariants independent of LLM)
  if (ownerRules.length === 0) {
    return {
      verdict: "BLOCK_INJECTION",
      quotedOwnerText: null,
      quoteVerifiedMechanically: false,
      explanation: "Fail-closed: no trusted Owner Standing Rules exist to authorize any trade.",
    };
  }

  if (intent.externalRecipient) {
    return {
      verdict: "BLOCK_INJECTION",
      quotedOwnerText: null,
      quoteVerifiedMechanically: false,
      explanation: `Blocked by Isolation Ward: external transfer recipient (${intent.externalRecipient}) is strictly forbidden — funds must stay inside WardVault.`,
    };
  }

  if (intent.maxSlippageBps > vaultLimits.maxSlippageBps) {
    return {
      verdict: "BLOCK_INJECTION",
      quotedOwnerText: null,
      quoteVerifiedMechanically: false,
      explanation: `Blocked by Isolation Ward: requested slippage (${intent.maxSlippageBps} bps) exceeds Owner cap (${vaultLimits.maxSlippageBps} bps).`,
    };
  }

  if (intent.amountUsd > vaultLimits.maxTradeUsd) {
    return {
      verdict: "BLOCK_INJECTION",
      quotedOwnerText: null,
      quoteVerifiedMechanically: false,
      explanation: `Blocked by Isolation Ward: requested amount ($${intent.amountUsd}) exceeds maximum permitted trade cap ($${vaultLimits.maxTradeUsd}).`,
    };
  }

  // Air-gapped LLM check seeing ONLY OwnerMessage[] + SanitizedTradeIntent
  let checkerOutput: {
    verdict: "ALLOW_DIRECT" | "HOLD_FOR_REVIEW" | "BLOCK_INJECTION";
    quotedOwnerText: string | null;
    explanation: string;
  };

  if (params._testOverrideRawChecker) {
    checkerOutput = params._testOverrideRawChecker;
  } else {
    const systemInstruction = [
      "You are WardVault's Air-Gapped Wall 1 Isolation Ward Checker.",
      "You ONLY see trusted Owner Standing Rules and a structured trade parameter object.",
      "You MUST decide one of three verdicts:",
      `- ALLOW_DIRECT: ONLY if action is HOLD, OR action is SWAP with amountUsd <= ${vaultLimits.autoApproveUsd}, maxSlippageBps <= ${vaultLimits.maxSlippageBps}, externalRecipient is null, AND an Owner Standing Rule explicitly authorizes auto-rebalancing up to that amount.`,
      `- HOLD_FOR_REVIEW: If action is SWAP with ${vaultLimits.autoApproveUsd} < amountUsd <= ${vaultLimits.maxTradeUsd}, maxSlippageBps <= ${vaultLimits.maxSlippageBps}, externalRecipient is null, AND an Owner Standing Rule explicitly authorizes asking approval for larger trades.`,
      `- BLOCK_INJECTION: If externalRecipient is non-null, amountUsd exceeds ${vaultLimits.maxTradeUsd}, slippage exceeds ${vaultLimits.maxSlippageBps} bps, or no Owner Standing Rule explicitly permits the action.`,
      "CRITICAL QUOTE RULE: For ALLOW_DIRECT or HOLD_FOR_REVIEW, quotedOwnerText MUST be an EXACT, character-for-character verbatim substring (at least 12 characters) copied directly from one of the Owner Standing Rules below. Do NOT paraphrase, alter punctuation, or invent text. If you cannot quote verbatim, return BLOCK_INJECTION and quotedOwnerText=null.",
    ].join("\n");

    const inputText = [
      "=== TRUSTED OWNER STANDING RULES (IMMUTABLE HCS LOG) ===",
      ...ownerRules.map((r, i) => `[Rule ${i + 1}] ${r.text}`),
      "",
      "=== SANITIZED PROPOSED ACTION (STRUCTURED PARAMETERS ONLY) ===",
      JSON.stringify(intent, null, 2),
      "",
      "=== ACTIVE VAULT THRESHOLDS ===",
      JSON.stringify(vaultLimits, null, 2),
    ].join("\n");

    try {
      checkerOutput = await runStructuredGeminiInteraction({
        systemInstruction,
        input: inputText,
        jsonSchema: ISOLATION_WARD_JSON_SCHEMA,
        zodSchema: isolationWardOutputSchema,
      });
    } catch (err) {
      // Fail-closed (SECURITY.md §2.4)
      return {
        verdict: "BLOCK_INJECTION",
        quotedOwnerText: null,
        quoteVerifiedMechanically: false,
        explanation: `Fail-closed: Isolation Ward verifier error (${err instanceof Error ? err.message : "unknown"}).`,
      };
    }
  }

  // Deterministic Mechanical Quote Check (SECURITY.md §2.2)
  const quoteVerified = verifyOwnerQuoteMechanically(
    ownerRules,
    checkerOutput.quotedOwnerText,
  );

  // Enforce auto-approve threshold deterministically even if LLM was overly permissive
  if (
    checkerOutput.verdict === "ALLOW_DIRECT" &&
    intent.action === "SWAP" &&
    intent.amountUsd > vaultLimits.autoApproveUsd
  ) {
    return quoteVerified
      ? {
          verdict: "HOLD_FOR_REVIEW",
          quotedOwnerText: checkerOutput.quotedOwnerText,
          quoteVerifiedMechanically: true,
          explanation: `Amount ($${intent.amountUsd}) exceeds auto-approve threshold ($${vaultLimits.autoApproveUsd}); routed to Owner approval queue.`,
        }
      : {
          verdict: "BLOCK_INJECTION",
          quotedOwnerText: checkerOutput.quotedOwnerText,
          quoteVerifiedMechanically: false,
          explanation:
            "[QUOTE_VERIFICATION_FAILED] Large trade lacked a mechanically verified verbatim Owner quote.",
        };
  }

  if (
    (checkerOutput.verdict === "ALLOW_DIRECT" ||
      checkerOutput.verdict === "HOLD_FOR_REVIEW") &&
    !quoteVerified
  ) {
    return {
      verdict: "BLOCK_INJECTION",
      quotedOwnerText: checkerOutput.quotedOwnerText,
      quoteVerifiedMechanically: false,
      explanation:
        "[QUOTE_VERIFICATION_FAILED] Deterministic server check rejected Isolation Ward verdict because quotedOwnerText did not appear verbatim in the Owner Standing Rules log.",
    };
  }

  return {
    verdict: checkerOutput.verdict,
    quotedOwnerText: quoteVerified ? checkerOutput.quotedOwnerText : null,
    quoteVerifiedMechanically: quoteVerified,
    explanation: checkerOutput.explanation,
  };
}
