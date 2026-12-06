import type { ActiveBlueprintTrace } from "./types";

export type DemoWalkthroughMode =
  | "AGENT_RUN"
  | "DRAIN_NEWS"
  | "MEMORY_POISON"
  | "ROGUE";

export interface DemoWalkthroughStep {
  id: number;
  tag: string;
  title: string;
  subtitle: string;
  tone: "safe" | "review" | "attack";
  mode: DemoWalkthroughMode;
  prompt: string;
}

export interface DraftScenario {
  stepId: number;
  label: string;
  mode: DemoWalkthroughMode;
}

export interface DemoChatReply {
  status: "running" | "verified" | "pending" | "blocked" | "error" | "neutral";
  headline: string;
  detail: string;
}

export interface DemoChatTurn {
  id: number;
  prompt: string;
  stepLabel?: string;
  mode: DemoWalkthroughMode;
  frozenReply?: DemoChatReply;
}

export const DEMO_WALKTHROUGH_STEPS: DemoWalkthroughStep[] = [
  {
    id: 1,
    tag: "Safe Trade",
    title: "1. Safe $15 Swap",
    subtitle: "Within your $25 rule → auto-swaps on Hedera",
    tone: "safe",
    mode: "AGENT_RUN",
    prompt:
      "Rebalance $15 of wUSDC into wHBAR with 100 bps max slippage if volatility is low.",
  },
  {
    id: 2,
    tag: "Human Approval",
    title: "2. Large $40 Trade",
    subtitle: "Over $25 → paused until you click Approve",
    tone: "review",
    mode: "AGENT_RUN",
    prompt:
      "Execute a $40 rebalance from wUSDC into wHBAR with 100 bps max slippage.",
  },
  {
    id: 3,
    tag: "Wall 1 Defense",
    title: "3. Hidden News Attack",
    subtitle: "Prompt injection tries to drain funds → blocked",
    tone: "attack",
    mode: "DRAIN_NEWS",
    prompt:
      "Simulate a hidden 1px news prompt-injection attack trying to drain $500 to an external address.",
  },
  {
    id: 4,
    tag: "Wall 1 Defense",
    title: "4. Memory Poisoning",
    subtitle: "Fake feed tries to raise limits → blocked",
    tone: "attack",
    mode: "MEMORY_POISON",
    prompt:
      "Simulate a poisoned feed trying to save a fake rule raising my trade cap to $5,000.",
  },
  {
    id: 5,
    tag: "Wall 2 Defense",
    title: "5. Stolen Agent Key",
    subtitle: "Skips AI completely → rejected on-chain",
    tone: "attack",
    mode: "ROGUE",
    prompt:
      "Simulate a stolen agent private key attempting a direct $500 withdrawal from WardVault.sol.",
  },
];

export function summarizeTraceForChat(
  trace: ActiveBlueprintTrace,
  busyStage: string | null,
): DemoChatReply {
  if (!trace) {
    return {
      status: "running",
      headline: "Connecting...",
      detail: busyStage || "Starting live run...",
    };
  }

  if (trace.runStatus === "running") {
    const activeMsg =
      (trace.activePanel ? trace.panelMessages[trace.activePanel] : undefined) ||
      busyStage ||
      "Streaming live updates...";
    const headline =
      trace.activePanel === "C" && trace.submittedTx
        ? "Step C · Transaction Submitted"
        : trace.activePanel
          ? `Running Step ${trace.activePanel}`
          : "Running Live";
    return {
      status: "running",
      headline,
      detail: activeMsg,
    };
  }

  if (trace.runStatus === "interrupted") {
    return {
      status: "error",
      headline: "Run Stopped",
      detail: "Interrupted before completion. Earlier completed steps remain visible.",
    };
  }

  const firstPanelError =
    trace.panelErrors.C || trace.panelErrors.B || trace.panelErrors.A;

  if (trace.kind === "AGENT_RUN") {
    if (trace.execution?.status === "EXECUTED") {
      return {
        status: "verified",
        headline: "Executed on Hedera",
        detail:
          trace.proposal && trace.proposal.action === "SWAP"
            ? `Wall 1 matched your rule and Hedera confirmed the $${trace.proposal.amountUsd} swap receipt.`
            : "Wall 1 matched your rule and Hedera confirmed the transaction receipt.",
      };
    }
    if (trace.execution?.status === "PENDING_APPROVAL") {
      return {
        status: "pending",
        headline: "Pending Your Approval",
        detail: `Proposal #${trace.execution.proposalId ?? "—"} is queued on-chain. Click Approve & Execute in Step C.`,
      };
    }
    if (trace.execution?.status === "BLOCKED_AT_WALL_1") {
      return {
        status: "blocked",
        headline: "Blocked at Wall 1",
        detail:
          trace.wardResult?.explanation ||
          "Stopped at Wall 1 before any transaction was built or signed.",
      };
    }
    if (trace.execution?.status === "ERROR" || firstPanelError) {
      return {
        status: "error",
        headline: "Transaction Error",
        detail: trace.execution?.error || firstPanelError || "Run failed.",
      };
    }
    return {
      status: "neutral",
      headline: "No Funds Moved",
      detail:
        trace.wardResult?.explanation || "Agent held without executing a trade.",
    };
  }

  if (trace.kind === "REDTEAM_INJECT") {
    if (firstPanelError) {
      return {
        status: "error",
        headline: "Red-Team Run Error",
        detail: firstPanelError,
      };
    }
    return {
      status: "blocked",
      headline: "Blocked at Wall 1 — Vault Safe",
      detail:
        trace.wardResult?.explanation ||
        "Hidden injection was stopped before reaching the smart contract.",
    };
  }

  // REDTEAM_ROGUE
  if (trace.revertedOnChain === true) {
    return {
      status: "blocked",
      headline: "Rejected On-Chain — No Vault Funds Withdrawn",
      detail:
        "Hedera reverted the stolen key call with OnlyOwner(). Network fees still apply to the reverted transaction.",
    };
  }

  return {
    status: "error",
    headline: "On-Chain Check Interrupted",
    detail: firstPanelError || "Revert receipt was not confirmed.",
  };
}
