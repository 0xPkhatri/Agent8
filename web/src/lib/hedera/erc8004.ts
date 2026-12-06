import {
  concatHex,
  encodeAbiParameters,
  keccak256,
  padHex,
  parseAbi,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import {
  createHederaPublicClient,
  createHederaWalletClient,
  hashscanTxUrl,
  loadDeployments,
  withHederaSignerLock,
} from "./client";

/**
 * Verified live Hedera Testnet ERC-8004 ABIs (confirmed against proxy implementation bytecode):
 * - IdentityRegistry  (0x4c74ebd72921d537159ed2053f46c12a7d8e5923, impl 0x0ddaa2...)
 * - ReputationRegistry (0xc565edcba77e3abeade40bfd6cf6bf583b3293e0, impl 0xcf4d19...)
 */
export const ERC8004_IDENTITY_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function register(string tokenURI) returns (uint256 agentId)",
  "function register() returns (uint256 agentId)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function setMetadata(uint256 agentId, string key, bytes value)",
  "function getMetadata(uint256 agentId, string key) view returns (bytes)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

export const ERC8004_REPUTATION_ABI = parseAbi([
  "function getIdentityRegistry() view returns (address)",
  "function getLastIndex(uint256 agentId, address clientAddress) view returns (uint64)",
  "function giveFeedback(uint256 agentId, uint8 score, bytes32 tag1, bytes32 tag2, string fileuri, bytes32 filehash, bytes feedbackAuth)",
  "function getSummary(uint256 agentId, address[] clientAddresses, bytes32 tag1, bytes32 tag2) view returns (uint64 count, uint8 averageScore)",
  "function readFeedback(uint256 agentId, address clientAddress, uint64 index) view returns (uint8 score, bytes32 tag1, bytes32 tag2, bool isRevoked)",
]);

export function encodeTagBytes32(tag: string): Hex {
  const raw = stringToHex(tag.slice(0, 31));
  return padHex(raw, { size: 32, dir: "right" });
}

export interface AgentRegistrationDoc {
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1";
  name: string;
  description: string;
  ensName: string;
  endpoints: Array<{ name: string; endpoint: string; version?: string }>;
  supportedTrust: string[];
  registrations?: Array<{ agentId: number; agentRegistry: string }>;
}

/** Registers an agent on Hedera Testnet ERC-8004 Identity Registry and returns its minted agentId. */
export async function registerErc8004Agent(
  role: "owner" | "agent" | "signal",
  tokenUri: string,
): Promise<{ agentId: bigint; txHash: Hex; ownerAddress: Address; hashscanUrl: string }> {
  const deployments = loadDeployments();
  const identityRegistry = deployments.hederaTestnet.erc8004.identityRegistry as Address;
  const publicClient = createHederaPublicClient();
  const { account, walletClient } = createHederaWalletClient(role);

  const txHash = await walletClient.writeContract({
    address: identityRegistry,
    abi: ERC8004_IDENTITY_ABI,
    functionName: "register",
    args: [tokenUri],
    gas: 1_200_000n,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`ERC-8004 register() reverted: ${txHash}`);
  }

  // Extract minted tokenId from ERC-721 Transfer(0x0, to, tokenId) log
  const transferTopic = keccak256(stringToHex("Transfer(address,address,uint256)"));
  const mintLog = receipt.logs.find(
    (log) =>
      log.address.toLowerCase() === identityRegistry.toLowerCase() &&
      log.topics[0]?.toLowerCase() === transferTopic.toLowerCase() &&
      log.topics.length >= 4,
  );
  if (!mintLog?.topics[3]) {
    throw new Error(`Could not extract agentId from ERC-8004 Transfer event in ${txHash}`);
  }
  const agentId = BigInt(mintLog.topics[3]);

  return {
    agentId,
    txHash,
    ownerAddress: account.address,
    hashscanUrl: hashscanTxUrl(txHash),
  };
}

/** Reads an existing ERC-8004 agent NFT owner and tokenURI live from Hedera Testnet. */
export async function readErc8004Agent(agentId: bigint): Promise<{
  agentId: string;
  owner: Address;
  tokenUri: string;
  registryAddress: Address;
}> {
  const deployments = loadDeployments();
  const identityRegistry = deployments.hederaTestnet.erc8004.identityRegistry as Address;
  const publicClient = createHederaPublicClient();

  const [owner, tokenUri] = await Promise.all([
    publicClient.readContract({
      address: identityRegistry,
      abi: ERC8004_IDENTITY_ABI,
      functionName: "ownerOf",
      args: [agentId],
    }),
    publicClient.readContract({
      address: identityRegistry,
      abi: ERC8004_IDENTITY_ABI,
      functionName: "tokenURI",
      args: [agentId],
    }),
  ]);

  return {
    agentId: agentId.toString(),
    owner,
    tokenUri,
    registryAddress: identityRegistry,
  };
}

/**
 * Signs a pre-authorized ERC-8004 FeedbackAuth (224-byte ABI-encoded struct + 65-byte EIP-191 signature).
 * Must be signed by the owner/operator of `agentId`.
 */
export async function signErc8004FeedbackAuth(params: {
  agentOwnerRole: "owner" | "agent" | "signal";
  agentId: bigint;
  clientAddress: Address;
  indexLimit: bigint;
  expirySecFromNow?: number;
}): Promise<Hex> {
  const deployments = loadDeployments();
  const identityRegistry = deployments.hederaTestnet.erc8004.identityRegistry as Address;
  const { account, walletClient } = createHederaWalletClient(params.agentOwnerRole);

  const expiry = BigInt(Math.floor(Date.now() / 1000) + (params.expirySecFromNow ?? 3600));
  const encodedStruct = encodeAbiParameters(
    [
      { name: "agentId", type: "uint256" },
      { name: "clientAddress", type: "address" },
      { name: "indexLimit", type: "uint64" },
      { name: "expiry", type: "uint256" },
      { name: "chainId", type: "uint256" },
      { name: "identityRegistry", type: "address" },
      { name: "signerAddress", type: "address" },
    ],
    [
      params.agentId,
      params.clientAddress,
      params.indexLimit,
      expiry,
      296n,
      identityRegistry,
      account.address,
    ],
  );

  const structHash = keccak256(encodedStruct);
  const signature = await walletClient.signMessage({
    account,
    message: { raw: structHash },
  });

  return concatHex([encodedStruct, signature]);
}

/** Submits pre-authorized reputation feedback on Hedera Testnet ERC-8004 Reputation Registry. */
export async function submitErc8004Feedback(params: {
  clientRole: "owner" | "agent" | "signal";
  agentOwnerRole: "owner" | "agent" | "signal";
  agentId: bigint;
  score: number;
  tag1: string;
  tag2: string;
  feedbackUri: string;
  feedbackHash: Hex;
}): Promise<{ txHash: Hex; hashscanUrl: string; nextIndex: bigint }> {
  return withHederaSignerLock(params.clientRole, async () => {
    const deployments = loadDeployments();
    const reputationRegistry = deployments.hederaTestnet.erc8004.reputationRegistry as Address;
    const publicClient = createHederaPublicClient();
    const { account: clientAccount, walletClient: clientWallet } = createHederaWalletClient(
      params.clientRole,
    );

    const lastIndex = await publicClient.readContract({
      address: reputationRegistry,
      abi: ERC8004_REPUTATION_ABI,
      functionName: "getLastIndex",
      args: [params.agentId, clientAccount.address],
    });
    const indexLimit = lastIndex + 10n;

    const feedbackAuth = await signErc8004FeedbackAuth({
      agentOwnerRole: params.agentOwnerRole,
      agentId: params.agentId,
      clientAddress: clientAccount.address,
      indexLimit,
    });

    const txHash = await clientWallet.writeContract({
      address: reputationRegistry,
      abi: ERC8004_REPUTATION_ABI,
      functionName: "giveFeedback",
      args: [
        params.agentId,
        Math.max(0, Math.min(100, Math.round(params.score))),
        encodeTagBytes32(params.tag1),
        encodeTagBytes32(params.tag2),
        params.feedbackUri,
        params.feedbackHash,
        feedbackAuth,
      ],
      gas: 750_000n,
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error(`ERC-8004 giveFeedback() reverted: ${txHash}`);
    }

    return {
      txHash,
      hashscanUrl: hashscanTxUrl(txHash),
      nextIndex: lastIndex + 1n,
    };
  });
}

/** Reads aggregated ERC-8004 reputation score & feedback count live from Hedera Testnet. */
export async function readErc8004Reputation(
  agentId: bigint,
  clientAddresses: Address[] = [],
): Promise<{ count: number; averageScore: number }> {
  const deployments = loadDeployments();
  const reputationRegistry = deployments.hederaTestnet.erc8004.reputationRegistry as Address;
  const publicClient = createHederaPublicClient();
  const zeroBytes32 = padHex("0x00", { size: 32 });

  const [count, averageScore] = await publicClient.readContract({
    address: reputationRegistry,
    abi: ERC8004_REPUTATION_ABI,
    functionName: "getSummary",
    args: [agentId, clientAddresses, zeroBytes32, zeroBytes32],
  });

  return {
    count: Number(count),
    averageScore: Number(averageScore),
  };
}
