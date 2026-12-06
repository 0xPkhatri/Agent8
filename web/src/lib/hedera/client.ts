import fs from "node:fs";
import path from "node:path";
import { Client, PrivateKey } from "@hiero-ledger/sdk";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { DeploymentsConfig } from "@wardvault/shared";
import bundledDeployments from "../../../../config/deployments.json";

export const hederaTestnetChain = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api"],
    },
  },
  blockExplorers: {
    default: { name: "HashScan", url: "https://hashscan.io/testnet" },
  },
  testnet: true,
});

export function normalizeHexKey(raw: string | undefined, label: string): Hex {
  const trimmed = raw?.trim();
  if (!trimmed) {
    throw new Error(`Missing required environment variable: ${label}`);
  }
  return (trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`) as Hex;
}

export function getDeploymentsPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "config/deployments.json"),
    path.resolve(process.cwd(), "../config/deployments.json"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) return candidate;
  }
  throw new Error("Could not locate config/deployments.json");
}

export function loadDeployments(): DeploymentsConfig {
  try {
    const filePath = getDeploymentsPath();
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf-8");
    return JSON.parse(raw) as DeploymentsConfig;
  } catch {
    return bundledDeployments as DeploymentsConfig;
  }
}

export function saveDeployments(updated: DeploymentsConfig): void {
  fs.writeFileSync(
    /*turbopackIgnore: true*/ getDeploymentsPath(),
    `${JSON.stringify(updated, null, 2)}\n`,
    "utf-8",
  );
}

export function createHederaPublicClient() {
  const rpcUrl = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
  return createPublicClient({
    chain: hederaTestnetChain,
    transport: http(rpcUrl),
  });
}

export type HederaSignerRole = "owner" | "agent" | "signal";

const globalSignerLocks = globalThis as typeof globalThis & {
  __wardvaultHederaSignerLocks?: Record<HederaSignerRole, Promise<void>>;
};

function getSignerLocks(): Record<HederaSignerRole, Promise<void>> {
  if (!globalSignerLocks.__wardvaultHederaSignerLocks) {
    globalSignerLocks.__wardvaultHederaSignerLocks = {
      owner: Promise.resolve(),
      agent: Promise.resolve(),
      signal: Promise.resolve(),
    };
  }
  return globalSignerLocks.__wardvaultHederaSignerLocks;
}

/**
 * Serializes EVM transactions per Hedera signer role so two requests from the
 * same wallet never fetch the same nonce and collide with WRONG_NONCE.
 */
export async function withHederaSignerLock<T>(
  role: HederaSignerRole,
  fn: () => Promise<T>,
): Promise<T> {
  const locks = getSignerLocks();
  const prev = locks[role];
  let release!: () => void;
  locks[role] = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export function createHederaWalletClient(role: HederaSignerRole) {
  const envMap = {
    owner: "HEDERA_OWNER_PRIVATE_KEY",
    agent: "HEDERA_AGENT_PRIVATE_KEY",
    signal: "HEDERA_SIGNAL_PRIVATE_KEY",
  } as const;
  const key = normalizeHexKey(process.env[envMap[role]], envMap[role]);
  const account = privateKeyToAccount(key);
  const rpcUrl = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
  return {
    account,
    walletClient: createWalletClient({
      account,
      chain: hederaTestnetChain,
      transport: http(rpcUrl),
    }),
  };
}

export function createHieroSdkClient(role: "owner" | "agent" | "signal" = "owner") {
  const idEnv =
    role === "owner"
      ? "HEDERA_OWNER_ACCOUNT_ID"
      : role === "agent"
        ? "HEDERA_AGENT_ACCOUNT_ID"
        : "HEDERA_SIGNAL_ACCOUNT_ID";
  const keyEnv =
    role === "owner"
      ? "HEDERA_OWNER_PRIVATE_KEY"
      : role === "agent"
        ? "HEDERA_AGENT_PRIVATE_KEY"
        : "HEDERA_SIGNAL_PRIVATE_KEY";

  const accountId = process.env[idEnv]?.trim();
  const keyHex = normalizeHexKey(process.env[keyEnv], keyEnv);
  if (!accountId) {
    throw new Error(`Missing required environment variable: ${idEnv}`);
  }

  const client = Client.forTestnet();
  client.setOperator(accountId, PrivateKey.fromStringECDSA(keyHex.slice(2)));
  return { client, accountId };
}

export function hashscanTxUrl(txHashOrId: string): string {
  return `https://hashscan.io/testnet/transaction/${txHashOrId}`;
}

export function hashscanTopicUrl(topicId: string): string {
  return `https://hashscan.io/testnet/topic/${topicId}`;
}
