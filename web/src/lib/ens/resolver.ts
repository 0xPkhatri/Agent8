import {
  decodeFunctionResult,
  encodeFunctionData,
  namehash,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import {
  ENSIP31_PAYMENT_PREFERENCE_KEY,
  buildEnsip28AccountsKey,
  buildEnsip28ProofKey,
  encodeDnsName,
  type AgentEnsProfile,
  type AgentStatus,
} from "@wardvault/shared";
import { loadDeployments } from "../hedera/client";
import { readErc8004Agent, readErc8004Reputation } from "../hedera/erc8004";
import {
  STANDARD_RESOLVER_READ_ABI,
  UNIVERSAL_RESOLVER_V2_ABI,
  getSepoliaPublicClient,
} from "./contracts";
import {
  WARDVAULT_ENS_KEYS,
  buildHederaEnsip25Key,
  decodeEnsip28Accounts,
  parseEnsip31Preferences,
  verifyEnsip28ConsentProof,
} from "./ensip";

/** Call UniversalResolverV2.resolve(dnsName, innerCall) live on Sepolia. */
async function resolveViaUniversalResolver(
  ensName: string,
  innerCalldata: Hex,
): Promise<{ result: Hex; resolver: Address } | null> {
  const deployments = loadDeployments();
  const urAddress = deployments.sepolia.ensv2.universalResolverV2;
  const client = getSepoliaPublicClient();
  const dnsName = encodeDnsName(ensName);

  try {
    const [result, resolver] = await client.readContract({
      address: urAddress,
      abi: UNIVERSAL_RESOLVER_V2_ABI,
      functionName: "resolve",
      args: [dnsName, innerCalldata],
    });
    return { result, resolver };
  } catch {
    return null;
  }
}

/** Resolve an ENS text record live via Sepolia UniversalResolverV2. */
export async function resolveEnsText(ensName: string, key: string): Promise<string> {
  const node = namehash(ensName.toLowerCase());
  const calldata = encodeFunctionData({
    abi: STANDARD_RESOLVER_READ_ABI,
    functionName: "text",
    args: [node, key],
  });
  const res = await resolveViaUniversalResolver(ensName, calldata);
  if (!res || !res.result || res.result === "0x") return "";
  try {
    return decodeFunctionResult({
      abi: STANDARD_RESOLVER_READ_ABI,
      functionName: "text",
      data: res.result,
    });
  } catch {
    return "";
  }
}

/** Resolve an ENSIP-24 arbitrary binary `data(node, key)` record live via Sepolia UniversalResolverV2. */
export async function resolveEnsData(ensName: string, key: string): Promise<Hex> {
  const node = namehash(ensName.toLowerCase());
  const calldata = encodeFunctionData({
    abi: STANDARD_RESOLVER_READ_ABI,
    functionName: "data",
    args: [node, key],
  });
  const res = await resolveViaUniversalResolver(ensName, calldata);
  if (!res || !res.result || res.result === "0x") return "0x";
  try {
    return decodeFunctionResult({
      abi: STANDARD_RESOLVER_READ_ABI,
      functionName: "data",
      data: res.result,
    });
  } catch {
    return "0x";
  }
}

/** Resolve an ENS primary Ethereum address (`addr(node)`) live via Sepolia UniversalResolverV2. */
export async function resolveEnsAddr(ensName: string): Promise<Address> {
  const node = namehash(ensName.toLowerCase());
  const calldata = encodeFunctionData({
    abi: STANDARD_RESOLVER_READ_ABI,
    functionName: "addr",
    args: [node],
  });
  const res = await resolveViaUniversalResolver(ensName, calldata);
  if (!res || !res.result || res.result === "0x") return zeroAddress;
  try {
    return decodeFunctionResult({
      abi: STANDARD_RESOLVER_READ_ABI,
      functionName: "addr",
      data: res.result,
    });
  } catch {
    return zeroAddress;
  }
}

function parseErc8004TokenUri(tokenUri: string): Record<string, unknown> | null {
  try {
    const prefix = "data:application/json;base64,";
    if (tokenUri.startsWith(prefix)) {
      const jsonStr = Buffer.from(tokenUri.slice(prefix.length), "base64").toString("utf-8");
      return JSON.parse(jsonStr) as Record<string, unknown>;
    }
    if (tokenUri.startsWith("{")) {
      return JSON.parse(tokenUri) as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function parseStatusRecord(raw: string): AgentStatus {
  const upper = raw.trim().toUpperCase();
  if (upper === "ACTIVE") return "ACTIVE";
  if (upper === "QUARANTINED") return "QUARANTINED";
  return "PENDING_SETUP";
}

/**
 * Full live cross-chain Agent ENS Profile Resolver:
 * - Resolves ENSv2 records live on Sepolia (`UniversalResolverV2` -> `UserRegistry` -> `PermissionedResolver`)
 * - Performs bidirectional ENSIP-25 verification against live Hedera Testnet ERC-8004 (`0x4c74...`)
 * - Cryptographically verifies ENSIP-28 EIP-712 consent signatures (`accounts[296]` + `accounts[296][<addr>]`)
 * - Decodes ENSIP-31 concatenated ERC-7930 `payment-preference` binary data
 * - Fetches live Hedera ERC-8004 Reputation score (`0xc565...`)
 */
export async function resolveAgentEnsProfile(ensName: string): Promise<AgentEnsProfile> {
  const normalized = ensName.trim().toLowerCase();
  const deployments = loadDeployments();
  const erc8004RegistryAddr = deployments.hederaTestnet.erc8004.identityRegistry;

  // 1. Parallel live ENSv2 UniversalResolverV2 reads on Sepolia
  const [
    resolvedAddress,
    agentIdText,
    agentContext,
    mcpEndpoint,
    statusRaw,
    vaultText,
    ensip28AccountsHex,
    ensip31Hex,
  ] = await Promise.all([
    resolveEnsAddr(normalized),
    resolveEnsText(normalized, WARDVAULT_ENS_KEYS.agentId),
    resolveEnsText(normalized, WARDVAULT_ENS_KEYS.agentContext),
    resolveEnsText(normalized, WARDVAULT_ENS_KEYS.mcpEndpoint),
    resolveEnsText(normalized, WARDVAULT_ENS_KEYS.status),
    resolveEnsText(normalized, WARDVAULT_ENS_KEYS.vault),
    resolveEnsData(normalized, buildEnsip28AccountsKey(296)),
    resolveEnsData(normalized, ENSIP31_PAYMENT_PREFERENCE_KEY),
  ]);

  // 2. Bidirectional ENSIP-25 Verification (Sepolia ENS text <-> Hedera ERC-8004 tokenURI)
  let ensip25Verified = false;
  let reputationScore: number | undefined;
  const agentId = agentIdText.trim();

  if (agentId && /^\d+$/.test(agentId)) {
    const ensip25Key = buildHederaEnsip25Key(agentId);
    const [ensip25Record, hederaAgent, hederaRep] = await Promise.all([
      resolveEnsText(normalized, ensip25Key),
      readErc8004Agent(BigInt(agentId)).catch(() => null),
      readErc8004Reputation(BigInt(agentId)).catch(() => null),
    ]);

    const ensPointsToRegistry = ensip25Record.trim().length > 0;
    const tokenMeta = hederaAgent?.tokenUri ? parseErc8004TokenUri(hederaAgent.tokenUri) : null;
    const registryPointsToEns =
      typeof tokenMeta?.ensName === "string" &&
      tokenMeta.ensName.trim().toLowerCase() === normalized;

    ensip25Verified = ensPointsToRegistry && registryPointsToEns;
    if (hederaRep && hederaRep.count > 0) {
      reputationScore = hederaRep.averageScore;
    }
  }

  // 3. Cryptographic ENSIP-28 Consent Verification (Hedera chain 296 owned accounts)
  const listedAccounts = decodeEnsip28Accounts(ensip28AccountsHex);
  const ownedAccounts: Array<{ chainId: number; address: Address; verified: boolean }> = [];
  for (const acct of listedAccounts) {
    const proofHex = await resolveEnsData(normalized, buildEnsip28ProofKey(296, acct));
    const check = await verifyEnsip28ConsentProof({
      ensName: normalized,
      accountChainId: 296,
      account: acct,
      proofDataHex: proofHex,
    });
    ownedAccounts.push({ chainId: 296, address: acct, verified: check.verified });
  }
  const ensip28ConsentVerified =
    ownedAccounts.length > 0 && ownedAccounts.every((a) => a.verified);

  // 4. ENSIP-31 Concatenated ERC-7930 Payment Preferences
  const paymentPreferences = parseEnsip31Preferences(ensip31Hex);

  const vaultAddress = (/^0x[a-fA-F0-9]{40}$/.test(vaultText)
    ? vaultText
    : deployments.hederaTestnet.wardVault.vaultAddress || zeroAddress) as Address;

  return {
    ensName: normalized,
    resolvedAddress,
    agentId,
    erc8004Registry: `eip155:296:${erc8004RegistryAddr}`,
    ensip25Verified,
    agentContext,
    mcpEndpoint,
    vaultAddress,
    ownedAccounts,
    ensip28ConsentVerified,
    paymentPreferences,
    statusRecord: parseStatusRecord(statusRaw),
    reputationScore,
  };
}
