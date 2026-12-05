import {
  decodeAbiParameters,
  encodeAbiParameters,
  namehash,
  verifyTypedData,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  ENSIP28_ACCOUNTS_CHAINS_KEY,
  ENSIP31_PAYMENT_PREFERENCE_KEY,
  buildEnsip25Key,
  buildEnsip28AccountsKey,
  buildEnsip28ProofKey,
  decodeEnsip31PaymentPreferences,
  encodeEnsip31PaymentPreferences,
} from "@wardvault/shared";
import { loadDeployments } from "../hedera/client";

/** ENSIP-26 & WardVault standard text record keys */
export const WARDVAULT_ENS_KEYS = {
  agentContext: "agent-context",
  mcpEndpoint: "agent-endpoint[mcp]",
  a2aEndpoint: "agent-endpoint[a2a]",
  webEndpoint: "agent-endpoint[web]",
  status: "wardvault.status",
  vault: "wardvault.vault",
  agentId: "wardvault.agent-id",
  quarantineReason: "wardvault.quarantine-reason",
} as const;

export const ENSIP28_SEPOLIA_DOMAIN = {
  name: "ENS Name Owned Accounts",
  version: "1",
  chainId: 11155111,
} as const;

export const ENSIP28_CONSENT_TYPES = {
  Consent: [
    { name: "node", type: "bytes32" },
    { name: "accountChainId", type: "uint256" },
    { name: "account", type: "address" },
    { name: "expiresAt", type: "uint256" },
  ],
} as const;

const TWO_YEARS_SECONDS = 2n * 365n * 24n * 60n * 60n;

/** Build official ENSIP-25 text key for a Hedera Testnet (chain 296) ERC-8004 agent ID. */
export function buildHederaEnsip25Key(agentId: string | number): string {
  const deployments = loadDeployments();
  return buildEnsip25Key(296, deployments.hederaTestnet.erc8004.identityRegistry, agentId);
}

/**
 * Produce an official ENSIP-28 EIP-712 Consent signature + ENSIP-24 binary records
 * binding `ensName` on Sepolia (chain 11155111) to an account on `accountChainId` (e.g. Hedera 296).
 */
export async function buildEnsip28Records(params: {
  ensName: string;
  accountChainId: number;
  signerPrivateKey: Hex;
  validitySeconds?: bigint;
}): Promise<{
  account: Address;
  expiresAt: bigint;
  signature: Hex;
  chainsKey: string;
  chainsValue: Hex;
  accountsKey: string;
  accountsValue: Hex;
  proofKey: string;
  proofValue: Hex;
}> {
  const signer = privateKeyToAccount(params.signerPrivateKey);
  const nowSec = BigInt(Math.floor(Date.now() / 1000));
  const validity = params.validitySeconds ?? 180n * 24n * 60n * 60n; // 180 days (<= 2 years)
  const expiresAt = nowSec + validity;
  const node = namehash(params.ensName.toLowerCase());

  const signature = await signer.signTypedData({
    domain: ENSIP28_SEPOLIA_DOMAIN,
    types: ENSIP28_CONSENT_TYPES,
    primaryType: "Consent",
    message: {
      node,
      accountChainId: BigInt(params.accountChainId),
      account: signer.address,
      expiresAt,
    },
  });

  const chainsValue = encodeAbiParameters([{ type: "uint256" }], [BigInt(params.accountChainId)]);
  const accountsValue = encodeAbiParameters([{ type: "address" }], [signer.address]);
  const proofValue = encodeAbiParameters(
    [{ type: "uint256" }, { type: "bytes" }],
    [expiresAt, signature],
  );

  return {
    account: signer.address,
    expiresAt,
    signature,
    chainsKey: ENSIP28_ACCOUNTS_CHAINS_KEY,
    chainsValue,
    accountsKey: buildEnsip28AccountsKey(params.accountChainId),
    accountsValue,
    proofKey: buildEnsip28ProofKey(params.accountChainId, signer.address),
    proofValue,
  };
}

/** Decode ENSIP-28 `accounts[<chain-id>]` consecutive 32-byte address words. */
export function decodeEnsip28Accounts(dataHex: Hex): Address[] {
  if (!dataHex || dataHex === "0x") return [];
  const clean = dataHex.slice(2);
  if (clean.length === 0 || clean.length % 64 !== 0) return [];
  const out: Address[] = [];
  for (let i = 0; i < clean.length; i += 64) {
    const word = clean.slice(i, i + 64);
    out.push(`0x${word.slice(24)}` as Address);
  }
  return out;
}

/**
 * Cryptographically verify an ENSIP-28 `accounts[<chain-id>][<account>]` EIP-712 consent proof
 * strictly according to the official ENSIP-28 verification algorithm.
 */
export async function verifyEnsip28ConsentProof(params: {
  ensName: string;
  accountChainId: number;
  account: Address;
  proofDataHex: Hex;
}): Promise<{ verified: boolean; expiresAt?: bigint; reason?: string }> {
  if (!params.proofDataHex || params.proofDataHex === "0x") {
    return { verified: false, reason: "Missing proof data record" };
  }

  try {
    const [expiresAt, signature] = decodeAbiParameters(
      [{ type: "uint256" }, { type: "bytes" }],
      params.proofDataHex,
    );
    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    if (expiresAt === 0n || !signature || signature === "0x") {
      return { verified: false, reason: "Empty expiresAt or signature" };
    }
    if (nowSec >= expiresAt) {
      return { verified: false, expiresAt, reason: "Consent proof expired" };
    }
    if (expiresAt > nowSec + TWO_YEARS_SECONDS) {
      return { verified: false, expiresAt, reason: "Consent expiry exceeds 2-year maximum" };
    }

    const node = namehash(params.ensName.toLowerCase());
    const valid = await verifyTypedData({
      address: params.account,
      domain: ENSIP28_SEPOLIA_DOMAIN,
      types: ENSIP28_CONSENT_TYPES,
      primaryType: "Consent",
      message: {
        node,
        accountChainId: BigInt(params.accountChainId),
        account: params.account,
        expiresAt,
      },
      signature,
    });

    return {
      verified: valid,
      expiresAt,
      reason: valid ? undefined : "EIP-712 signer mismatch",
    };
  } catch (err) {
    return {
      verified: false,
      reason: err instanceof Error ? err.message : "Malformed ENSIP-28 proof",
    };
  }
}

/** Encode WardVault's Hedera Testnet ENSIP-31 `payment-preference` record (Native HBAR + wUSDC). */
export function buildWardVaultEnsip31Record(): { key: string; value: Hex } {
  const deployments = loadDeployments();
  const wUsdc = deployments.hederaTestnet.wardVault.wUsdcAddress;
  const entries: Array<{ chainId: number; tokenAddress?: Hex }> = [
    { chainId: 296 }, // Native HBAR on Hedera Testnet (x402 tinybars via Blocky402)
  ];
  if (wUsdc) {
    entries.push({ chainId: 296, tokenAddress: wUsdc });
  }
  return {
    key: ENSIP31_PAYMENT_PREFERENCE_KEY,
    value: encodeEnsip31PaymentPreferences(entries),
  };
}

/** Decode ENSIP-31 `payment-preference` bytes into human-readable preference labels. */
export function parseEnsip31Preferences(dataHex: Hex): string[] {
  if (!dataHex || dataHex === "0x") return [];
  try {
    const decoded = decodeEnsip31PaymentPreferences(dataHex);
    return decoded.map((e) => {
      if (!e.address) {
        return e.chainId === 296
          ? `eip155:296 (Native HBAR)`
          : `eip155:${e.chainId} (Native)`;
      }
      return `eip155:${e.chainId}:${e.address}`;
    });
  } catch {
    return [];
  }
}
