import fs from "node:fs";
import path from "node:path";
import { ethers } from "hardhat";

const DEPLOYMENTS_PATH = path.resolve(__dirname, "../../config/deployments.json");

async function main() {
  const [owner, agent1] = await ethers.getSigners();
  if (!agent1) {
    throw new Error("Missing HEDERA_AGENT_PRIVATE_KEY signer in contracts/.env");
  }

  const deployments = JSON.parse(fs.readFileSync(DEPLOYMENTS_PATH, "utf-8"));
  const vaultAddr = deployments.hederaTestnet.wardVault.vaultAddress;
  if (!vaultAddr) {
    throw new Error("WardVault not yet deployed in config/deployments.json");
  }

  const vault = await ethers.getContractAt("WardVault", vaultAddr, owner);

  // Guardrails: maxTrade=$50, autoApprove=$25, maxDaily=$200, cooldown=10s, maxSlippage=200 bps (2%)
  console.log(`Configuring guardrails on WardVault (${vaultAddr})...`);
  const limitsTx = await vault.setLimits(
    ethers.parseUnits("50", 6),
    ethers.parseUnits("25", 6),
    ethers.parseUnits("200", 6),
    10,
    200,
  );
  await limitsTx.wait();
  console.log(`  setLimits tx: https://hashscan.io/testnet/transaction/${limitsTx.hash}`);

  console.log(`Registering Trader Agent-1 (${agent1.address})...`);
  const addTx = await vault.addAgent(agent1.address);
  await addTx.wait();
  console.log(`  addAgent tx : https://hashscan.io/testnet/transaction/${addTx.hash}`);

  const limits = await vault.getLimits();
  console.log("Verified live limits:", {
    maxTradeUsd: ethers.formatUnits(limits.maxTradeUsd, 6),
    autoApproveUsd: ethers.formatUnits(limits.autoApproveUsd, 6),
    maxDailyUsd: ethers.formatUnits(limits.maxDailyUsd, 6),
    cooldownSec: Number(limits.cooldownSec),
    maxSlippageBps: Number(limits.maxSlippageBps),
    paused: limits.paused,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
