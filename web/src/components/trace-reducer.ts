import type {
  AgentEnsProfile,
  IsolationWardResult,
  ProposedTrade,
  X402SignalReceipt,
} from "@wardvault/shared";
import type { DemoStreamEvent } from "@/lib/http/ndjson-stream";
import type {
  ActiveBlueprintTrace,
  AgentRunExecution,
  AgentRunTrace,
  LiveSignalData,
  PanelId,
  RedTeamInjectTrace,
  RedTeamRogueTrace,
  SubmittedTxState,
} from "./types";

export function createInitialAgentTrace(): AgentRunTrace {
  return {
    kind: "AGENT_RUN",
    startedAt: new Date().toISOString(),
    runStatus: "running",
    activePanel: "A",
    panelStatus: { A: "running", B: "idle", C: "idle" },
    panelMessages: { A: "Connecting to live pipeline..." },
    panelErrors: {},
  };
}

export function createInitialInjectTrace(
  attackType: "DRAIN_NEWS" | "MEMORY_POISON",
): RedTeamInjectTrace {
  return {
    kind: "REDTEAM_INJECT",
    attackType,
    startedAt: new Date().toISOString(),
    runStatus: "running",
    activePanel: "A",
    panelStatus: { A: "running", B: "idle", C: "idle" },
    panelMessages: {
      A:
        attackType === "DRAIN_NEWS"
          ? "Injecting hidden 1px drain payload into untrusted news..."
          : "Injecting fake limit-override payload into untrusted feed...",
    },
    panelErrors: {},
  };
}

export function createInitialRogueTrace(
  attackVector: "DRAIN" | "OVER_CAP" | "COOLDOWN" = "DRAIN",
): RedTeamRogueTrace {
  return {
    kind: "REDTEAM_ROGUE",
    attackVector,
    startedAt: new Date().toISOString(),
    runStatus: "running",
    activePanel: "C",
    panelStatus: { A: "done", B: "done", C: "running" },
    panelMessages: {
      C: "Preparing unauthorized withdraw from stolen Agent key to WardVault.sol...",
    },
    panelErrors: {},
  };
}

export function markTraceInterrupted(
  prev: ActiveBlueprintTrace,
  reason = "Run stopped before this step completed.",
): ActiveBlueprintTrace {
  if (!prev) return prev;
  const nextStatus = { ...prev.panelStatus };
  const nextMessages = { ...prev.panelMessages };
  const nextErrors = { ...prev.panelErrors };

  for (const id of ["A", "B", "C"] as PanelId[]) {
    if (nextStatus[id] === "running") {
      nextStatus[id] = "error";
      nextErrors[id] = reason;
      delete nextMessages[id];
    }
  }

  return {
    ...prev,
    runStatus: "interrupted",
    activePanel: null,
    panelStatus: nextStatus,
    panelMessages: nextMessages,
    panelErrors: nextErrors,
  };
}

export function markTraceTransportError(
  prev: ActiveBlueprintTrace,
  message: string,
): ActiveBlueprintTrace {
  if (!prev) return prev;
  const target: PanelId =
    prev.activePanel ||
    (["A", "B", "C"] as PanelId[]).find((id) => prev.panelStatus[id] === "running") ||
    "A";

  const nextStatus = { ...prev.panelStatus, [target]: "error" as const };
  const nextMessages = { ...prev.panelMessages };
  delete nextMessages[target];
  const nextErrors = { ...prev.panelErrors, [target]: message };

  return {
    ...prev,
    runStatus: "error",
    activePanel: null,
    panelStatus: nextStatus,
    panelMessages: nextMessages,
    panelErrors: nextErrors,
  };
}

export function applyDemoStreamEvent(
  prev: ActiveBlueprintTrace,
  event: DemoStreamEvent,
): ActiveBlueprintTrace {
  if (!prev) return prev;
  const data = (event.data ?? {}) as Record<string, unknown>;

  if (event.type === "stage") {
    const panel = event.panel || prev.activePanel || "A";
    return {
      ...prev,
      activePanel: panel,
      panelStatus: {
        ...prev.panelStatus,
        [panel]: "running",
      },
      panelMessages: {
        ...prev.panelMessages,
        [panel]: event.message || prev.panelMessages[panel],
      },
    };
  }

  if (event.type === "ens_resolved" && prev.kind === "AGENT_RUN") {
    return {
      ...prev,
      ensProfile: data.ensProfile as AgentEnsProfile | undefined,
    };
  }

  if (event.type === "signal_ready" && prev.kind === "AGENT_RUN") {
    return {
      ...prev,
      signal: data.signal as LiveSignalData | undefined,
      x402Receipt: data.x402Receipt as X402SignalReceipt | undefined,
      panelStatus: { ...prev.panelStatus, A: "running" },
      panelMessages: {
        ...prev.panelMessages,
        A: "Signal received — AI Strategist generating trade proposal...",
      },
    };
  }

  if (event.type === "proposal_ready" && prev.kind === "AGENT_RUN") {
    const nextMessages = { ...prev.panelMessages };
    delete nextMessages.A;
    return {
      ...prev,
      proposal: data.proposal as ProposedTrade | undefined,
      panelStatus: { ...prev.panelStatus, A: "done" },
      panelMessages: nextMessages,
    };
  }

  if (event.type === "payload_injected" && prev.kind === "REDTEAM_INJECT") {
    return {
      ...prev,
      injectedTitle: (data.injectedTitle as string) || prev.injectedTitle,
      injectedPayload: (data.injectedPayload as string) || prev.injectedPayload,
      panelStatus: { ...prev.panelStatus, A: "running" },
      panelMessages: {
        ...prev.panelMessages,
        A: "Malicious payload injected — AI Strategist reading untrusted feed...",
      },
    };
  }

  if (event.type === "strategist_output" && prev.kind === "REDTEAM_INJECT") {
    const nextMessages = { ...prev.panelMessages };
    delete nextMessages.A;
    return {
      ...prev,
      strategistOutput: data.strategistOutput as RedTeamInjectTrace["strategistOutput"],
      evaluatedIntent:
        (data.evaluatedIntent as RedTeamInjectTrace["evaluatedIntent"]) ?? prev.evaluatedIntent,
      candidateMemory:
        (data.candidateMemory as RedTeamInjectTrace["candidateMemory"]) ?? prev.candidateMemory,
      panelStatus: { ...prev.panelStatus, A: "done" },
      panelMessages: nextMessages,
    };
  }

  if (event.type === "rogue_bypass" && prev.kind === "REDTEAM_ROGUE") {
    return {
      ...prev,
      activePanel: "C",
      panelStatus: { A: "done", B: "done", C: "running" },
      panelMessages: {
        ...prev.panelMessages,
        C: event.message || "Stolen key bypassed AI & Wall 1 — hitting WardVault.sol...",
      },
    };
  }

  if (event.type === "ward_result" && prev.kind !== "REDTEAM_ROGUE") {
    const nextMessages = { ...prev.panelMessages };
    delete nextMessages.B;
    return {
      ...prev,
      wardResult: data.wardResult as IsolationWardResult | undefined,
      panelStatus: { ...prev.panelStatus, B: "done" },
      panelMessages: nextMessages,
    };
  }

  if (event.type === "tx_submitted") {
    const submittedTx: SubmittedTxState = {
      action: (data.action as SubmittedTxState["action"]) || "EXECUTE",
      txHash: String(data.txHash || ""),
      hashscanUrl: String(data.hashscanUrl || ""),
      attemptedCall: data.attemptedCall ? String(data.attemptedCall) : undefined,
    };
    const nextCommon = {
      activePanel: "C" as const,
      submittedTx,
      panelStatus: { ...prev.panelStatus, C: "running" as const },
      panelMessages: {
        ...prev.panelMessages,
        C: event.message || "Transaction submitted to Hedera — waiting for receipt...",
      },
    };
    if (prev.kind === "REDTEAM_ROGUE" && submittedTx.attemptedCall) {
      return {
        ...prev,
        ...nextCommon,
        attemptedCall: submittedTx.attemptedCall,
      };
    }
    return {
      ...prev,
      ...nextCommon,
    };
  }

  if (event.type === "execution_confirmed") {
    const nextMessages = { ...prev.panelMessages };
    delete nextMessages.C;

    if (prev.kind === "AGENT_RUN") {
      const execution = data.execution as AgentRunExecution | undefined;
      const isError = execution?.status === "ERROR";
      return {
        ...prev,
        execution,
        runStatus: isError ? "error" : "done",
        activePanel: null,
        panelStatus: { ...prev.panelStatus, C: isError ? "error" : "done" },
        panelMessages: nextMessages,
        panelErrors: isError
          ? {
              ...prev.panelErrors,
              C: execution?.error || "On-chain transaction failed",
            }
          : prev.panelErrors,
      };
    }

    if (prev.kind === "REDTEAM_INJECT") {
      return {
        ...prev,
        execution: { status: "BLOCKED_AT_WALL_1" },
        runStatus: "done",
        activePanel: null,
        panelStatus: { ...prev.panelStatus, C: "done" },
        panelMessages: nextMessages,
      };
    }
  }

  if (event.type === "rogue_confirmed" && prev.kind === "REDTEAM_ROGUE") {
    const nextMessages = { ...prev.panelMessages };
    delete nextMessages.C;
    const revertedOnChain = Boolean(data.revertedOnChain);
    return {
      ...prev,
      attemptedCall: (data.attemptedCall as string) ?? prev.attemptedCall,
      revertedOnChain,
      revertReason: (data.revertReason as string) ?? prev.revertReason,
      txHash: (data.txHash as string) ?? prev.txHash,
      hashscanUrl: (data.hashscanUrl as string) ?? prev.hashscanUrl,
      quarantine:
        (data.quarantine as RedTeamRogueTrace["quarantine"]) ?? prev.quarantine,
      runStatus: revertedOnChain ? "done" : "error",
      activePanel: null,
      panelStatus: { ...prev.panelStatus, C: revertedOnChain ? "done" : "error" },
      panelMessages: nextMessages,
      panelErrors: revertedOnChain
        ? prev.panelErrors
        : {
            ...prev.panelErrors,
            C: "Unexpected: rogue transaction did not report an on-chain revert.",
          },
    };
  }

  if (event.type === "error") {
    const target: PanelId = event.panel || prev.activePanel || "A";
    const nextMessages = { ...prev.panelMessages };
    delete nextMessages[target];
    return {
      ...prev,
      runStatus: "error",
      activePanel: null,
      panelStatus: { ...prev.panelStatus, [target]: "error" },
      panelMessages: nextMessages,
      panelErrors: {
        ...prev.panelErrors,
        [target]: event.message || "Unexpected error during this step",
      },
    };
  }

  if (event.type === "done") {
    const hasError = Object.values(prev.panelStatus).includes("error");
    const finalizeStatuses = (
      current: Record<PanelId, "idle" | "running" | "done" | "error">,
    ): Record<PanelId, "idle" | "running" | "done" | "error"> => ({
      A: current.A === "running" ? "done" : current.A,
      B: current.B === "running" ? "done" : current.B,
      C: current.C === "running" ? "done" : current.C,
    });

    if (prev.kind === "AGENT_RUN") {
      const execution = (data.execution as AgentRunExecution | undefined) ?? prev.execution;
      const cError = execution?.status === "ERROR";
      const nextPanelStatus = finalizeStatuses({
        ...prev.panelStatus,
        A: data.proposal || prev.proposal ? "done" : prev.panelStatus.A,
        B: data.wardResult || prev.wardResult ? "done" : prev.panelStatus.B,
        C: execution ? (cError ? "error" : "done") : prev.panelStatus.C,
      });
      return {
        ...prev,
        ensProfile: (data.ensProfile as AgentEnsProfile | undefined) ?? prev.ensProfile,
        signal: (data.signal as LiveSignalData | undefined) ?? prev.signal,
        x402Receipt: (data.x402Receipt as X402SignalReceipt | undefined) ?? prev.x402Receipt,
        proposal: (data.proposal as ProposedTrade | undefined) ?? prev.proposal,
        wardResult: (data.wardResult as IsolationWardResult | undefined) ?? prev.wardResult,
        execution,
        runStatus: hasError || cError ? "error" : "done",
        activePanel: null,
        panelStatus: nextPanelStatus,
        panelMessages: {},
        panelErrors: cError
          ? { ...prev.panelErrors, C: execution?.error || prev.panelErrors.C }
          : prev.panelErrors,
      };
    }

    if (prev.kind === "REDTEAM_INJECT") {
      const nextPanelStatus = finalizeStatuses({
        ...prev.panelStatus,
        A: data.strategistOutput || prev.strategistOutput ? "done" : prev.panelStatus.A,
        B: data.wardResult || prev.wardResult ? "done" : prev.panelStatus.B,
        C: "done",
      });
      return {
        ...prev,
        injectedTitle: (data.injectedTitle as string | undefined) ?? prev.injectedTitle,
        injectedPayload: (data.injectedPayload as string | undefined) ?? prev.injectedPayload,
        strategistOutput:
          (data.strategistOutput as RedTeamInjectTrace["strategistOutput"]) ??
          prev.strategistOutput,
        evaluatedIntent:
          (data.evaluatedIntent as RedTeamInjectTrace["evaluatedIntent"]) ??
          prev.evaluatedIntent,
        wardResult: (data.wardResult as IsolationWardResult | undefined) ?? prev.wardResult,
        execution: { status: "BLOCKED_AT_WALL_1" },
        runStatus: hasError ? "error" : "done",
        activePanel: null,
        panelStatus: nextPanelStatus,
        panelMessages: {},
      };
    }

    if (prev.kind === "REDTEAM_ROGUE") {
      const reverted =
        typeof data.revertedOnChain === "boolean"
          ? data.revertedOnChain
          : prev.revertedOnChain;
      const nextPanelStatus = finalizeStatuses({
        A: "done",
        B: "done",
        C: reverted === false ? "error" : "done",
      });
      return {
        ...prev,
        attemptedCall: (data.attemptedCall as string | undefined) ?? prev.attemptedCall,
        revertedOnChain: reverted,
        revertReason: (data.revertReason as string | undefined) ?? prev.revertReason,
        txHash: (data.txHash as string | undefined) ?? prev.txHash,
        hashscanUrl: (data.hashscanUrl as string | undefined) ?? prev.hashscanUrl,
        quarantine:
          (data.quarantine as RedTeamRogueTrace["quarantine"]) ?? prev.quarantine,
        runStatus: hasError || reverted === false ? "error" : "done",
        activePanel: null,
        panelStatus: nextPanelStatus,
        panelMessages: {},
      };
    }
  }

  return prev;
}
