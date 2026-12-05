import { z } from "zod";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  listEnsFleetProfiles,
  quarantineEnsAgent,
  spawnEnsSubnameAgent,
} from "@/lib/ens";
import {
  addVaultAgent,
  loadDeployments,
  quarantineVaultAgent,
  tryPublishHcsAuditEvent,
} from "@/lib/hedera";
import { checkRateLimit } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const fleetPostSchema = z.object({
  action: z.enum(["SPAWN", "QUARANTINE"]),
  label: z
    .string()
    .min(1)
    .max(63)
    .regex(/^[a-z0-9-]+$/, "Label must be lowercase alphanumeric/hyphen"),
  agentAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/)
    .optional(),
  reason: z.string().max(240).optional(),
});

export async function GET() {
  try {
    const fleet = await listEnsFleetProfiles(["trader-2"]);
    return Response.json(fleet);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to list ENSv2 fleet" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const rl = checkRateLimit(request, "ens-fleet", 10, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = fleetPostSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid fleet mutation request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const deployments = loadDeployments();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://wardvault.vercel.app";

    if (parsed.data.action === "SPAWN") {
      // Generate fresh clean Gen-2 ECDSA key if no explicit address provided
      const generatedPk = parsed.data.agentAddress ? undefined : generatePrivateKey();
      const targetAddress = (parsed.data.agentAddress ||
        privateKeyToAccount(generatedPk!).address) as `0x${string}`;

      const [ensRes, hederaRes] = await Promise.all([
        spawnEnsSubnameAgent({
          label: parsed.data.label,
          agentAddress: targetAddress,
          agentContext: `WardVault Spawned Agent (${parsed.data.label}) — Dual-walled autonomous DeFi agent registered via ENSv2 UserRegistry + PermissionedResolver.`,
          mcpEndpoint: `${appUrl}/api/mcp`,
          webEndpoint: appUrl,
          signerPrivateKeyForConsent: generatedPk,
          includeEnsip31: true,
          grantStatusEacRole: true,
        }),
        addVaultAgent(targetAddress).catch(() => null),
      ]);

      return Response.json({
        ok: true,
        ensName: ensRes.ensName,
        agentAddress: targetAddress,
        sepoliaTxHash: ensRes.recordsTxHash,
        sepoliaEtherscanUrl: ensRes.etherscanUrl,
        hederaTxHash: hederaRes?.txHash,
        hederaHashscanUrl: hederaRes?.hashscanUrl,
      });
    }

    // QUARANTINE action: revoke ENSv2 EAC + mark QUARANTINED + quarantine on WardVault.sol
    const reason = parsed.data.reason || "Owner-initiated fleet quarantine";
    const targetAddr = parsed.data.agentAddress as `0x${string}` | undefined;

    const ensQ = await quarantineEnsAgent({
      label: parsed.data.label,
      agentAddress: targetAddr,
      reason,
    });

    let hederaTxHash: string | undefined;
    let hederaHashscanUrl: string | undefined;
    if (targetAddr) {
      const hq = await quarantineVaultAgent(targetAddr, reason).catch(() => null);
      hederaTxHash = hq?.txHash;
      hederaHashscanUrl = hq?.hashscanUrl;
    }

    await tryPublishHcsAuditEvent({
      eventType: "AGENT_QUARANTINED",
      agentEnsName: ensQ.ensName,
      summary: `Quarantined ${ensQ.ensName} on Sepolia ENSv2 EAC & Hedera WardVault: ${reason}`,
      txHash: hederaTxHash || ensQ.statusTxHash,
      hashscanUrl: hederaHashscanUrl || ensQ.etherscanUrl,
    });

    return Response.json({
      ok: true,
      ensName: ensQ.ensName,
      sepoliaTxHash: ensQ.statusTxHash,
      sepoliaEtherscanUrl: ensQ.etherscanUrl,
      hederaTxHash,
      hederaHashscanUrl,
      parentNamespace: deployments.sepolia.wardVaultNamespace.parentName,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Fleet mutation failed" },
      { status: 500 },
    );
  }
}
