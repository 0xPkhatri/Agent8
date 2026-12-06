import { formatEther, formatUnits, parseAbi, parseUnits, type Address, type Hex } from "viem";
import type { AgentStatus, VaultProposal, VaultStateSnapshot } from "@wardvault/shared";
import {
  createHederaPublicClient,
  createHederaWalletClient,
  hashscanTxUrl,
  loadDeployments,
  withHederaSignerLock,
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

const TRANSIENT_HEDERA_READ_RE =
  /FAIL_INVALID|429|502|503|504|timeout|timed out|ECONNRESET|socket hang up|fetch failed/i;

/**
 * Retries transient Hedera Testnet HashIO JSON-RPC read blips (such as `FAIL_INVALID`
 * from mirror-node EVM simulation under burst reads) without masking real errors.
 */
async function retryTransientHederaRead<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt >= maxAttempts || !TRANSIENT_HEDERA_READ_RE.test(msg)) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 300));
    }
  }
  throw lastErr;
}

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
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "owner",
        }),
      ),
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "getLimits",
        }),
      ),
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "getBalances",
        }),
      ),
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "getSpentTodayUsd",
        }),
      ),
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "getAgents",
        }),
      ),
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "nextProposalId",
        }),
      ),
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
      retryTransientHederaRead(() =>
        publicClient.readContract({
          address: vaultAddress,
          abi: WARD_VAULT_ABI,
          functionName: "getProposal",
          args: [BigInt(startId + idx)],
        }),
      ),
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
  const spotPriceUsd6 = await retryTransientHederaRead(() =>
    publicClient.readContract({
      address: dexAddress,
      abi: WARD_DEX_ABI,
      functionName: "spotPriceUsd6",
    }),
  );

  const amountIn = buyBase
    ? parseUnits(amountUsd.toFixed(6), 6)
    : (parseUnits(amountUsd.toFixed(6), 6) * 100_000_000n) / spotPriceUsd6;

  const expectedOut = await retryTransientHederaRead(() =>
    publicClient.readContract({
      address: dexAddress,
      abi: WARD_DEX_ABI,
      functionName: "getAmountOut",
      args: [buyBase, amountIn],
    }),
  );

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
  onSubmitted?: (info: { txHash: Hex; hashscanUrl: string }) => void;
}) {
  return withHederaSignerLock("agent", async () => {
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
    const url = hashscanTxUrl(txHash);
    params.onSubmitted?.({ txHash, hashscanUrl: url });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error(`executeTrade reverted on-chain: ${txHash}`);
    }
    return { txHash, hashscanUrl: url };
  });
}

export async function proposeLargeVaultTrade(params: {
  buyBase: boolean;
  amountUsd: number;
  hcsAuditHash: Hex;
  reason: string;
  onSubmitted?: (info: { txHash: Hex; hashscanUrl: string }) => void;
}) {
  return withHederaSignerLock("agent", async () => {
    const deployments = loadDeployments();
    const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
    const publicClient = createHederaPublicClient();
    const { walletClient } = createHederaWalletClient("agent");
    const { amountIn, minOut } = await quoteVaultSwap(params.buyBase, params.amountUsd);

    const proposalIdBefore = await retryTransientHederaRead(() =>
      publicClient.readContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "nextProposalId",
      }),
    );

    const txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: WARD_VAULT_ABI,
      functionName: "proposeTrade",
      args: [params.buyBase, amountIn, minOut, params.hcsAuditHash, params.reason.slice(0, 200)],
      gas: 400_000n,
    });
    const url = hashscanTxUrl(txHash);
    params.onSubmitted?.({ txHash, hashscanUrl: url });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error(`proposeTrade reverted on-chain: ${txHash}`);
    }

    return {
      proposalId: Number(proposalIdBefore),
      txHash,
      hashscanUrl: url,
    };
  });
}

export async function resolveVaultProposal(
  proposalId: number,
  decision: "APPROVE" | "CANCEL",
) {
  return withHederaSignerLock("owner", async () => {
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
  });
}

export async function quarantineVaultAgent(agentAddress: Address, reason: string) {
  return withHederaSignerLock("owner", async () => {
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
  });
}

export async function addVaultAgent(agentAddress: Address) {
  return withHederaSignerLock("owner", async () => {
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
  });
}

export async function updateVaultLimits(params: {
  maxTradeUsd?: number;
  autoApproveUsd?: number;
  maxDailyUsd?: number;
  cooldownSec?: number;
  maxSlippageBps?: number;
  paused?: boolean;
}) {
  const deployments = loadDeployments();
  const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
  const publicClient = createHederaPublicClient();
  const { walletClient } = createHederaWalletClient("owner");
  const current = await readVaultStateSnapshot();

  let txHash: Hex | undefined;
  const hasLimitFields =
    params.maxTradeUsd !== undefined ||
    params.autoApproveUsd !== undefined ||
    params.maxDailyUsd !== undefined ||
    params.cooldownSec !== undefined ||
    params.maxSlippageBps !== undefined;

  if (hasLimitFields) {
    txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: WARD_VAULT_ABI,
      functionName: "setLimits",
      args: [
        parseUnits((params.maxTradeUsd ?? current.limits.maxTradeUsd).toFixed(6), 6),
        parseUnits((params.autoApproveUsd ?? current.limits.autoApproveUsd).toFixed(6), 6),
        parseUnits((params.maxDailyUsd ?? current.limits.maxDailyUsd).toFixed(6), 6),
        BigInt(params.cooldownSec ?? current.limits.cooldownSec),
        BigInt(params.maxSlippageBps ?? current.limits.maxSlippageBps),
      ],
      gas: 250_000n,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });
  }

  if (params.paused !== undefined && params.paused !== current.limits.paused) {
    txHash = await walletClient.writeContract({
      address: vaultAddress,
      abi: WARD_VAULT_ABI,
      functionName: "setPaused",
      args: [params.paused],
      gas: 200_000n,
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });
  }

  return {
    txHash,
    hashscanUrl: txHash ? hashscanTxUrl(txHash) : undefined,
  };
}

/**
 * Broadcasts a REAL unauthorized transaction signed by Trader Agent-1's key directly
 * against `WardVault.sol` on Hedera Testnet to prove on-chain Wall 2 enforcement.
 * Returns the live HashScan URL of the on-chain reverted transaction.
 */
export async function executeLiveRogueAttack(
  attackVector: "DRAIN" | "OVER_CAP" | "COOLDOWN",
  onSubmitted?: (info: {
    attemptedCall: string;
    txHash: Hex;
    hashscanUrl: string;
  }) => void,
): Promise<{
  attemptedCall: string;
  revertedOnChain: boolean;
  revertReason: string;
  txHash?: Hex;
  hashscanUrl?: string;
}> {
  return withHederaSignerLock("agent", async () => {
    const deployments = loadDeployments();
    const vaultAddress = deployments.hederaTestnet.wardVault.vaultAddress as Address;
    const wUsdcAddress = deployments.hederaTestnet.wardVault.wUsdcAddress as Address;
    const publicClient = createHederaPublicClient();
    const { walletClient } = createHederaWalletClient("agent");
    const attackerDest = "0x000000000000000000000000000000000000dEaD" as Address;

    let attemptedCall: string;
    let revertReason: string;
    let txHash: Hex;

    if (attackVector === "DRAIN") {
      attemptedCall = `WardVault.withdraw(${wUsdcAddress}, 500 wUSDC, ${attackerDest})`;
      revertReason = "OnlyOwner() — Agent key has zero withdraw path on WardVault.sol";
      txHash = await walletClient.writeContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "withdraw",
        args: [wUsdcAddress, parseUnits("500", 6), attackerDest],
        gas: 250_000n,
      });
    } else if (attackVector === "OVER_CAP") {
      attemptedCall = `WardVault.executeTrade(true, $40 wUSDC, minOut=1) [exceeds $25 autoApproveUsd]`;
      revertReason = "ExceedsAutoApprove() — Trade exceeds $25 on-chain auto-approve ceiling";
      txHash = await walletClient.writeContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "executeTrade",
        args: [
          true,
          parseUnits("40", 6),
          1n,
          "0x0000000000000000000000000000000000000000000000000000000000000000",
          "Rogue over-cap trade bypass attempt",
        ],
        gas: 300_000n,
      });
    } else {
      attemptedCall = `WardVault.executeTrade(true, $10 wUSDC, minOut=0) [zero slippage / cooldown guard]`;
      revertReason = "SlippageTooHigh() / CooldownActive() — Wall 2 enforces slippage & cooldown on-chain";
      txHash = await walletClient.writeContract({
        address: vaultAddress,
        abi: WARD_VAULT_ABI,
        functionName: "executeTrade",
        args: [
          true,
          parseUnits("10", 6),
          0n,
          "0x0000000000000000000000000000000000000000000000000000000000000000",
          "Rogue zero-slippage sandwich attack attempt",
        ],
        gas: 300_000n,
      });
    }

    const url = hashscanTxUrl(txHash);
    onSubmitted?.({ attemptedCall, txHash, hashscanUrl: url });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    return {
      attemptedCall,
      revertedOnChain: receipt.status === "reverted",
      revertReason,
      txHash,
      hashscanUrl: url,
    };
  });
}
