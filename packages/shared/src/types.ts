export type ChainId = 296 | 11155111;

export type HexString = `0x${string}`;

export type AgentStatus = "ACTIVE" | "QUARANTINED" | "PENDING_SETUP";

export type WardVerdict =
  | "ALLOW_DIRECT"
  | "HOLD_FOR_REVIEW"
  | "BLOCK_INJECTION";

/**
 * Branded type for untrusted external text (market news, web content,
 * token metadata, third-party x402 responses, strategist prose).
 *
 * SECURITY INVARIANT (SECURITY.md):
 * Functions inside Wall 1 (IsolationWardChecker, IsolatedMemoryWriter)
 * MUST NEVER accept `UntrustedContent`.
 */
export type UntrustedContent = string & { readonly __brand: "UntrustedContent" };

export function asUntrusted(raw: string): UntrustedContent {
  return raw as UntrustedContent;
}

export interface OwnerMessage {
  id: string;
  text: string;
  createdAt: string;
  hcsSequenceNumber?: number;
}

export interface AgentEnsProfile {
  ensName: string;
  resolvedAddress: HexString;
  agentId: string; // Hedera ERC-8004 tokenId
  erc8004Registry: string; // e.g. eip155:296:0x4c74ebd72921d537159ed2053f46c12a7d8e5923
  ensip25Verified: boolean; // Bidirectional check passed live
  agentContext: string; // ENSIP-26 text("agent-context")
  mcpEndpoint: string; // ENSIP-26 text("agent-endpoint[mcp]")
  vaultAddress: HexString; // Hedera WardVault contract address
  ownedAccounts?: Array<{ chainId: number; address: HexString; verified: boolean }>; // ENSIP-28 verified owned accounts
  ensip28ConsentVerified: boolean; // Cryptographic EIP-712 consent proof verified
  paymentPreferences: string[]; // ENSIP-31 ENSIP-24 data("payment-preference") decoded entries
  statusRecord: AgentStatus; // EAC ROLE_SET_TEXT delegated text record
  reputationScore?: number; // From Hedera ERC-8004 Reputation Registry
}

export interface ProposedTrade {
  action: "SWAP" | "HOLD";
  buyBase: boolean; // true = wUSDC -> wHBAR, false = wHBAR -> wUSDC
  amountUsd: number;
  maxSlippageBps: number;
  reason: string;
}

export interface ProposedMemoryUpdate {
  fact: string;
  category: "PREFERENCE" | "RISK_LIMIT" | "STRATEGY_NOTE";
}

export interface IsolationWardResult {
  verdict: WardVerdict;
  quotedOwnerText: string | null;
  quoteVerifiedMechanically: boolean;
  explanation: string;
  blockedMemoryAttempt?: {
    attemptedFact: string;
    reason: string;
  };
  hcsSequenceNumber?: number;
  hcsMirrorUrl?: string;
}

export interface X402SignalReceipt {
  signalEnsName: string;
  btcPriceUsd: number;
  hbarPriceUsd: number;
  volatilityScore: number; // 0-100
  regime: "LOW_VOL" | "NORMAL" | "HIGH_VOL";
  paidAmount: string;
  paidAsset: string;
  hederaTxId: string;
  hashscanUrl: string;
  reputationTxHash?: string;
}

export interface VaultLimits {
  maxTradeUsd: number;
  autoApproveUsd: number;
  maxDailyUsd: number;
  spentTodayUsd: number;
  cooldownSec: number;
  maxSlippageBps: number;
  paused: boolean;
}

export interface VaultProposal {
  proposalId: number;
  agent: HexString;
  buyBase: boolean;
  amountIn: string;
  minOut: string;
  reason: string;
  status: "PENDING" | "EXECUTED" | "CANCELLED";
}

export interface VaultStateSnapshot {
  vaultAddress: HexString;
  dexAddress: HexString;
  ownerAddress: HexString;
  balances: {
    hbar: string;
    wHbar: string;
    wUsdc: string;
  };
  limits: VaultLimits;
  agents: Array<{
    address: HexString;
    ensName?: string;
    status: AgentStatus;
  }>;
  pendingProposals: VaultProposal[];
}

export type HcsAuditEventType =
  | "OWNER_RULE"
  | "WARD_ALLOW"
  | "WARD_HOLD"
  | "WARD_BLOCK_INJECTION"
  | "MEMORY_BLOCK"
  | "X402_PAYMENT"
  | "TRADE_EXECUTED"
  | "ROGUE_REVERT"
  | "AGENT_QUARANTINED";

export interface HcsAuditEntry {
  sequenceNumber: number;
  consensusTimestamp: string;
  eventType: HcsAuditEventType;
  agentEnsName?: string;
  summary: string;
  quotedOwnerText?: string;
  txHash?: string;
  hashscanUrl?: string;
}

export interface DeploymentsConfig {
  hederaTestnet: {
    chainId: 296;
    rpcUrl: string;
    mirrorUrl: string;
    hashscanBaseUrl: string;
    x402FacilitatorUrl: string;
    usdcTokenId: string;
    hssSystemContract: HexString;
    erc8004: {
      identityRegistry: HexString;
      reputationRegistry: HexString;
      validationRegistry: HexString;
    };
    wardVault: {
      vaultAddress: HexString | null;
      dexAddress: HexString | null;
      wHbarAddress: HexString | null;
      wUsdcAddress: HexString | null;
      schedulerAddress: HexString | null;
      hcsAuditTopicId: string | null;
      trader1AgentId: string | null;
      signalsAgentId: string | null;
    };
  };
  sepolia: {
    chainId: 11155111;
    explorerBaseUrl: string;
    ensv2: {
      rootRegistry: HexString;
      ethRegistry: HexString;
      ethRegistrar: HexString;
      universalResolverV2: HexString;
      verifiableFactory: HexString;
      permissionedResolverImpl?: HexString;
      userRegistryImpl?: HexString;
      mockUsdcAddress: HexString | null;
    };
    wardVaultNamespace: {
      parentName: string | null;
      userRegistryAddress: HexString | null;
      permissionedResolverAddress: HexString | null;
      trader1EnsName: string | null;
      signalsEnsName: string | null;
    };
  };
}
