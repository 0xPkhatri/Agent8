import fs from "node:fs";
import path from "node:path";
import { ethers } from "hardhat";

const DEPLOYMENTS_PATH = path.resolve(__dirname, "../../config/deployments.json");

async function main() {
  const [owner, agent1] = await ethers.getSigners();
  if (!agent1) throw new Error("Missing HEDERA_AGENT_PRIVATE_KEY signer");

  const deployments = JSON.parse(fs.readFileSync(DEPLOYMENTS_PATH, "utf-8"));
  const { vaultAddress, dexAddress } = deployments.hederaTestnet.wardVault;
  if (!vaultAddress || !dexAddress) throw new Error("Contracts not deployed");

  const dex = await ethers.getContractAt("WardAmmDex", dexAddress, owner);
  const vaultAsOwner = await ethers.getContractAt("WardVault", vaultAddress, owner);
  const vaultAsAgent = await ethers.getContractAt("WardVault", vaultAddress, agent1);

  const auditHash1 = ethers.keccak256(ethers.toUtf8Bytes("phase2-live-routine-trade"));
  const auditHash2 = ethers.keccak256(ethers.toUtf8Bytes("phase2-live-large-trade"));

  // 1. Allowed routine trade: $15 wUSDC -> wHBAR (<= $25 autoApproveUsd)
  const routineIn = ethers.parseUnits("15", 6);
  const routineOut = await dex.getAmountOut(true, routineIn);
  const routineMinOut = (routineOut * 9950n) / 10000n;

  console.log("1) Executing live allowed routine swap ($15 wUSDC -> wHBAR) as Agent-1...");
  const tx1 = await vaultAsAgent.executeTrade(
    true,
    routineIn,
    routineMinOut,
    auditHash1,
    "Phase 2 routine dip buy (<= $25)",
    { gasLimit: 400_000 },
  );
  await tx1.wait();
  console.log(`   ALLOWED SWAP TX: https://hashscan.io/testnet/transaction/${tx1.hash}`);

  // 2. Large trade Review-Before-Settle: $40 wUSDC -> wHBAR (> $25 autoApproveUsd, <= $50 maxTradeUsd)
  const largeIn = ethers.parseUnits("40", 6);
  const largeOut = await dex.getAmountOut(true, largeIn);
  const largeMinOut = (largeOut * 9950n) / 10000n;

  console.log("2) Proposing live large trade ($40 wUSDC -> wHBAR) as Agent-1...");
  const proposalId = await vaultAsOwner.nextProposalId();
  const tx2 = await vaultAsAgent.proposeTrade(
    true,
    largeIn,
    largeMinOut,
    auditHash2,
    "Phase 2 large rebalance (> $25, needs owner)",
    { gasLimit: 400_000 },
  );
  await tx2.wait();
  console.log(`   PROPOSE TX     : https://hashscan.io/testnet/transaction/${tx2.hash} (proposalId=${proposalId})`);

  console.log(`3) Approving & settling proposal #${proposalId} as Owner...`);
  const tx3 = await vaultAsOwner.approveProposal(proposalId, { gasLimit: 400_000 });
  await tx3.wait();
  console.log(`   APPROVED TX    : https://hashscan.io/testnet/transaction/${tx3.hash}`);

  const [nativeBal, baseBal, quoteBal] = await vaultAsOwner.getBalances();
  console.log("Updated Vault Balances:", {
    nativeHbar: ethers.formatEther(nativeBal),
    wHbar: ethers.formatUnits(baseBal, 8),
    wUsdc: ethers.formatUnits(quoteBal, 6),
    spentTodayUsd: ethers.formatUnits(await vaultAsOwner.getSpentTodayUsd(), 6),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
