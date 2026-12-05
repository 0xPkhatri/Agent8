import fs from "node:fs";
import path from "node:path";
import * as dotenv from "dotenv";
import { ethers } from "hardhat";

const CONTRACTS_ENV = path.resolve(__dirname, "../.env");
const WEB_ENV = path.resolve(__dirname, "../../web/.env.local");

dotenv.config({ path: CONTRACTS_ENV });

function upsertEnvFile(filePath: string, updates: Record<string, string>) {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, "utf-8");
  for (const [key, val] of Object.entries(updates)) {
    const regex = new RegExp(`^${key}=.*$`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, `${key}=${val}`);
    } else {
      content += `\n${key}=${val}\n`;
    }
  }
  fs.writeFileSync(filePath, content, "utf-8");
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  return dotenv.parse(fs.readFileSync(filePath, "utf-8"));
}

async function resolveHederaAccountId(mirrorUrl: string, evmAddress: string): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const res = await fetch(`${mirrorUrl}/api/v1/accounts/${evmAddress}`);
    if (res.ok) {
      const data = (await res.json()) as { account?: string };
      if (data.account) return data.account;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Timed out resolving Hedera Account ID on Mirror Node for ${evmAddress}`);
}

async function createAccountViaHip583(
  ownerWallet: { sendTransaction: (tx: { to: string; value: bigint }) => Promise<{ hash: string; wait: () => Promise<unknown> }> },
  mirrorUrl: string,
  label: string,
  hbarAmount: string,
) {
  const fresh = ethers.Wallet.createRandom();
  console.log(`Creating ${label} via Hedera HIP-583 auto-account transfer (${hbarAmount} HBAR)...`);
  const tx = await ownerWallet.sendTransaction({
    to: fresh.address,
    value: ethers.parseEther(hbarAmount),
  });
  await tx.wait();
  const accountId = await resolveHederaAccountId(mirrorUrl, fresh.address);
  return {
    accountId,
    evmAddress: fresh.address,
    privateKey: fresh.privateKey,
    txHash: tx.hash,
  };
}

async function main() {
  const rpcUrl = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
  const mirrorUrl = process.env.HEDERA_MIRROR_URL || "https://testnet.mirrornode.hedera.com";
  const ownerId = process.env.HEDERA_OWNER_ACCOUNT_ID?.trim();
  const ownerKeyRaw = process.env.HEDERA_OWNER_PRIVATE_KEY?.trim();

  if (!ownerId || !ownerKeyRaw) {
    throw new Error("Missing HEDERA_OWNER_ACCOUNT_ID or HEDERA_OWNER_PRIVATE_KEY in contracts/.env");
  }

  const [ownerWallet] = await ethers.getSigners();
  if (!ownerWallet) {
    throw new Error("Missing HEDERA_OWNER_PRIVATE_KEY signer in contracts/.env");
  }

  const balResp = await fetch(`${mirrorUrl}/api/v1/accounts/${ownerId}`);
  if (!balResp.ok) {
    throw new Error(`Mirror Node balance check failed (${balResp.status}) for ${ownerId}`);
  }
  const balJson = (await balResp.json()) as { balance?: { balance?: number }; evm_address?: string };
  const hbarBal = ((balJson.balance?.balance ?? 0) / 1e8).toFixed(4);
  console.log(`Owner Account: ${ownerId} | EVM: ${ownerWallet.address} | Balance: ${hbarBal} HBAR`);

  const updates: Record<string, string> = {};

  if (!process.env.HEDERA_AGENT_ACCOUNT_ID || !process.env.HEDERA_AGENT_PRIVATE_KEY) {
    const agent = await createAccountViaHip583(ownerWallet, mirrorUrl, "Trader Agent-1", "30");
    updates.HEDERA_AGENT_ACCOUNT_ID = agent.accountId;
    updates.HEDERA_AGENT_PRIVATE_KEY = agent.privateKey;
    console.log(
      `  Created Agent-1: ${agent.accountId} | EVM: ${agent.evmAddress} | Tx: https://hashscan.io/testnet/transaction/${agent.txHash}`,
    );
  } else {
    console.log(`Agent-1 already configured: ${process.env.HEDERA_AGENT_ACCOUNT_ID}`);
  }

  if (!process.env.HEDERA_SIGNAL_ACCOUNT_ID || !process.env.HEDERA_SIGNAL_PRIVATE_KEY) {
    const signal = await createAccountViaHip583(ownerWallet, mirrorUrl, "Signal Agent", "15");
    updates.HEDERA_SIGNAL_ACCOUNT_ID = signal.accountId;
    updates.HEDERA_SIGNAL_PRIVATE_KEY = signal.privateKey;
    console.log(
      `  Created Signal Agent: ${signal.accountId} | EVM: ${signal.evmAddress} | Tx: https://hashscan.io/testnet/transaction/${signal.txHash}`,
    );
  } else {
    console.log(`Signal Agent already configured: ${process.env.HEDERA_SIGNAL_ACCOUNT_ID}`);
  }

  if (Object.keys(updates).length > 0) {
    upsertEnvFile(CONTRACTS_ENV, updates);
    console.log("Updated contracts/.env with newly generated agent credentials (keys not printed).");
  }

  // Sync owner + agent credentials to web/.env.local if empty there
  const webEnv = parseEnvFile(WEB_ENV);
  const contractsEnv = parseEnvFile(CONTRACTS_ENV);
  const webUpdates: Record<string, string> = {};
  for (const key of [
    "HEDERA_OWNER_ACCOUNT_ID",
    "HEDERA_OWNER_PRIVATE_KEY",
    "HEDERA_AGENT_ACCOUNT_ID",
    "HEDERA_AGENT_PRIVATE_KEY",
    "HEDERA_SIGNAL_ACCOUNT_ID",
    "HEDERA_SIGNAL_PRIVATE_KEY",
  ]) {
    if (!webEnv[key] && contractsEnv[key]) {
      webUpdates[key] = contractsEnv[key];
    }
  }
  if (Object.keys(webUpdates).length > 0) {
    upsertEnvFile(WEB_ENV, webUpdates);
    console.log("Synced Hedera credentials to web/.env.local (keys not printed).");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
