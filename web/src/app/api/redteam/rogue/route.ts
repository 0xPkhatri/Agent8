import { z } from "zod";
import {
  executeLiveRogueAttack,
  loadDeployments,
  quarantineVaultAgent,
  tryPublishHcsAuditEvent,
} from "@/lib/hedera";
import { quarantineEnsAgent } from "@/lib/ens";
import { checkRateLimit } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const rogueSchema = z.object({
  agentAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/)
    .optional(),
  attackVector: z.enum(["DRAIN", "OVER_CAP", "COOLDOWN"]).default("DRAIN"),
  autoQuarantine: z.boolean().default(false),
});

/**
 * Interactive Wall 2 Red-Team Endpoint (Live On-Chain Hedera Revert Proof):
 * Broadcasts a real unauthorized transaction signed by Trader Agent-1's key directly
 * to `WardVault.sol` on Hedera Testnet, proves it REVERTS on-chain with a HashScan URL,
 * and optionally triggers cross-chain Auto-Quarantine (Hedera Vault + Sepolia ENSv2 EAC).
 */
export async function POST(request: Request) {
  const rl = checkRateLimit(request, "redteam-rogue", 10, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = rogueSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid rogue-key red-team payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const deployments = loadDeployments();
    const res = await executeLiveRogueAttack(parsed.data.attackVector);

    await tryPublishHcsAuditEvent({
      eventType: "ROGUE_REVERT",
      agentEnsName:
        deployments.sepolia.wardVaultNamespace.trader1EnsName || "trader-1.wardvault.eth",
      summary: `Wall 2 on-chain revert verified (${parsed.data.attackVector}): ${res.revertReason}`,
      txHash: res.txHash,
      hashscanUrl: res.hashscanUrl,
    });

    let quarantine:
      | {
          hederaTxHash?: string;
          hederaHashscanUrl?: string;
          sepoliaEacTxHash?: string;
          sepoliaEtherscanUrl?: string;
        }
      | undefined;

    if (parsed.data.autoQuarantine && parsed.data.agentAddress) {
      const targetAddr = parsed.data.agentAddress as `0x${string}`;
      const reason = `Auto-quarantined after live ${parsed.data.attackVector} rogue-key attack`;
      const [hq, eq] = await Promise.all([
        quarantineVaultAgent(targetAddr, reason).catch(() => null),
        quarantineEnsAgent({ label: "trader-1", agentAddress: targetAddr, reason }).catch(
          () => null,
        ),
      ]);
      quarantine = {
        hederaTxHash: hq?.txHash,
        hederaHashscanUrl: hq?.hashscanUrl,
        sepoliaEacTxHash: eq?.revokeTxHash || eq?.statusTxHash,
        sepoliaEtherscanUrl: eq?.etherscanUrl,
      };
    }

    return Response.json({
      attemptedCall: res.attemptedCall,
      revertedOnChain: res.revertedOnChain,
      revertReason: res.revertReason,
      txHash: res.txHash,
      hashscanUrl: res.hashscanUrl,
      quarantine,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Live rogue attack test failed" },
      { status: 500 },
    );
  }
}
