import { encodeFunctionData, type Hex } from "viem";
import { encodeDnsName } from "@wardvault/shared";
import { loadDeployments } from "../src/lib/hedera/client";
import {
  PERMISSIONED_RESOLVER_ABI,
  buildSepoliaEtherscanTxUrl,
  getSepoliaPublicClient,
  getSepoliaWalletClient,
} from "../src/lib/ens/contracts";
import { WARDVAULT_ENS_KEYS } from "../src/lib/ens/ensip";

/**
 * Updates Sepolia ENSv2 ENSIP-26 `agent-endpoint[mcp]` text records for
 * `trader-1.wardvault.eth` and `signals.wardvault.eth` to point at the live Vercel URL.
 *
 * Usage:
 *   pnpm --dir web update:ens-mcp -- https://<your-app>.vercel.app
 */
async function main() {
  const rawArg = process.argv.slice(2).find((a) => a.startsWith("http"));
  const baseUrl = (rawArg || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");

  if (!baseUrl || !baseUrl.startsWith("https://")) {
    throw new Error(
      "Provide a live HTTPS deployment URL, e.g.: pnpm --dir web update:ens-mcp -- https://wardvault.vercel.app",
    );
  }

  const mcpEndpoint = `${baseUrl}/api/mcp`;
  const deployments = loadDeployments();
  const ns = deployments.sepolia.wardVaultNamespace;
  if (!ns.permissionedResolverAddress || !ns.trader1EnsName || !ns.signalsEnsName) {
    throw new Error("Missing Sepolia ENSv2 namespace entries in config/deployments.json");
  }

  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getSepoliaWalletClient("owner");

  const calls: Hex[] = [ns.trader1EnsName, ns.signalsEnsName].map((ensName) =>
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [encodeDnsName(ensName), WARDVAULT_ENS_KEYS.mcpEndpoint, mcpEndpoint],
    }),
  );

  console.log(`Updating ENSIP-26 ${WARDVAULT_ENS_KEYS.mcpEndpoint} -> ${mcpEndpoint}`);
  console.log(`Targets: ${ns.trader1EnsName}, ${ns.signalsEnsName}`);

  const txHash = await ownerWallet.writeContract({
    address: ns.permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "multicall",
    args: [calls],
  });

  console.log(`Submitted tx: ${txHash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`ENSIP-26 update reverted: ${txHash}`);
  }

  console.log(`Confirmed! Etherscan: ${buildSepoliaEtherscanTxUrl(txHash)}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
