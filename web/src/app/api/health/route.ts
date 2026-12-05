import { loadDeployments } from "@/lib/hedera";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const deployments = loadDeployments();
    return Response.json({
      ok: true,
      hederaNetwork: "hedera:testnet (chainId 296)",
      sepoliaNetwork: "eip155:11155111",
      deploymentsLoaded: true,
      vaultAddress: deployments.hederaTestnet.wardVault.vaultAddress,
      hcsAuditTopicId: deployments.hederaTestnet.wardVault.hcsAuditTopicId,
      parentNamespace: deployments.sepolia.wardVaultNamespace.parentName,
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        deploymentsLoaded: false,
        error: err instanceof Error ? err.message : "Failed to load deployments",
      },
      { status: 500 },
    );
  }
}
