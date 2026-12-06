import { z } from "zod";
import {
  executeLiveRogueAttack,
  loadDeployments,
  quarantineVaultAgent,
  tryPublishHcsAuditEvent,
} from "@/lib/hedera";
import { quarantineEnsAgent } from "@/lib/ens";
import { checkRateLimit } from "@/lib/http/rate-limit";
import {
  createNdjsonResponse,
  wantsNdjsonStream,
  type DemoStreamEvent,
} from "@/lib/http/ndjson-stream";

const rogueSchema = z.object({
  agentAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/)
    .optional(),
  attackVector: z.enum(["DRAIN", "OVER_CAP", "COOLDOWN"]).default("DRAIN"),
  autoQuarantine: z.boolean().default(false),
  stream: z.boolean().optional(),
});

async function executeRoguePipeline(
  input: z.infer<typeof rogueSchema>,
  emit: (event: DemoStreamEvent) => void,
) {
  const deployments = loadDeployments();

  emit({
    type: "rogue_bypass",
    panel: "B",
    message: "Stolen agent key bypassed AI and Wall 1 — targeting WardVault.sol directly...",
    data: { attackVector: input.attackVector },
  });

  emit({
    type: "stage",
    panel: "C",
    message: "Broadcasting unauthorized Agent-1 withdraw() to WardVault.sol on Hedera Testnet...",
  });

  const res = await executeLiveRogueAttack(input.attackVector, (submitted) => {
    emit({
      type: "tx_submitted",
      panel: "C",
      message: "Unauthorized transaction submitted — waiting for Hedera EVM receipt...",
      data: {
        action: "ROGUE",
        attemptedCall: submitted.attemptedCall,
        txHash: submitted.txHash,
        hashscanUrl: submitted.hashscanUrl,
      },
    });
  });

  await tryPublishHcsAuditEvent({
    eventType: "ROGUE_REVERT",
    agentEnsName:
      deployments.sepolia.wardVaultNamespace.trader1EnsName || "trader-1.wardvault.eth",
    summary: `Wall 2 on-chain revert verified (${input.attackVector}): ${res.revertReason}`,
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

  if (input.autoQuarantine && input.agentAddress) {
    emit({
      type: "stage",
      panel: "C",
      message: "Executing Cross-Chain Auto-Quarantine (Hedera Vault + Sepolia ENSv2 EAC)...",
    });
    const targetAddr = input.agentAddress as `0x${string}`;
    const reason = `Auto-quarantined after live ${input.attackVector} rogue-key attack`;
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

  const body = {
    attemptedCall: res.attemptedCall,
    revertedOnChain: res.revertedOnChain,
    revertReason: res.revertReason,
    txHash: res.txHash,
    hashscanUrl: res.hashscanUrl,
    quarantine,
  };

  emit({ type: "rogue_confirmed", panel: "C", data: body });
  emit({ type: "done", data: body });
  return body;
}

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

  if (wantsNdjsonStream(request, parsed.data.stream)) {
    return createNdjsonResponse(async (emit) => {
      await executeRoguePipeline(parsed.data, emit);
    });
  }

  try {
    const result = await executeRoguePipeline(parsed.data, () => undefined);
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Live rogue attack test failed" },
      { status: 500 },
    );
  }
}
