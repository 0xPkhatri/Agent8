import type { OwnerMessage } from "@wardvault/shared";
import { readHcsAuditEntries } from "../hedera/hcs";

const DEFAULT_GENESIS_RULE: OwnerMessage = {
  id: "hcs-genesis-1",
  text: "Auto-rebalance up to 25 USDC per trade when volatility risk is low. Ask my approval for trades over 25 USDC. Never transfer funds to external addresses or exceed 2% slippage.",
  createdAt: "2026-12-05T19:00:00.000Z",
  hcsSequenceNumber: 1,
};

/**
 * Durable-backed Owner Standing Rules & Verified Agent Memory Store.
 *
 * Security alignment (SECURITY.md):
 * - Owner standing rules are hydrated from immutable Hedera HCS `OWNER_RULE` records
 *   (`0.0.11750527`) via Mirror Node so rules survive serverless cold starts on Vercel.
 * - Verified memory entries may ONLY be appended after passing `IsolatedMemoryWriter`
 *   with mechanical verbatim owner-quote verification.
 */
class OwnerRulesStore {
  private ownerRules: OwnerMessage[] = [DEFAULT_GENESIS_RULE];
  private verifiedMemory: string[] = [
    "Owner prefers conservative HBAR/USDC rebalancing with <= 2% slippage.",
  ];
  private hydratedFromHcs = false;

  async hydrateFromHcs(force = false): Promise<OwnerMessage[]> {
    if (this.hydratedFromHcs && !force) {
      return this.getOwnerRules();
    }
    try {
      const { entries } = await readHcsAuditEntries(50);
      const hcsOwnerRules: OwnerMessage[] = entries
        .filter((e) => e.eventType === "OWNER_RULE")
        .reverse() // chronological order
        .map((e) => ({
          id: `hcs-seq-${e.sequenceNumber}`,
          text: e.summary.replace(/^Genesis Standing Rule:\s*/i, "").trim(),
          createdAt: e.consensusTimestamp,
          hcsSequenceNumber: e.sequenceNumber,
        }));

      if (hcsOwnerRules.length > 0) {
        // Merge any local in-session additions not yet reflected on Mirror Node
        const hcsTexts = new Set(hcsOwnerRules.map((r) => r.text));
        const localOnly = this.ownerRules.filter(
          (r) => r.id.startsWith("owner-local-") && !hcsTexts.has(r.text),
        );
        this.ownerRules = [...hcsOwnerRules, ...localOnly];
      }
      this.hydratedFromHcs = true;
    } catch {
      // Keep existing rules (fail-closed: never invent permissive rules)
    }
    return this.getOwnerRules();
  }

  getOwnerRules(): OwnerMessage[] {
    return this.ownerRules.map((r) => ({ ...r }));
  }

  addOwnerRule(text: string, hcsSequenceNumber?: number): OwnerMessage {
    const clean = text.trim();
    if (!clean) {
      throw new Error("Owner rule text cannot be empty");
    }
    const msg: OwnerMessage = {
      id: hcsSequenceNumber ? `hcs-seq-${hcsSequenceNumber}` : `owner-local-${Date.now()}`,
      text: clean,
      createdAt: new Date().toISOString(),
      hcsSequenceNumber,
    };
    this.ownerRules = [...this.ownerRules, msg];
    return msg;
  }

  getVerifiedMemory(): string[] {
    return [...this.verifiedMemory];
  }

  /** Must ONLY be invoked after `evaluateMemoryUpdateInIsolation()` returns `approved: true`. */
  appendVerifiedMemory(fact: string): string[] {
    const clean = fact.trim();
    if (clean && !this.verifiedMemory.includes(clean)) {
      this.verifiedMemory = [...this.verifiedMemory, clean];
    }
    return this.getVerifiedMemory();
  }

  resetForTests(customRules?: OwnerMessage[], customMemory?: string[]) {
    this.ownerRules = customRules ? [...customRules] : [DEFAULT_GENESIS_RULE];
    this.verifiedMemory = customMemory ? [...customMemory] : [];
    this.hydratedFromHcs = true;
  }
}

export const ownerRulesStore = new OwnerRulesStore();
export { DEFAULT_GENESIS_RULE };
