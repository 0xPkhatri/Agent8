import { formatEther, formatUnits, parseAbi, parseUnits, type Address, type Hex } from "viem";
import type { AgentStatus, VaultProposal, VaultStateSnapshot } from "@wardvault/shared";
import {
  createHederaPublicClient,
  createHederaWalletClient,
  hashscanTxUrl,
  loadDeployments,
} from "./client";

export const WARD_DEX_ABI = parseAbi([
  "function spotPriceUsd6() view returns (uint256)",
  "function getAmountOut(bool buyBase, uint256 amountIn) view returns (uint256)",
  "function getReserves() view returns (uint256 reserveBase, uint256 reserveQuote)",
]);

export const WARD_VAULT_ABI = parseAbi([
  "function owner() view returns (address)",
  "function dex() view returns (address)",
  "function getLimits() view returns ((uint256 maxTradeUsd, uint256 autoApproveUsd, uint256 maxDailyUsd, uint256 cooldownSec, uint256 maxSlippageBps, bool paused))",
  "function getBalances() view returns (uint256 nativeHbar, uint256 baseBalance, uint256 quoteBalance)",
  "function getSpentTodayUsd() view returns (uint256)",
  "function getAgents() view returns (address[] agents, bool[] active, bool[] quarantined)",
  "function nextProposalId() view returns (uint256)",
  "function getProposal(uint256 proposalId) view returns ((uint256 id, address agent, bool buyBase, uint256 amountIn, uint256 minOut, uint256 tradeUsd6, bytes32 hcsAuditHash, string reason, uint256 createdAt, uint8 status))",
  "function executeTrade(bool buyBase, uint256 amountIn, uint256 minOut, bytes32 hcsAuditHash, string reason) returns (uint256)",
  "function proposeTrade(bool buyBase, uint256 amountIn, uint256 minOut, bytes32 hcsAuditHash, string reason) returns (uint256)",
  "function approveProposal(uint256 proposalId) returns (uint256)",
  "function cancelProposal(uint256 proposalId)",
  "function setLimits(uint256 maxTradeUsd, uint256 autoApproveUsd, uint256 maxDailyUsd, uint256 cooldownSec, uint256 maxSlippageBps)",
  "function setPaused(bool paused)",
  "function addAgent(address agent)",
  "function quarantineAgent(address agent, string reason)",
  "function withdraw(address token, uint256 amount, address to)",
]);

const PROPOSAL_STATUS_MAP: Record<number, VaultProposal["status"]> = {
  1: "PENDING",
  2: "EXECUTED",
  3: "CANCELLED",
};

/** Reads live WardVault state directly from Hedera Testnet (296). */
export async function readVaultStateSnapshot(): Promise<VaultStateSnapshot> {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address | null;
  const dexAddress = deployments.hederaTestnet.wardVault.dexAddress as Address | null;
  if (!vaultAddress || !dexAddress) {
    throw new Error("WardVault or WardAmmDex address missing in config/deployments.json");
  }

  const publicClient = createHederaPublicClient();

  const [owner, limits, balances, spentTodayUsd, agentsTuple, nextProposalId] =
    await Promise.all([
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "owner",
      }),
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "getLimits",
      }),
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "getBalances",
      }),
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "getSpentTodayUsd",
      }),
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "getAgents",
      }),
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "nextProposalId",
      }),
    ]);

  const [agentAddrs, activeFlags, quarantinedFlags] = agentsTuple;
  const agents = agentAddrs.map((address, i) => {
    const status: AgentStatus = quarantinedFlags[i]
      ? "QUARANTINED"
      : activeFlags[i]
        ? "ACTIVE"
        : "PENDING_SETUP";
    return { address, status };
  });

  const proposalCount = Number(nextProposalId);
  const startId = Math.max(0, proposalCount - 15);
  const proposalsRaw = await Promise.all(
    Array.from({ length: proposalCount - startId }, (_, idx) =>
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "getProposal",
        args: [BigInt(startId + idx)],
      }),
    ),
  );

  const pendingProposals: VaultProposal[] = proposalsRaw
    .filter((p) => p.status !== 0)
    .map((p) => ({
      proposalId: Number(p.id),
      agent: p.agent,
      buyBase: p.buyBase,
      amountIn: p.buyBase ? formatUnits(p.amountIn, 6) : formatUnits(p.amountIn, 8),
      minOut: p.buyBase ? formatUnits(p.minOut, 8) : formatUnits(p.minOut, 6),
      reason: p.reason,
      status: PROPOSAL_STATUS_MAP[p.status] ?? "CANCELLED",
    }));

  return {
    vaultAddress,
    dexAddress,
    ownerAddress: owner,
    balances: {
      hbar: formatEther(balances[0]),
      wHbar: formatUnits(balances[1], 8),
      wUsdc: formatUnits(balances[2], 6),
    },
    limits: {
      maxTradeUsd: Number(formatUnits(limits.maxTradeUsd, 6)),
      autoApproveUsd: Number(formatUnits(limits.autoApproveUsd, 6)),
      maxDailyUsd: Number(formatUnits(limits.maxDailyUsd, 6)),
      spentTodayUsd: Number(formatUnits(spentTodayUsd, 6)),
      cooldownSec: Number(limits.cooldownSec),
      maxSlippageBps: Number(limits.maxSlippageBps),
      paused: limits.paused,
    },
    agents,
    pendingProposals,
  };
}

/** Computes live DEX spot price + expected trade output for a USD amount. */
export async function quoteVaultSwap(buyBase: boolean, amountUsd: number) {
  const deployments = loadDeployments();
  const dexAddress = deployments.hederaTestnet.wardVault.dexAddress as Address;
  const publicClient = createHederaPublicClient();
  const spotPriceUsd6 = await publicClient.readContract({
    address: dexAddress,
    abi: WARD_DEX_ABI,
    functionName: "spotPriceUsd6",
  });

  const amountIn = buyBase
    ? parseUnits(amountUsd.toFixed(6), 6)
    : (parseUnits(amountUsd.toFixed(6), 6) * 100_000_000n) / spotPriceUsd6;

  const expectedOut = await publicClient.readContract({
    address: dexAddress,
    abi: WARD_DEX_ABI,
    functionName: "getAmountOut",
    args: [buyBase, amountIn],
  });

  const minOut = (expectedOut * 9950n) / 10_000n;
  return {
    spotPriceUsd: Number(formatUnits(spotPriceUsd6, 6)),
    amountIn,
    expectedOut,
    minOut,
  };
}

export async function executeRoutineVaultTrade(params: {
  buyBase: boolean;
  amountUsd: number;
  hcsAuditHash: Hex;
  reason: string;
}) {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
  const publicClient = createHederaPublicClient();
  const { walletClient } = createHederaWalletClient("agent");
  const { amountIn, minOut } = await quoteVaultSwap(params.buyBase, params.amountUsd);

  const txHash = await walletClient.writeContract({
    address: vaultAddress,
    abi: WARD_VAULT_ABI,
    functionName: "executeTrade",
    args: [params.buyBase, amountIn, minOut, params.hcsAuditHash, params.reason.slice(0, 200)],
    gas: 400_000n,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`executeTrade reverted on-chain: ${txHash}`);
  }
  return { txHash, hashscanUrl: hashscanTxUrl(txHash) };
}

export async function proposeLargeVaultTrade(params: {
  buyBase: boolean;
  amountUsd: number;
  hcsAuditHash: Hex;
  reason: string;
}) {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
  const publicClient = createHederaPublicClient();
  const { walletClient } = createHederaWalletClient("agent");
  const { amountIn, minOut } = await quoteVaultSwap(params.buyBase, params.amountUsd);

  const proposalIdBefore = await publicClient.readContract({
    address: vaultAddress,
    abi: WARD_VAULT_ABI,
    functionName: "nextProposalId",
  });

  const txHash = await walletClient.writeContract({
    address: vaultAddress,
    abi: WARD_VAULT_ABI,
    functionName: "proposeTrade",
    args: [params.buyBase, amountIn, minOut, params.hcsAuditHash, params.reason.slice(0, 200)],
    gas: 400_000n,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`proposeTrade reverted on-chain: ${txHash}`);
  }

  return {
    proposalId: Number(proposalIdBefore),
    txHash,
    hashscanUrl: hashscanTxUrl(txHash),
  };
}

export async function resolveVaultProposal(
  proposalId: number,
  decision: "APPROVE" | "CANCEL",
) {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
  const publicClient = createHederaPublicClient();
  const { walletClient } = createHederaWalletClient("owner");

  const txHash = await walletClient.writeContract({
    address: vaultAddress,
    abi: WARD_VAULT_ABI,
    functionName: decision === "APPROVE" ? "approveProposal" : "cancelProposal",
    args: [BigInt(proposalId)],
    gas: 400_000n,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`${decision} proposal #${proposalId} reverted: ${txHash}`);
  }
  return { txHash, hashscanUrl: hashscanTxUrl(txHash) };
}

export async function quarantineVaultAgent(agentAddress: Address, reason: string) {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
  const publicClient = createHederaPublicClient();
  const { walletClient } = createHederaWalletClient("owner");

  const txHash = await walletClient.writeContract({
    address: vaultAddress,
    abi: WARD_VAULT_ABI,
    functionName: "quarantineAgent",
    args: [agentAddress, reason],
    gas: 250_000n,
  });
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, hashscanUrl: hashscanTxUrl(txHash) };
}

export async function addVaultAgent(agentAddress: Address) {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
  const publicClient = createHederaPublicClient();
  const { walletClient } = createHederaWalletClient("owner");

  const txHash = await walletClient.writeContract({
    address: vaultAddress,
    abi: WARD_VAULT_ABI,
    functionName: "addAgent",
    args: [agentAddress],
    gas: 250_000n,
  });
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, hashscanUrl: hashscanTxUrl(txHash) };
}
