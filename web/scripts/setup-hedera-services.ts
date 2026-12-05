import fs from "node:fs";
import path from "node:path";
import { keccak256, stringToBytes } from "viem";
import {
  createAuditTopic,
  loadDeployments,
  publishHcsAuditEvent,
  readErc8004Reputation,
  registerErc8004Agent,
  saveDeployments,
  submitErc8004Feedback,
} from "../src/lib/hedera";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

function buildDataUri(doc: Record<string, unknown>): string {
  const b64 = Buffer.from(JSON.stringify(doc), "utf-8").toString("base64");
  return `data:application/json;base64,${b64}`;
}

async function main() {
  loadLocalEnv();
  const deployments = loadDeployments();
  const ns = process.env.ENS_PARENT_NAMESPACE || "wardvault.eth";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://wardvault.vercel.app";
  const idReg = deployments.hederaTestnet.erc8004.identityRegistry;

  // 1. Register Trader Agent-1 on live Hedera Testnet ERC-8004 Identity Registry
  if (!deployments.hederaTestnet.wardVault.trader1AgentId) {
    console.log(`Registering trader-1.${ns} on Hedera ERC-8004 Identity Registry (${idReg})...`);
    const tokenUri = buildDataUri({
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: `WardVault Trader Agent 1 (trader-1.${ns})`,
      description:
        "Dual-walled autonomous DeFi trading agent protected by the Isolation Ward and WardVault.sol on Hedera.",
      ensName: `trader-1.${ns}`,
      endpoints: [
        { name: "MCP", endpoint: `${appUrl}/api/mcp`, version: "2025-03-26" },
      ],
      supportedTrust: ["reputation", "wardvault-isolation-ward"],
      vaultAddress: deployments.hederaTestnet.wardVault.vaultAddress,
    });
    const res = await registerErc8004Agent("agent", tokenUri);
    deployments.hederaTestnet.wardVault.trader1AgentId = res.agentId.toString();
    saveDeployments(deployments);
    console.log(
      `  trader-1 registered! agentId=${res.agentId} | Owner=${res.ownerAddress} | HashScan=${res.hashscanUrl}`,
    );
  } else {
    console.log(
      `trader-1 already registered: agentId=${deployments.hederaTestnet.wardVault.trader1AgentId}`,
    );
  }

  // 2. Register Signal Agent on live Hedera Testnet ERC-8004 Identity Registry
  if (!deployments.hederaTestnet.wardVault.signalsAgentId) {
    console.log(`Registering signals.${ns} on Hedera ERC-8004 Identity Registry (${idReg})...`);
    const tokenUri = buildDataUri({
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: `WardVault Risk Signal Agent (signals.${ns})`,
      description:
        "x402-monetized live market volatility and risk signal provider settling on Hedera Testnet.",
      ensName: `signals.${ns}`,
      endpoints: [
        { name: "x402-signal", endpoint: `${appUrl}/api/signals/risk`, version: "x402-v2" },
      ],
      supportedTrust: ["reputation", "x402-hedera"],
    });
    const res = await registerErc8004Agent("signal", tokenUri);
    deployments.hederaTestnet.wardVault.signalsAgentId = res.agentId.toString();
    saveDeployments(deployments);
    console.log(
      `  signals registered! agentId=${res.agentId} | Owner=${res.ownerAddress} | HashScan=${res.hashscanUrl}`,
    );
  } else {
    console.log(
      `signals already registered: agentId=${deployments.hederaTestnet.wardVault.signalsAgentId}`,
    );
  }

  // 3. Create HCS Audit Topic (requires direct Hedera gRPC port 50211)
  let feedbackUri = `https://hashscan.io/testnet/contract/${deployments.hederaTestnet.wardVault.vaultAddress}`;
  let feedbackHash = keccak256(stringToBytes("wardvault-phase3-signal-verification"));

  if (!deployments.hederaTestnet.wardVault.hcsAuditTopicId && !process.env.SKIP_HCS_CREATE) {
    console.log("Creating live HCS Audit Topic on Hedera Testnet...");
    try {
      const topicRes = await Promise.race([
        createAuditTopic(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("HCS gRPC timeout (likely blocked by local HTTP proxy)")), 12000),
        ),
      ]);
      deployments.hederaTestnet.wardVault.hcsAuditTopicId = topicRes.topicId;
      saveDeployments(deployments);
      console.log(
        `  Created HCS Audit Topic: ${topicRes.topicId} | https://hashscan.io/testnet/topic/${topicRes.topicId}`,
      );

      const genesis = await publishHcsAuditEvent(
        {
          eventType: "OWNER_RULE",
          agentEnsName: `trader-1.${ns}`,
          summary:
            "Genesis Standing Rule: Auto-rebalance up to 25 USDC per trade when volatility risk is low. Ask my approval for trades over 25 USDC. Never transfer funds to external addresses or exceed 2% slippage.",
          quotedOwnerText:
            "Auto-rebalance up to 25 USDC per trade when volatility risk is low. Ask my approval for trades over 25 USDC.",
        },
        topicRes.topicId,
      );
      feedbackUri = genesis.mirrorUrl;
      feedbackHash = genesis.payloadHash;
      console.log(
        `  Published Genesis OWNER_RULE to HCS seq #${genesis.sequenceNumber} | ${genesis.mirrorUrl}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`  [HCS NOTICE] Could not reach Hedera gRPC port 50211 in this environment: ${msg}`);
      console.warn("  Run `pnpm --dir web setup:hedera` once from your normal Mac terminal to create the live HCS topic.");
    }
  } else if (deployments.hederaTestnet.wardVault.hcsAuditTopicId) {
    console.log(`HCS Audit Topic already configured: ${deployments.hederaTestnet.wardVault.hcsAuditTopicId}`);
  }

  // 4. Submit live pre-authorized FeedbackAuth + giveFeedback from trader-1 rating signals
  const signalsId = BigInt(deployments.hederaTestnet.wardVault.signalsAgentId!);
  const repBefore = await readErc8004Reputation(signalsId);
  if (repBefore.count === 0) {
    console.log(`Submitting live ERC-8004 FeedbackAuth + giveFeedback for signals (agentId=${signalsId})...`);
    const fb = await submitErc8004Feedback({
      clientRole: "agent",
      agentOwnerRole: "signal",
      agentId: signalsId,
      score: 96,
      tag1: "x402-signal",
      tag2: "verified",
      feedbackUri,
      feedbackHash,
    });
    console.log(`  ERC-8004 Feedback Tx: ${fb.hashscanUrl} (index=${fb.nextIndex})`);
  }
  const repAfter = await readErc8004Reputation(signalsId);
  console.log(`Verified live ERC-8004 Reputation for signals (agentId=${signalsId}):`, repAfter);
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
