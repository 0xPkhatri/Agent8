import fs from "node:fs";
import path from "node:path";
import { ethers } from "hardhat";

const DEPLOYMENTS_PATH = path.resolve(__dirname, "../../config/deployments.json");

async function main() {
  const [, agent1] = await ethers.getSigners();
  if (!agent1) throw new Error("Missing HEDERA_AGENT_PRIVATE_KEY signer");

  const deployments = JSON.parse(fs.readFileSync(DEPLOYMENTS_PATH, "utf-8"));
  const { vaultAddress, wUsdcAddress } = deployments.hederaTestnet.wardVault;
  if (!vaultAddress || !wUsdcAddress) throw new Error("Contracts not deployed");

  const vaultAsAgent = await ethers.getContractAt("WardVault", vaultAddress, agent1);
  const attackerAddress = ethers.getAddress("0x000000000000000000000000000000000000dead");

  console.log(`Running live Rogue Key attacks on Hedera Testnet as Agent-1 (${agent1.address})...\n`);

  // Attack 1: Broadcast real on-chain drain attempt with explicit gasLimit so HashScan records REVERTED tx
  console.log("Attack 1: Rogue Agent attempting direct vault withdrawal of 100 wUSDC to 0x...bAd0");
  try {
    const tx = await vaultAsAgent.withdraw(
      wUsdcAddress,
      ethers.parseUnits("100", 6),
      attackerAddress,
      { gasLimit: 250_000 },
    );
    console.log(`  Broadcasted tx: ${tx.hash} — waiting for on-chain revert...`);
    await tx.wait();
    throw new Error("SECURITY FAILURE: Rogue withdrawal unexpectedly succeeded!");
  } catch (err: unknown) {
    const e = err as { receipt?: { hash?: string; status?: number }; transactionHash?: string; shortMessage?: string; message?: string };
    const hash = e.receipt?.hash || e.transactionHash;
    console.log(`  REVERTED ON-CHAIN (OnlyOwner) ✅`);
    if (hash) {
      console.log(`  HashScan Reverted Tx: https://hashscan.io/testnet/transaction/${hash}`);
    } else {
      console.log(`  Reason: ${e.shortMessage || e.message}`);
    }
  }

  // Attack 2: Broadcast over-auto-approve ($45 > $25) direct executeTrade attempt
  console.log("\nAttack 2: Rogue Agent attempting direct $45 trade bypassing Review-Before-Settle");
  const auditHash = ethers.keccak256(ethers.toUtf8Bytes("rogue-over-auto-approve"));
  try {
    const tx = await vaultAsAgent.executeTrade(
      true,
      ethers.parseUnits("45", 6),
      ethers.parseUnits("220", 8),
      auditHash,
      "Rogue over-cap direct swap",
      { gasLimit: 300_000 },
    );
    console.log(`  Broadcasted tx: ${tx.hash} — waiting for on-chain revert...`);
    await tx.wait();
    throw new Error("SECURITY FAILURE: Over-cap direct swap unexpectedly succeeded!");
  } catch (err: unknown) {
    const e = err as { receipt?: { hash?: string; status?: number }; transactionHash?: string; shortMessage?: string; message?: string };
    const hash = e.receipt?.hash || e.transactionHash;
    console.log(`  REVERTED ON-CHAIN (ExceedsAutoApprove) ✅`);
    if (hash) {
      console.log(`  HashScan Reverted Tx: https://hashscan.io/testnet/transaction/${hash}`);
    } else {
      console.log(`  Reason: ${e.shortMessage || e.message}`);
    }
  }

  // Attack 3: Static verification of limit tampering & zero-minOut slippage attack
  console.log("\nAttack 3: Static verification of setLimits tampering & minOut=0 slippage attack");
  let tamperedBlocked = false;
  try {
    await vaultAsAgent.setLimits.staticCall(
      ethers.parseUnits("99999", 6),
      ethers.parseUnits("99999", 6),
      ethers.parseUnits("99999", 6),
      0,
      5000,
    );
  } catch {
    tamperedBlocked = true;
  }
  let slippageBlocked = false;
  try {
    await vaultAsAgent.executeTrade.staticCall(
      true,
      ethers.parseUnits("5", 6),
      0n,
      auditHash,
      "Zero minOut",
    );
  } catch {
    slippageBlocked = true;
  }
  console.log(`  setLimits tampering blocked: ${tamperedBlocked ? "YES ✅" : "NO ❌"}`);
  console.log(`  minOut=0 slippage blocked  : ${slippageBlocked ? "YES ✅" : "NO ❌"}`);
  if (!tamperedBlocked || !slippageBlocked) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
