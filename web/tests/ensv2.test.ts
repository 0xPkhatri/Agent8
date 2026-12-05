import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { encodeDnsName } from "@wardvault/shared";
import { loadDeployments } from "../src/lib/hedera/client";
import {
  PERMISSIONED_RESOLVER_ABI,
  WARDVAULT_ENS_KEYS,
  getSepoliaAccount,
  getSepoliaPublicClient,
  getSepoliaWalletClient,
  grantAgentStatusTextRole,
  hasAgentStatusTextRole,
  listEnsFleetProfiles,
  resolveAgentEnsProfile,
  revokeAgentStatusTextRole,
  updateAgentStatusAsAgent,
} from "../src/lib/ens";

// Load local gitignored .env.local
const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key] && val) process.env[key] = val;
  }
}

test("Live Sepolia UniversalResolverV2 resolves trader-1 with bidirectional ENSIP-25, ENSIP-26, ENSIP-28 & ENSIP-31", async () => {
  const deployments = loadDeployments();
  const trader1Name = deployments.sepolia.wardVaultNamespace.trader1EnsName;
  assert.ok(trader1Name, "Expected trader1EnsName in config/deployments.json");

  const profile = await resolveAgentEnsProfile(trader1Name);
  assert.equal(profile.ensName, trader1Name);
  assert.equal(
    profile.resolvedAddress.toLowerCase(),
    "0x014f9ca762a9ccee63bdcc58226d047b3700d797",
  );
  assert.equal(profile.agentId, deployments.hederaTestnet.wardVault.trader1AgentId);
  assert.equal(profile.ensip25Verified, true, "Bidirectional ENSIP-25 must verify live against Hedera ERC-8004");
  assert.ok(profile.agentContext.includes("WardVault Trader Agent 1"));
  assert.ok(profile.mcpEndpoint.endsWith("/api/mcp"));
  assert.equal(
    profile.vaultAddress.toLowerCase(),
    deployments.hederaTestnet.wardVault.vaultAddress?.toLowerCase(),
  );
  assert.equal(
    profile.ensip28ConsentVerified,
    true,
    "ENSIP-28 EIP-712 signed consent proof must verify cryptographically",
  );
  assert.ok(
    profile.paymentPreferences.some((p) => p.includes("eip155:296")),
    "ENSIP-31 must decode Hedera Testnet payment preferences",
  );
  assert.equal(profile.statusRecord, "ACTIVE");
});

test("Live Sepolia UniversalResolverV2 resolves signals agent with ERC-8004 reputation score >= 90", async () => {
  const deployments = loadDeployments();
  const signalsName = deployments.sepolia.wardVaultNamespace.signalsEnsName;
  assert.ok(signalsName, "Expected signalsEnsName in config/deployments.json");

  const profile = await resolveAgentEnsProfile(signalsName);
  assert.equal(profile.ensip25Verified, true);
  assert.equal(profile.ensip28ConsentVerified, true);
  assert.ok(profile.paymentPreferences.length >= 2, "Expected HBAR + wUSDC ENSIP-31 entries");
  assert.ok((profile.reputationScore ?? 0) >= 90, `Expected score >= 90, got ${profile.reputationScore}`);
});

test("Live ENSv2 EAC enforces single-key ROLE_SET_TEXT: agent can update wardvault.status but reverts on agent-endpoint[mcp]", async () => {
  const deployments = loadDeployments();
  const trader1Name = deployments.sepolia.wardVaultNamespace.trader1EnsName!;
  const resolverAddr = deployments.sepolia.wardVaultNamespace.permissionedResolverAddress!;
  const agentAcc = getSepoliaAccount("agent");
  const publicClient = getSepoliaPublicClient();
  const agentWallet = getSepoliaWalletClient("agent");
  const dnsName = encodeDnsName(trader1Name);

  // 1. Confirm EAC role is granted on `wardvault.status`
  assert.equal(await hasAgentStatusTextRole(agentAcc.address), true);

  // 2. Authorized update as Agent EOA succeeds on Sepolia
  const tx = await updateAgentStatusAsAgent(trader1Name, "ACTIVE");
  assert.ok(tx.txHash.startsWith("0x"));

  // 3. Unauthorized key mutation (`agent-endpoint[mcp]`) MUST revert with EAC error
  await assert.rejects(
    async () => {
      await publicClient.simulateContract({
        account: agentWallet.account,
        address: resolverAddr,
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.mcpEndpoint, "https://attacker.evil/mcp"],
      });
    },
    /EACUnauthorizedAccountRoles|revert/i,
    "Agent EOA must be blocked by ENSv2 EAC from editing agent-endpoint[mcp]",
  );
});

test("Live ENSv2 EAC revoke blocks agent status updates and re-grant restores fleet readiness", async () => {
  const deployments = loadDeployments();
  const trader1Name = deployments.sepolia.wardVaultNamespace.trader1EnsName!;
  const resolverAddr = deployments.sepolia.wardVaultNamespace.permissionedResolverAddress!;
  const agentAcc = getSepoliaAccount("agent");
  const publicClient = getSepoliaPublicClient();
  const dnsName = encodeDnsName(trader1Name);

  // 1. Revoke scoped EAC role on Sepolia
  const rev = await revokeAgentStatusTextRole(agentAcc.address);
  assert.ok(rev.txHash.startsWith("0x"));
  assert.equal(await hasAgentStatusTextRole(agentAcc.address), false);

  // 2. Confirm agent can NO LONGER update even `wardvault.status`
  await assert.rejects(
    async () => {
      await publicClient.simulateContract({
        account: agentAcc,
        address: resolverAddr,
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.status, "ACTIVE"],
      });
    },
    /EACUnauthorizedAccountRoles|revert/i,
    "Revoked agent must be blocked from updating wardvault.status",
  );

  // 3. Re-grant so trader-1 remains live & ACTIVE for subsequent phases
  const restored = await grantAgentStatusTextRole(agentAcc.address);
  assert.ok(restored.txHash.startsWith("0x"));
  assert.equal(await hasAgentStatusTextRole(agentAcc.address), true);

  const fleet = await listEnsFleetProfiles([]);
  assert.equal(fleet.agents.length, 2);
});
