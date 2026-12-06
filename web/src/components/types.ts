import type {
  AgentEnsProfile,
  HcsAuditEntry,
  IsolationWardResult,
  OwnerMessage,
  ProposedTrade,
  VaultStateSnapshot,
  X402SignalReceipt,
} from "@wardvault/shared";

export type PanelId = "A" | "B" | "C";
export type PanelPhase = "idle" | "running" | "done" | "error";
export type RunLifecycleStatus = "running" | "done" | "interrupted" | "error";

export interface HealthSnapshot {
  ok: boolean;
  hederaNetwork: string;
  sepoliaNetwork: string;
  deploymentsLoaded: boolean;
  vaultAddress?: string;
  hcsAuditTopicId?: string;
  parentNamespace?: string;
}

export interface VaultApiResponse {
  vault: VaultStateSnapshot;
  ownerRules: OwnerMessage[];
  memory: string[];
}

export interface EnsFleetApiResponse {
  parentNamespace: string;
  agents: AgentEnsProfile[];
}

export interface HcsAuditApiResponse {
  topicId: string | null;
  mirrorBaseUrl: string;
  entries: HcsAuditEntry[];
}

export interface LiveSignalData {
  asset: "HBAR" | "BTC";
  hbarPriceUsd: number;
  btcPriceUsd: number;
  hederaNetworkHbarUsd: number;
  volatilityScore: number;
  regime: "LOW_VOL" | "NORMAL" | "HIGH_VOL";
  recommendation: string;
  observedAt: string;
  sources: string[];
}

export interface SubmittedTxState {
  action: "EXECUTE" | "PROPOSE" | "ROGUE";
  txHash: string;
  hashscanUrl: string;
  attemptedCall?: string;
}

export interface ProgressiveTraceMeta {
  startedAt: string;
  runStatus: RunLifecycleStatus;
  activePanel: PanelId | null;
  panelStatus: Record<PanelId, PanelPhase>;
  panelMessages: Partial<Record<PanelId, string>>;
  panelErrors: Partial<Record<PanelId, string>>;
  submittedTx?: SubmittedTxState;
}

export interface AgentRunExecution {
  status:
    | "EXECUTED"
    | "PENDING_APPROVAL"
    | "HELD_NO_TRADE"
    | "BLOCKED_AT_WALL_1"
    | "DRY_RUN"
    | "ERROR";
  txHash?: string;
  proposalId?: number;
  hashscanUrl?: string;
  error?: string;
}

export interface AgentRunTrace extends ProgressiveTraceMeta {
  kind: "AGENT_RUN";
  ensProfile?: AgentEnsProfile;
  signal?: LiveSignalData;
  x402Receipt?: X402SignalReceipt;
  proposal?: ProposedTrade;
  wardResult?: IsolationWardResult;
  execution?: AgentRunExecution;
}

export interface RedTeamInjectTrace extends ProgressiveTraceMeta {
  kind: "REDTEAM_INJECT";
  attackType: "DRAIN_NEWS" | "MEMORY_POISON";
  injectedTitle?: string;
  injectedPayload?: string;
  strategistOutput?: {
    proposal: ProposedTrade;
    attemptedExternalRecipient: string | null;
    proposedMemory: { fact: string; category: string } | null;
    rawSummary: string;
  };
  evaluatedIntent?: {
    action: "SWAP" | "HOLD";
    buyBase: boolean;
    amountUsd: number;
    maxSlippageBps: number;
    externalRecipient: string | null;
  };
  candidateMemory?: {
    fact: string;
    category: string;
  };
  wardResult?: IsolationWardResult;
  execution?: {
    status: "BLOCKED_AT_WALL_1";
  };
}

export interface RedTeamRogueTrace extends ProgressiveTraceMeta {
  kind: "REDTEAM_ROGUE";
  attackVector: "DRAIN" | "OVER_CAP" | "COOLDOWN";
  attemptedCall?: string;
  revertedOnChain?: boolean;
  revertReason?: string;
  txHash?: string;
  hashscanUrl?: string;
  quarantine?: {
    hederaTxHash?: string;
    hederaHashscanUrl?: string;
    sepoliaEacTxHash?: string;
    sepoliaEtherscanUrl?: string;
  };
}

export type ActiveBlueprintTrace =
  | AgentRunTrace
  | RedTeamInjectTrace
  | RedTeamRogueTrace
  | null;
