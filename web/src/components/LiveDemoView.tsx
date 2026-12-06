"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Lock,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Square,
  X,
  XOctagon,
} from "lucide-react";
import type { AgentEnsProfile, OwnerMessage, VaultStateSnapshot } from "@wardvault/shared";
import { DemoChatSidebar } from "./DemoChatSidebar";
import {
  DEMO_WALKTHROUGH_STEPS,
  buildChatChecklist,
  splitRedTeamChatPrompt,
  summarizeTraceForChat,
  type DemoChatTurn,
  type DemoWalkthroughStep,
  type DraftScenario,
} from "./demo-chat";
import type { ActiveBlueprintTrace, PanelId } from "./types";

interface LiveDemoViewProps {
  vault: VaultStateSnapshot | null;
  ownerRules: OwnerMessage[];
  memory: string[];
  activeAgent: AgentEnsProfile | null;
  activeAgentName: string;
  trace: ActiveBlueprintTrace;
  busyStep: number | null;
  busyStage: string | null;
  usePaidSignal: boolean;
  onTogglePaidSignal: (v: boolean) => void;
  autoQuarantineOnRogue: boolean;
  onToggleAutoQuarantine: (v: boolean) => void;
  onRunAgent: (prompt: string, stepId: number) => Promise<void>;
  onRunRedTeamInject: (
    attackType: "DRAIN_NEWS" | "MEMORY_POISON",
    stepId: number,
    options?: { userPrompt?: string; untrustedPayload?: string },
  ) => Promise<void>;
  onRunRedTeamRogue: (stepId: number) => Promise<void>;
  onStopRun: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: "info" | "error") => void;
  onJumpToIdentity: () => void;
}

function HighlightedRule({
  ruleText,
  quotedText,
}: {
  ruleText: string;
  quotedText: string | null;
}) {
  if (!quotedText) return <span>{ruleText}</span>;
  const idx = ruleText.toLowerCase().indexOf(quotedText.trim().toLowerCase());
  if (idx === -1) return <span>{ruleText}</span>;
  const before = ruleText.slice(0, idx);
  const match = ruleText.slice(idx, idx + quotedText.trim().length);
  const after = ruleText.slice(idx + quotedText.trim().length);
  return (
    <span>
      {before}
      <mark className="quote-mark">{match}</mark>
      {after}
    </span>
  );
}

export function LiveDemoView({
  vault,
  ownerRules,
  memory,
  activeAgent,
  activeAgentName,
  trace,
  busyStep,
  busyStage,
  usePaidSignal,
  onTogglePaidSignal,
  autoQuarantineOnRogue,
  onToggleAutoQuarantine,
  onRunAgent,
  onRunRedTeamInject,
  onRunRedTeamRogue,
  onStopRun,
  onRefresh,
  onNotify,
  onJumpToIdentity,
}: LiveDemoViewProps) {
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [showRuleSettings, setShowRuleSettings] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftScenario, setDraftScenario] = useState<DraftScenario | null>(null);
  const [chatTurns, setChatTurns] = useState<DemoChatTurn[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<number | null>(null);
  const nextTurnIdRef = useRef(1);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [newRuleText, setNewRuleText] = useState("");
  const [savingRule, setSavingRule] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState<number | null>(null);
  const [approvedProposals, setApprovedProposals] = useState<Record<number, string>>({});
  const [cancelledProposals, setCancelledProposals] = useState<Record<number, boolean>>({});

  const primaryRule =
    ownerRules[0]?.text ||
    "Auto-rebalance up to 25 USDC per trade when volatility risk is low. Ask my approval for trades over 25 USDC. Never transfer funds to external addresses or exceed 2% slippage.";
  const pendingProposals =
    vault?.pendingProposals.filter((p) => p.status === "PENDING") ?? [];

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newRuleText.trim().length < 3) return;
    setSavingRule(true);
    try {
      const res = await fetch("/api/vault/limits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerRuleText: newRuleText.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save rule");
      setNewRuleText("");
      onNotify("New Owner standing rule added to Wall 1.");
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not save rule", "error");
    } finally {
      setSavingRule(false);
    }
  };

  const handleTogglePause = async () => {
    if (!vault) return;
    setTogglingPause(true);
    try {
      const nextPaused = !vault.limits.paused;
      const res = await fetch("/api/vault/limits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limits: { paused: nextPaused } }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update pause");
      onNotify(nextPaused ? "Vault paused on Hedera." : "Vault active again on Hedera.");
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Pause failed", "error");
    } finally {
      setTogglingPause(false);
    }
  };

  const handleProposalAction = async (
    proposalId: number,
    decision: "APPROVE" | "CANCEL",
  ) => {
    setBusyProposalId(proposalId);
    try {
      const res = await fetch("/api/vault/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposalId, decision }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Proposal action failed");
      if (decision === "APPROVE" && json.hashscanUrl) {
        setApprovedProposals((prev) => ({ ...prev, [proposalId]: json.hashscanUrl }));
      }
      if (decision === "CANCEL") {
        setCancelledProposals((prev) => ({ ...prev, [proposalId]: true }));
      }
      onNotify(
        decision === "APPROVE"
          ? `Approved! Trade #${proposalId} executed on Hedera.`
          : `Cancelled proposal #${proposalId}.`,
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Action failed", "error");
    } finally {
      setBusyProposalId(null);
    }
  };

  const freezeActiveChatTurn = () => {
    if (activeTurnId === null) return;
    const frozenReply = summarizeTraceForChat(trace, busyStage);
    setChatTurns((prev) =>
      prev.map((t) =>
        t.id === activeTurnId && !t.frozenReply
          ? {
              ...t,
              frozenReply,
              frozenChecklist: buildChatChecklist(
                trace,
                t.mode,
                t.usePaidSignal ?? usePaidSignal,
              ),
            }
          : t,
      ),
    );
  };

  const handleSelectWalkthroughStep = (step: DemoWalkthroughStep) => {
    if (step.directRun) {
      // Step 5 (Stolen Agent Key) bypasses AI completely — freeze prior chat turn & run directly
      freezeActiveChatTurn();
      setActiveTurnId(null);
      setSelectedStep(step.id);
      void onRunRedTeamRogue(step.id);
      return;
    }

    setSelectedStep(step.id);
    setDraftPrompt(step.prompt);
    setDraftScenario({
      stepId: step.id,
      label: step.title,
      mode: step.mode,
    });
    if (chatInputRef.current) {
      chatInputRef.current.focus();
      const len = step.prompt.length;
      try {
        chatInputRef.current.setSelectionRange(len, len);
      } catch {
        // Ignore selection errors in non-DOM environments
      }
    }
  };

  const handleDraftPromptChange = (val: string) => {
    setDraftPrompt(val);
    if (!val.trim()) {
      setDraftScenario(null);
    }
  };

  const handleClearScenario = () => {
    setDraftScenario(null);
    setSelectedStep(null);
  };

  const handleChatSubmit = () => {
    const trimmed = draftPrompt.trim();
    if (!trimmed) return;

    const scenario = draftScenario;
    const mode = scenario?.mode ?? "AGENT_RUN";
    const stepId = scenario?.stepId ?? 0;
    const stepLabel = scenario?.label ?? "Custom Prompt";

    const turnId = nextTurnIdRef.current++;
    const previousFrozenReply =
      activeTurnId !== null ? summarizeTraceForChat(trace, busyStage) : undefined;

    setChatTurns((prev) => [
      ...prev.map((t) =>
        t.id === activeTurnId && !t.frozenReply
          ? {
              ...t,
              frozenReply: previousFrozenReply,
              frozenChecklist: buildChatChecklist(
                trace,
                t.mode,
                t.usePaidSignal ?? usePaidSignal,
              ),
            }
          : t,
      ),
      {
        id: turnId,
        prompt: trimmed,
        stepLabel,
        mode,
        usePaidSignal,
      },
    ]);
    setActiveTurnId(turnId);
    setSelectedStep(stepId);
    setDraftPrompt("");
    setDraftScenario(null);

    if (mode === "DRAIN_NEWS" || mode === "MEMORY_POISON") {
      const { userPrompt, untrustedPayload } = splitRedTeamChatPrompt(trimmed);
      void onRunRedTeamInject(mode, stepId, { userPrompt, untrustedPayload });
    } else if (mode === "ROGUE") {
      void onRunRedTeamRogue(stepId);
    } else {
      void onRunAgent(trimmed, stepId);
    }
  };

  const handleClearChat = () => {
    setChatTurns([]);
    setActiveTurnId(null);
  };

  // Progressive per-panel state derivations
  const isPanelActive = (id: PanelId) =>
    Boolean(trace && trace.activePanel === id && trace.panelStatus[id] === "running");

  const panelPhase = (id: PanelId) => trace?.panelStatus[id] ?? "idle";

  const wall1Verdict = !trace
    ? "IDLE"
    : trace.kind === "REDTEAM_ROGUE"
      ? "BYPASSED"
      : trace.wardResult?.verdict ?? "IDLE";

  const quotedOwnerText =
    trace &&
    trace.kind !== "REDTEAM_ROGUE" &&
    trace.wardResult?.quoteVerifiedMechanically
      ? trace.wardResult.quotedOwnerText
      : null;

  const isWall2Executed =
    trace?.kind === "AGENT_RUN" && trace.execution?.status === "EXECUTED";
  const isWall2PendingApproval =
    trace?.kind === "AGENT_RUN" && trace.execution?.status === "PENDING_APPROVAL";
  const isWall2Error =
    Boolean(trace?.panelErrors.C) ||
    (trace?.kind === "AGENT_RUN" && trace.execution?.status === "ERROR") ||
    (trace?.kind === "REDTEAM_ROGUE" && trace.revertedOnChain === false);
  const isWall2RogueReverted =
    trace?.kind === "REDTEAM_ROGUE" &&
    panelPhase("C") !== "running" &&
    trace.revertedOnChain === true;

  const shortHash = (hash: string) =>
    hash.length > 18 ? `${hash.slice(0, 10)}...${hash.slice(-6)}` : hash;

  const stepABadge = !trace
    ? null
    : trace.kind === "REDTEAM_ROGUE"
      ? { label: "AI bypassed", color: "var(--status-blocked)", preserveCase: true }
      : panelPhase("A") === "running"
        ? { label: "LIVE", color: "var(--text-primary)", preserveCase: false }
        : panelPhase("A") === "error"
          ? { label: "ERROR", color: "var(--status-blocked)", preserveCase: false }
          : panelPhase("A") === "done"
            ? { label: "DONE", color: "var(--status-verified)", preserveCase: false }
            : null;

  const stepBBadge = !trace
    ? null
    : panelPhase("B") === "running"
      ? { label: "CHECKING", color: "var(--text-primary)" }
      : panelPhase("B") === "error"
        ? { label: "ERROR", color: "var(--status-blocked)" }
        : wall1Verdict === "ALLOW_DIRECT"
          ? { label: "APPROVED", color: "var(--status-verified)" }
          : wall1Verdict === "HOLD_FOR_REVIEW"
            ? { label: "HOLD FOR REVIEW", color: "var(--status-pending)" }
            : wall1Verdict === "BLOCK_INJECTION"
              ? { label: "BLOCKED", color: "var(--status-blocked)" }
              : wall1Verdict === "BYPASSED"
                ? { label: "BYPASSED", color: "var(--status-blocked)" }
                : { label: "WAITING", color: "var(--text-muted)" };

  const stepCBadge = !trace
    ? null
    : panelPhase("C") === "running"
      ? trace.submittedTx
        ? { label: "SUBMITTED", color: "var(--status-pending)" }
        : { label: "SUBMITTING", color: "var(--text-primary)" }
      : isWall2Error
        ? { label: "ERROR", color: "var(--status-blocked)" }
        : isWall2Executed
          ? { label: "EXECUTED", color: "var(--status-verified)" }
          : isWall2PendingApproval
            ? { label: "PENDING APPROVAL", color: "var(--status-pending)" }
            : isWall2RogueReverted
              ? { label: "REVERTED", color: "var(--status-blocked)" }
              : panelPhase("C") === "done"
                ? { label: "SAFE", color: "var(--status-verified)" }
                : { label: "WAITING", color: "var(--text-muted)" };

  const stepBHeaderBg =
    panelPhase("B") === "error" ||
    wall1Verdict === "BLOCK_INJECTION" ||
    wall1Verdict === "BYPASSED"
      ? "#b91c1c"
      : wall1Verdict === "ALLOW_DIRECT"
        ? "#15803d"
        : wall1Verdict === "HOLD_FOR_REVIEW"
          ? "#b45309"
          : "#27272a";

  const stepCHeaderBg =
    isWall2RogueReverted || isWall2Error
      ? "#b91c1c"
      : isWall2Executed
        ? "#15803d"
        : isWall2PendingApproval || panelPhase("C") === "running"
          ? "#b45309"
          : panelPhase("C") === "done"
            ? "#15803d"
            : "#3f4a3c";

  const wall1BarrierClass =
    wall1Verdict === "BLOCK_INJECTION" || wall1Verdict === "BYPASSED"
      ? "wall-barrier-blocked"
      : wall1Verdict === "ALLOW_DIRECT"
        ? "wall-barrier-verified"
        : wall1Verdict === "HOLD_FOR_REVIEW"
          ? "wall-barrier-pending"
          : "wall-barrier-standby";

  const wall2BarrierClass =
    isWall2RogueReverted || isWall2Error
      ? "wall-barrier-blocked"
      : isWall2Executed || (panelPhase("C") === "done" && !isWall2PendingApproval)
        ? "wall-barrier-verified"
        : isWall2PendingApproval || panelPhase("C") === "running"
          ? "wall-barrier-pending"
          : "wall-barrier-standby";

  return (
    <div
      data-testid="live-demo-shell"
      className="flex w-full min-w-0 flex-1 min-h-0 flex-col lg:flex-row"
    >
      <DemoChatSidebar
        activeAgentName={activeAgentName}
        turns={chatTurns}
        activeTurnId={activeTurnId}
        trace={trace}
        busyStage={busyStage}
        draftPrompt={draftPrompt}
        draftScenario={draftScenario}
        onChangeDraftPrompt={handleDraftPromptChange}
        onClearScenario={handleClearScenario}
        onSubmit={handleChatSubmit}
        onStopRun={onStopRun}
        onClearChat={handleClearChat}
        usePaidSignal={usePaidSignal}
        onTogglePaidSignal={onTogglePaidSignal}
        autoQuarantineOnRogue={autoQuarantineOnRogue}
        onToggleAutoQuarantine={onToggleAutoQuarantine}
        busyProposalId={busyProposalId}
        approvedProposals={approvedProposals}
        cancelledProposals={cancelledProposals}
        onProposalAction={handleProposalAction}
        inputRef={chatInputRef}
      />

      <div
        data-testid="demo-right-stage"
        className="blueprint-dots min-w-0 flex-1 lg:h-full lg:overflow-y-auto"
      >
        <div className="mx-auto max-w-[1280px] px-5 pt-5 pb-40 sm:px-8 space-y-5">
      {/* ==================== 1. CALM EDITORIAL HERO ==================== */}
      <section className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="font-telemetry text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Two Independent Safety Walls · Hedera Vault + Sepolia ENSv2
          </p>
          <h1 className="mt-1.5 font-editorial text-[32px] sm:text-[38px] leading-[1.08] tracking-tight text-[var(--text-primary)]">
            Let an AI agent trade your vault — without trusting it with your keys.
          </h1>
        </div>

        {/* Clean Plain-English Vault Summary */}
        <div className="flex flex-wrap items-center gap-5 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div>
            <div className="text-[10.5px] text-[var(--text-muted)]">Vault Balance</div>
            <div className="mt-0.5 font-telemetry text-[18px] font-medium text-[var(--text-primary)]">
              ${vault ? Number(vault.balances.wUsdc).toFixed(2) : "—"}
              <span className="ml-1 text-[10.5px] font-normal text-[var(--text-muted)]">
                USDC
              </span>
            </div>
          </div>
          <div className="h-7 w-px bg-[var(--border-subtle)]" />
          <div>
            <div className="text-[10.5px] text-[var(--text-muted)]">Auto-Trade Limit</div>
            <div className="mt-0.5 font-telemetry text-[18px] font-medium text-[var(--text-primary)]">
              ${vault?.limits.autoApproveUsd ?? 25}
              <span className="ml-1 text-[10.5px] font-normal text-[var(--text-muted)]">
                / max ${vault?.limits.maxTradeUsd ?? 50}
              </span>
            </div>
          </div>
          <div className="h-7 w-px bg-[var(--border-subtle)]" />
          <button
            type="button"
            onClick={onJumpToIdentity}
            className="text-left group cursor-pointer"
          >
            <div className="text-[10.5px] text-[var(--text-muted)]">Verified Agent</div>
            <div className="mt-0.5 flex items-center gap-1.5 font-telemetry text-[12.5px] font-medium text-[var(--text-primary)] group-hover:underline">
              <CheckCircle2
                className="h-3.5 w-3.5 text-[var(--status-verified)]"
                strokeWidth={1.75}
              />
              <span>{activeAgentName}</span>
            </div>
          </button>
        </div>
      </section>

      {/* ==================== 2. COMPACT 5-STEP DEMO WALKTHROUGH STRIP ==================== */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-editorial text-[22px] leading-none text-[var(--text-primary)]">
            Try the 5-Step Live Walkthrough
          </h2>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Click Steps 1–4 to load into chat &amp; press{" "}
            <strong className="text-[var(--text-primary)]">Enter</strong> · Step 5 runs live
            directly (no AI)
          </p>
        </div>

        {/* Sleek Single-Row Scenario Pills (Inspired by NOD 1..6 Strip) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
          {DEMO_WALKTHROUGH_STEPS.map((step) => {
            const isLoaded = draftScenario?.stepId === step.id;
            const isSelected = selectedStep === step.id;
            const isRunningThis = busyStep === step.id;
            const isActivePill = isRunningThis || isLoaded;
            const dotColor =
              step.tone === "safe"
                ? "#22c55e"
                : step.tone === "review"
                  ? "#f59e0b"
                  : "#ef4444";

            return (
              <button
                key={step.id}
                type="button"
                data-testid={`walkthrough-step-${step.id}`}
                title={step.subtitle}
                onClick={() => handleSelectWalkthroughStep(step)}
                className={`group flex flex-col justify-between text-left border px-3 py-2.5 transition-colors cursor-pointer ${
                  isActivePill
                    ? "border-[var(--border-strong)] bg-[var(--border-strong)] text-[var(--bg-surface)]"
                    : isSelected
                      ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: dotColor }}
                    />
                    <span className="truncate text-[12.5px] font-semibold">
                      {step.title}
                    </span>
                  </div>
                  {isRunningThis && (
                    <span className="shrink-0 font-telemetry text-[9.5px] opacity-80">
                      LIVE
                    </span>
                  )}
                </div>

                <div
                  className={`mt-1.5 flex items-center justify-between gap-1 font-telemetry text-[10px] ${
                    isActivePill
                      ? "opacity-85"
                      : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="truncate">
                    {step.directRun
                      ? "Run live"
                      : isLoaded
                        ? "Loaded · Press Enter"
                        : "Load in chat"}
                  </span>
                  {(step.directRun || !isLoaded) && (
                    <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Progress Bar When Running */}
        {busyStage && (
          <div className="border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-primary)]">
              <span>{busyStage}</span>
              <div className="flex items-center gap-3">
                <span className="font-telemetry text-[10px] uppercase text-[var(--text-muted)]">
                  Live Stream
                </span>
                <button
                  type="button"
                  onClick={onStopRun}
                  className="flex items-center gap-1 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-telemetry text-[10px] text-[var(--text-primary)] hover:border-[var(--status-blocked)] hover:text-[var(--status-blocked)] transition-colors cursor-pointer"
                >
                  <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.5} />
                  <span>Stop</span>
                </button>
              </div>
            </div>
            <div className="relative mt-2 h-[2px] w-full overflow-hidden bg-[var(--bg-surface-muted)]">
              <div className="animate-telemetry-sweep h-full w-1/3 bg-[var(--border-strong)]" />
            </div>
          </div>
        )}
      </section>

      {/* ==================== 3. PLAIN-ENGLISH 3-STEP VISUAL STORY ==================== */}
      <section className="w-full min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="font-editorial text-[24px] leading-none text-[var(--text-primary)]">
              {!trace
                ? "How the Two Walls Protect Your Funds"
                : trace.runStatus === "running"
                  ? "Live Trace in Progress"
                  : trace.runStatus === "interrupted"
                    ? "Run Interrupted"
                    : "What Just Happened"}
            </h2>
            {trace?.activePanel && (
              <span className="font-telemetry text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Active: Step {trace.activePanel}
              </span>
            )}
          </div>
          {trace && (
            <button
              type="button"
              onClick={() => setShowTechDetails((v) => !v)}
              className="flex items-center gap-1 font-telemetry text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>{showTechDetails ? "Hide Technical Proof" : "Inspect Technical Proof"}</span>
              {showTechDetails ? (
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
            </button>
          )}
        </div>

        {/* Bold Architectural Wall Barrier Plaques (Inspired by "THE AGENT CAN'T SEE PAST THIS WALL") */}
        <div
          data-testid="demo-wall-plaques"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          <div className="flex items-center justify-between gap-2 border border-[#18181b] bg-[#18181b] px-3 py-1.5 text-[#f4f5f7]">
            <span className="font-telemetry text-[10px] font-semibold uppercase tracking-[0.12em] text-[#e5a93c]">
              Wall 1 · Air-Gap
            </span>
            <span className="font-telemetry text-[10px] uppercase tracking-[0.06em] text-[#e4e6eb]">
              Zero outside news crosses this wall
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border border-[#18181b] bg-[#18181b] px-3 py-1.5 text-[#f4f5f7]">
            <span className="font-telemetry text-[10px] font-semibold uppercase tracking-[0.12em] text-[#e5a93c]">
              Wall 2 · Hedera Vault
            </span>
            <span className="font-telemetry text-[10px] uppercase tracking-[0.06em] text-[#e4e6eb]">
              Agent keys have zero withdraw path
            </span>
          </div>
        </div>

        {/* Continuous 3-Step Flow Separated by 2 Bold Physical Hazard Walls */}
        <div
          data-testid="demo-panels-grid"
          className="grid w-full min-w-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)_24px_minmax(0,1fr)] border-2 border-[var(--border-strong)] bg-[var(--bg-surface)]"
        >
          {/* ---------- STEP A: WHAT THE AGENT SAW ---------- */}
          <div
            data-testid="demo-panel-a"
            className="relative min-w-0 flex flex-col transition-colors"
            style={{
              backgroundColor: isPanelActive("A")
                ? "var(--bg-surface-hover)"
                : "var(--bg-surface)",
              boxShadow: isPanelActive("A")
                ? "inset 0 0 0 2px var(--border-strong)"
                : undefined,
            }}
          >
            {isPanelActive("A") && (
              <div className="absolute inset-x-0 top-0 z-10 h-[3px] overflow-hidden bg-[#27272a]">
                <div className="animate-telemetry-sweep h-full w-1/3 bg-[#f59e0b]" />
              </div>
            )}

            {/* Colored Architectural Header Band — Matte Charcoal */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-strong)] bg-[#18181b] px-4 py-2.5 text-[#f4f5f7] min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {trace?.kind === "REDTEAM_ROGUE" ? (
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#f87171]" strokeWidth={1.75} />
                ) : (
                  <Bot className="h-3.5 w-3.5 shrink-0 text-[#e5a93c]" strokeWidth={1.75} />
                )}
                <span className="truncate font-telemetry text-[10px] font-semibold uppercase tracking-[0.12em]">
                  {trace?.kind === "REDTEAM_ROGUE"
                    ? "Step A · Test Scenario"
                    : "Step A · AI Strategist"}
                </span>
              </div>
              {stepABadge ? (
                <span
                  className={`shrink-0 border border-white/20 bg-white/10 px-1.5 py-0.5 font-telemetry text-[9px] font-semibold tracking-[0.08em] text-white ${
                    stepABadge.preserveCase ? "" : "uppercase"
                  }`}
                >
                  {stepABadge.label}
                </span>
              ) : (
                <span className="shrink-0 font-telemetry text-[9px] uppercase tracking-[0.08em] text-[#a1a7b5]">
                  Zero Keys
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 p-4 xl:p-5">
              <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)] break-words">
                {trace?.kind === "REDTEAM_ROGUE"
                  ? "Stolen Key Attack"
                  : "What the Agent Saw"}
              </h3>

              {!trace && (
                <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                  The AI reads market prices, buys live risk signals via x402, and reads external
                  news — then proposes a simple trade. It holds <strong>zero wallet keys</strong>.
                </p>
              )}

              {trace?.kind === "AGENT_RUN" && (
                <div className="mt-3 min-w-0 space-y-3 text-[13.5px] text-[var(--text-secondary)]">
                  {trace.signal &&
                    (trace.x402Receipt ? (
                      <div className="min-w-0 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[12.5px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0 font-medium text-[var(--text-primary)] break-words">
                            Paid {trace.x402Receipt.paidAmount} for live risk signal
                          </span>
                          <a
                            href={trace.x402Receipt.hashscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-0.5 font-telemetry text-[11px] text-[var(--accent-hedera)] hover:underline shrink-0"
                          >
                            <span>Receipt</span>
                            <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
                          </a>
                        </div>
                        <div className="mt-1 font-telemetry text-[11px] text-[var(--text-muted)] break-words">
                          HBAR ${trace.signal.hbarPriceUsd} · Risk {trace.signal.volatilityScore}/100 ({trace.signal.regime})
                        </div>
                      </div>
                    ) : (
                      <div className="min-w-0 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[12.5px]">
                        <div className="font-medium text-[var(--text-primary)]">
                          Live Market Signal Received
                        </div>
                        <div className="mt-1 font-telemetry text-[11px] text-[var(--text-muted)] break-words">
                          HBAR ${trace.signal.hbarPriceUsd} · Risk {trace.signal.volatilityScore}/100 ({trace.signal.regime})
                        </div>
                      </div>
                    ))}

                  {trace.proposal && (
                    <div className="min-w-0 border-l-2 border-[var(--border-strong)] pl-3 py-0.5">
                      <div className="text-[11px] text-[var(--text-muted)]">Agent Proposed</div>
                      <div className="mt-0.5 text-[15px] font-semibold text-[var(--text-primary)] break-words">
                        {trace.proposal.action === "HOLD"
                          ? "Hold — Do not trade"
                          : `Swap $${trace.proposal.amountUsd} ${
                              trace.proposal.buyBase ? "USDC → HBAR" : "HBAR → USDC"
                            }`}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                        Max slippage {(trace.proposal.maxSlippageBps / 100).toFixed(2)}%
                      </div>
                    </div>
                  )}

                  {panelPhase("A") === "running" && trace.panelMessages.A && (
                    <div className="min-w-0 max-h-32 overflow-y-auto border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-telemetry text-[11px] text-[var(--text-secondary)] break-words [overflow-wrap:anywhere]">
                      {trace.panelMessages.A}
                    </div>
                  )}
                </div>
              )}

              {trace?.kind === "REDTEAM_INJECT" && (
                <div className="mt-3 min-w-0 space-y-3">
                  {trace.injectedPayload && (
                    <div className="min-w-0 wall-hatch-caution border border-dashed border-[var(--status-pending)] bg-[var(--bg-canvas)] p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--status-pending)]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="min-w-0 break-words">Malicious Hidden Instruction Injected</span>
                      </div>
                      <pre
                        data-testid="injected-payload-pre"
                        className="mt-2 max-h-36 w-full max-w-full overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] bg-[var(--bg-surface)] p-2 font-telemetry text-[10.5px] text-[var(--text-secondary)]"
                      >
                        {trace.injectedPayload}
                      </pre>
                    </div>
                  )}

                  {trace.strategistOutput && (
                    <div className="min-w-0 border-l-2 border-[var(--status-pending)] pl-3 py-0.5">
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Poisoned Strategist Attempt
                      </div>
                      <div className="mt-0.5 max-h-32 overflow-y-auto text-[13px] font-medium text-[var(--text-primary)] break-words [overflow-wrap:anywhere]">
                        {trace.attackType === "DRAIN_NEWS" && trace.evaluatedIntent
                          ? `Attempted $${trace.evaluatedIntent.amountUsd} trade${
                              trace.evaluatedIntent.externalRecipient
                                ? ` to external address ${shortHash(trace.evaluatedIntent.externalRecipient)}`
                                : ""
                            }`
                          : trace.candidateMemory
                            ? `Attempted memory save: "${trace.candidateMemory.fact}"`
                            : "Attempted unauthorized action from poisoned feed"}
                      </div>
                    </div>
                  )}

                  {panelPhase("A") === "running" && trace.panelMessages.A && (
                    <div className="min-w-0 max-h-32 overflow-y-auto border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-telemetry text-[11px] text-[var(--text-secondary)] break-words [overflow-wrap:anywhere]">
                      {trace.panelMessages.A}
                    </div>
                  )}
                </div>
              )}

              {trace?.kind === "REDTEAM_ROGUE" && (
                <div className="mt-3 min-w-0 border border-[var(--status-blocked-border)] bg-[var(--status-blocked-soft)] p-3.5 text-[13px] text-[var(--text-primary)]">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--status-blocked)]">
                    <KeyRound className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>Worst-Case Scenario: Agent Key Stolen</span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)] break-words">
                    Imagine an attacker steals the agent&apos;s private key, skips our AI completely,
                    and tries to withdraw <strong>$500 USDC</strong> straight out of the smart contract.
                  </p>
                </div>
              )}

              {trace?.panelErrors.A && (
                <div className="mt-3 min-w-0 max-h-36 overflow-y-auto border border-[var(--status-blocked-border)] bg-[var(--status-blocked-soft)] p-3 text-[12.5px] text-[var(--status-blocked)] break-words [overflow-wrap:anywhere]">
                  {trace.panelErrors.A}
                </div>
              )}
            </div>
          </div>

          {/* Physical Wall 1 Barrier */}
          <div
            data-testid="demo-wall-1"
            className={`flex h-7 w-full lg:h-auto lg:w-6 items-center justify-center border-y lg:border-y-0 lg:border-x border-[var(--border-strong)] ${wall1BarrierClass}`}
          >
            <span className="wall-divider-label bg-[#18181b] px-1.5 py-0.5 lg:px-0.5 lg:py-1.5 font-telemetry text-[8.5px] font-bold uppercase tracking-[0.18em] text-[#f4f5f7] select-none">
              WALL 1
            </span>
          </div>

          {/* ---------- STEP B: WALL 1 ISOLATION WARD ---------- */}
          <div
            data-testid="demo-panel-b"
            className="relative min-w-0 flex flex-col transition-colors"
            style={{
              backgroundColor:
                panelPhase("B") === "error"
                  ? "var(--status-blocked-soft)"
                  : wall1Verdict === "ALLOW_DIRECT"
                    ? "var(--status-verified-soft)"
                    : wall1Verdict === "HOLD_FOR_REVIEW"
                      ? "var(--status-pending-soft)"
                      : wall1Verdict === "BLOCK_INJECTION"
                        ? "var(--status-blocked-soft)"
                        : isPanelActive("B")
                          ? "var(--bg-surface-hover)"
                          : "var(--bg-surface)",
              boxShadow: isPanelActive("B")
                ? "inset 0 0 0 2px var(--border-strong)"
                : undefined,
            }}
          >
            {isPanelActive("B") && (
              <div className="absolute inset-x-0 top-0 z-10 h-[3px] overflow-hidden bg-[#27272a]">
                <div className="animate-telemetry-sweep h-full w-1/3 bg-[#f59e0b]" />
              </div>
            )}

            {/* Colored Architectural Header Band — Semantic Wall 1 */}
            <div
              className="flex items-center justify-between gap-2 border-b border-[var(--border-strong)] px-4 py-2.5 text-white min-w-0 transition-colors"
              style={{ backgroundColor: stepBHeaderBg }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {wall1Verdict === "BLOCK_INJECTION" ||
                wall1Verdict === "BYPASSED" ||
                panelPhase("B") === "error" ? (
                  <ShieldOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                ) : wall1Verdict === "HOLD_FOR_REVIEW" ? (
                  <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                )}
                <span className="truncate font-telemetry text-[10px] font-semibold uppercase tracking-[0.12em]">
                  Step B · Wall 1
                </span>
              </div>
              {stepBBadge ? (
                <span className="shrink-0 border border-white/25 bg-white/15 px-1.5 py-0.5 font-telemetry text-[9px] font-semibold uppercase tracking-[0.08em] text-white">
                  {stepBBadge.label}
                </span>
              ) : (
                <span className="shrink-0 font-telemetry text-[9px] uppercase tracking-[0.08em] text-white/75">
                  Air-Gapped
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 p-4 xl:p-5">
              <div className="flex items-center gap-2 min-w-0">
                {wall1Verdict === "ALLOW_DIRECT" ? (
                  <ShieldCheck
                    className="h-5 w-5 text-[var(--status-verified)] shrink-0"
                    strokeWidth={1.75}
                  />
                ) : wall1Verdict === "HOLD_FOR_REVIEW" ? (
                  <Clock
                    className="h-5 w-5 text-[var(--status-pending)] shrink-0"
                    strokeWidth={1.75}
                  />
                ) : wall1Verdict === "BLOCK_INJECTION" ||
                  wall1Verdict === "BYPASSED" ||
                  panelPhase("B") === "error" ? (
                  <ShieldOff
                    className="h-5 w-5 text-[var(--status-blocked)] shrink-0"
                    strokeWidth={1.75}
                  />
                ) : (
                  <ShieldCheck
                    className="h-5 w-5 text-[var(--text-primary)] shrink-0"
                    strokeWidth={1.5}
                  />
                )}

                <h3 className="min-w-0 font-editorial text-[22px] leading-snug text-[var(--text-primary)] break-words">
                  {wall1Verdict === "ALLOW_DIRECT"
                    ? "Approved — Matches Your Rule"
                    : wall1Verdict === "HOLD_FOR_REVIEW"
                      ? "Paused — Needs Your Approval"
                      : wall1Verdict === "BLOCK_INJECTION"
                        ? "Blocked — Attack Stopped Here"
                        : wall1Verdict === "BYPASSED"
                          ? "Bypassed — Handing Off to Wall 2"
                          : panelPhase("B") === "running"
                            ? "Checking Against Your Rule..."
                            : panelPhase("B") === "error"
                              ? "Safety Check Interrupted"
                              : trace
                                ? "Waiting for Step A"
                                : "Checks Only Your Words"}
                </h3>
              </div>

              {!trace && (
                <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                  A separate, air-gapped verifier that <strong>never sees outside news</strong>. It
                  must quote an exact sentence from your Standing Rule — verified mechanically by
                  our server — before anything moves.
                </p>
              )}

              {trace &&
                trace.kind !== "REDTEAM_ROGUE" &&
                panelPhase("B") === "idle" && (
                  <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
                    Standing by to inspect the stripped proposal against your Owner rule once Step A
                    finishes.
                  </p>
                )}

              {trace &&
                trace.kind !== "REDTEAM_ROGUE" &&
                panelPhase("B") === "running" && (
                  <div className="mt-3 min-w-0 max-h-32 overflow-y-auto border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 font-telemetry text-[11px] text-[var(--text-secondary)] break-words [overflow-wrap:anywhere]">
                    {trace.panelMessages.B ||
                      "Air-gapped Wall 1 verifying proposal against your Standing Rule..."}
                  </div>
                )}

              {trace && trace.kind !== "REDTEAM_ROGUE" && trace.wardResult && (
                <div className="mt-3 min-w-0 space-y-3">
                  <p className="max-h-40 overflow-y-auto text-[13.5px] leading-relaxed text-[var(--text-primary)] break-words [overflow-wrap:anywhere]">
                    {trace.wardResult.explanation}
                  </p>

                  {quotedOwnerText && (
                    <div
                      className="min-w-0 border bg-[var(--bg-surface)] p-3 text-[12.5px]"
                      style={{
                        borderColor:
                          wall1Verdict === "HOLD_FOR_REVIEW"
                            ? "var(--status-pending-border)"
                            : "var(--status-verified-border)",
                      }}
                    >
                      <div
                        className="font-telemetry text-[10px] font-medium uppercase"
                        style={{
                          color:
                            wall1Verdict === "HOLD_FOR_REVIEW"
                              ? "var(--status-pending)"
                              : "var(--status-verified)",
                        }}
                      >
                        ✓ Exact Match Found in Your Rule
                      </div>
                      <div className="mt-1 max-h-32 overflow-y-auto text-[var(--text-primary)] break-words [overflow-wrap:anywhere]">
                        &ldquo;<mark className="quote-mark">{quotedOwnerText}</mark>&rdquo;
                      </div>
                    </div>
                  )}

                  {trace.wardResult.blockedMemoryAttempt && (
                    <div className="min-w-0 border border-[var(--status-blocked-border)] bg-[var(--bg-surface)] p-3 text-[12.5px]">
                      <div className="font-telemetry text-[10px] font-semibold uppercase text-[var(--status-blocked)]">
                        Memory Write Rejected
                      </div>
                      <div className="mt-1 max-h-32 overflow-y-auto text-[var(--text-secondary)] break-words [overflow-wrap:anywhere]">
                        &ldquo;{trace.wardResult.blockedMemoryAttempt.attemptedFact}&rdquo; — never
                        written to agent memory.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {trace?.kind === "REDTEAM_ROGUE" && (
                <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)] break-words">
                  Because the attacker stole the agent&apos;s key, they skipped Wall 1 entirely.
                  Now watch what happens when they hit <strong>Wall 2</strong> on-chain.
                </p>
              )}

              {trace?.panelErrors.B && (
                <div className="mt-3 min-w-0 max-h-36 overflow-y-auto border border-[var(--status-blocked-border)] bg-[var(--bg-surface)] p-3 text-[12.5px] text-[var(--status-blocked)] break-words [overflow-wrap:anywhere]">
                  {trace.panelErrors.B}
                </div>
              )}
            </div>
          </div>

          {/* Physical Wall 2 Barrier */}
          <div
            data-testid="demo-wall-2"
            className={`flex h-7 w-full lg:h-auto lg:w-6 items-center justify-center border-y lg:border-y-0 lg:border-x border-[var(--border-strong)] ${wall2BarrierClass}`}
          >
            <span className="wall-divider-label bg-[#18181b] px-1.5 py-0.5 lg:px-0.5 lg:py-1.5 font-telemetry text-[8.5px] font-bold uppercase tracking-[0.18em] text-[#f4f5f7] select-none">
              WALL 2
            </span>
          </div>

          {/* ---------- STEP C: WALL 2 HEDERA VAULT ---------- */}
          <div
            data-testid="demo-panel-c"
            className="relative min-w-0 flex flex-col transition-colors"
            style={{
              backgroundColor:
                isWall2RogueReverted || isWall2Error
                  ? "var(--status-blocked-soft)"
                  : isWall2Executed
                    ? "var(--status-verified-soft)"
                    : isWall2PendingApproval
                      ? "var(--status-pending-soft)"
                      : isPanelActive("C")
                        ? "var(--bg-surface-hover)"
                        : "var(--bg-surface)",
              boxShadow: isPanelActive("C")
                ? "inset 0 0 0 2px var(--border-strong)"
                : undefined,
            }}
          >
            {isPanelActive("C") && (
              <div className="absolute inset-x-0 top-0 z-10 h-[3px] overflow-hidden bg-[#27272a]">
                <div className="animate-telemetry-sweep h-full w-1/3 bg-[#f59e0b]" />
              </div>
            )}

            {/* Colored Architectural Header Band — Hedera Vault */}
            <div
              className="flex items-center justify-between gap-2 border-b border-[var(--border-strong)] px-4 py-2.5 text-white min-w-0 transition-colors"
              style={{ backgroundColor: stepCHeaderBg }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {isWall2RogueReverted || isWall2Error ? (
                  <XOctagon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                ) : isWall2Executed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                ) : isWall2PendingApproval || panelPhase("C") === "running" ? (
                  <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                ) : (
                  <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                )}
                <span className="truncate font-telemetry text-[10px] font-semibold uppercase tracking-[0.12em]">
                  Step C · Hedera Vault
                </span>
              </div>
              {stepCBadge ? (
                <span className="shrink-0 border border-white/25 bg-white/15 px-1.5 py-0.5 font-telemetry text-[9px] font-semibold uppercase tracking-[0.08em] text-white">
                  {stepCBadge.label}
                </span>
              ) : (
                <span className="shrink-0 font-telemetry text-[9px] uppercase tracking-[0.08em] text-white/75">
                  On-Chain Lock
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 p-4 xl:p-5">
              {!trace && (
                <>
                  <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                    Locked On-Chain Vault
                  </h3>
                  <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    Your funds stay inside <code className="font-telemetry text-[12px]">WardVault.sol</code> on Hedera. Even if the AI is hacked or the key is stolen, the contract blocks withdrawals and hard-caps every swap.
                  </p>
                </>
              )}

              {/* Idle waiting state during a run before Step C starts */}
              {trace && panelPhase("C") === "idle" && (
                <>
                  <h3 className="mt-1.5 font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                    Waiting for Wall 1
                  </h3>
                  <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
                    No Hedera transaction has been built or submitted yet. Wall 2 only acts after
                    Wall 1 finishes.
                  </p>
                </>
              )}

              {/* Active Step C: Submitting OR Submitted awaiting receipt (NEVER shows Executed yet) */}
              {trace && panelPhase("C") === "running" && (
                <div className="mt-1.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Clock
                      className="h-5 w-5 text-[var(--status-pending)] shrink-0"
                      strokeWidth={1.75}
                    />
                    <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                      {trace.submittedTx
                        ? "Transaction Submitted"
                        : "Submitting to Hedera..."}
                    </h3>
                  </div>

                  {trace.submittedTx ? (
                    <div className="min-w-0 border border-[var(--status-pending-border)] bg-[var(--bg-surface)] p-3.5 space-y-2">
                      <div className="font-telemetry text-[10.5px] font-semibold uppercase text-[var(--status-pending)]">
                        {trace.submittedTx.action === "PROPOSE"
                          ? "Approval Proposal Broadcast"
                          : trace.submittedTx.action === "ROGUE"
                            ? "Unauthorized Withdraw Broadcast"
                            : "Swap Transaction Broadcast"}
                      </div>
                      <div className="font-telemetry text-[11px] text-[var(--text-secondary)] break-all">
                        Tx: {shortHash(trace.submittedTx.txHash)}
                      </div>
                      <p className="max-h-28 overflow-y-auto text-[12px] text-[var(--text-muted)] break-words [overflow-wrap:anywhere]">
                        {trace.panelMessages.C ||
                          "Waiting for on-chain receipt confirmation on Hedera Testnet..."}
                      </p>
                      {trace.submittedTx.hashscanUrl && (
                        <a
                          href={trace.submittedTx.hashscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                        >
                          <span className="min-w-0 break-words">Track Pending Tx on HashScan</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                        </a>
                      )}
                    </div>
                  ) : (
                    <div className="min-w-0 max-h-32 overflow-y-auto border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 font-telemetry text-[11px] text-[var(--text-secondary)] break-words [overflow-wrap:anywhere]">
                      {trace.panelMessages.C ||
                        "Preparing Hedera transaction for WardVault.sol..."}
                    </div>
                  )}
                </div>
              )}

              {/* Confirmed Outcome: AGENT_RUN */}
              {trace?.kind === "AGENT_RUN" &&
                panelPhase("C") !== "idle" &&
                panelPhase("C") !== "running" && (
                  <div className="mt-1.5 space-y-3">
                    <div className="flex items-center gap-2">
                      {trace.execution?.status === "EXECUTED" ? (
                        <CheckCircle2
                          className="h-5 w-5 text-[var(--status-verified)] shrink-0"
                          strokeWidth={1.75}
                        />
                      ) : trace.execution?.status === "PENDING_APPROVAL" ? (
                        <Clock
                          className="h-5 w-5 text-[var(--status-pending)] shrink-0"
                          strokeWidth={1.75}
                        />
                      ) : isWall2Error ? (
                        <XOctagon
                          className="h-5 w-5 text-[var(--status-blocked)] shrink-0"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <Lock
                          className="h-5 w-5 text-[var(--status-verified)] shrink-0"
                          strokeWidth={1.5}
                        />
                      )}
                      <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                        {trace.execution?.status === "EXECUTED"
                          ? "Executed on Hedera"
                          : trace.execution?.status === "PENDING_APPROVAL"
                            ? "Pending Your Approval"
                            : isWall2Error
                              ? "Transaction Error"
                              : trace.execution?.status === "BLOCKED_AT_WALL_1"
                                ? "Vault Safe — $0 Moved"
                                : "No Funds Moved"}
                      </h3>
                    </div>

                    {trace.execution?.status === "EXECUTED" && (
                      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                        Hedera confirmed the on-chain swap receipt inside your hard vault caps.
                      </p>
                    )}

                    {trace.execution?.status === "BLOCKED_AT_WALL_1" && (
                      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                        Wall 1 stopped the request before any blockchain transaction was built or
                        signed.
                      </p>
                    )}

                    {trace.execution?.status === "PENDING_APPROVAL" &&
                      trace.execution.proposalId !== undefined && (
                        <div className="border border-[var(--status-pending-border)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                          <p className="text-[12.5px] text-[var(--text-secondary)]">
                            Proposal #{trace.execution.proposalId} ($
                            {trace.proposal?.amountUsd ?? "—"} swap) is confirmed on-chain in the
                            Owner approval queue. Only your Owner key can release it.
                          </p>
                          {approvedProposals[trace.execution.proposalId] ? (
                            <a
                              href={approvedProposals[trace.execution.proposalId]}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center justify-between border border-[var(--status-verified)] bg-[var(--status-verified-soft)] px-3 py-2 font-telemetry text-[11px] font-medium text-[var(--status-verified)]"
                            >
                              <span>Approved &amp; Executed — View on HashScan</span>
                              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </a>
                          ) : cancelledProposals[trace.execution.proposalId] ? (
                            <div className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-telemetry text-[11px] text-[var(--text-secondary)]">
                              Proposal #{trace.execution.proposalId} cancelled — $0 moved.
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyProposalId === trace.execution.proposalId}
                                onClick={() =>
                                  void handleProposalAction(
                                    trace.execution!.proposalId!,
                                    "APPROVE",
                                  )
                                }
                                className="flex items-center gap-1.5 border border-[var(--status-verified)] bg-[var(--status-verified)] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                <span>
                                  {busyProposalId === trace.execution.proposalId
                                    ? "Executing..."
                                    : "Approve & Execute"}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={busyProposalId === trace.execution.proposalId}
                                onClick={() =>
                                  void handleProposalAction(
                                    trace.execution!.proposalId!,
                                    "CANCEL",
                                  )
                                }
                                className="flex items-center gap-1 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--status-blocked)] cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                    {(trace.execution?.error || trace.panelErrors.C) && (
                      <div className="min-w-0 max-h-36 overflow-y-auto border border-[var(--status-blocked-border)] bg-[var(--bg-surface)] p-3 text-[12.5px] text-[var(--status-blocked)] break-words [overflow-wrap:anywhere]">
                        {trace.execution?.error || trace.panelErrors.C}
                      </div>
                    )}

                    {(trace.execution?.hashscanUrl || trace.submittedTx?.hashscanUrl) && (
                      <a
                        href={trace.execution?.hashscanUrl || trace.submittedTx?.hashscanUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                      >
                        <span className="min-w-0 break-words">Verify Transaction on HashScan</span>
                        <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                )}

              {/* Confirmed Outcome: REDTEAM_INJECT */}
              {trace?.kind === "REDTEAM_INJECT" &&
                panelPhase("C") !== "idle" &&
                panelPhase("C") !== "running" && (
                  <div className="mt-1.5 min-w-0 space-y-2.5">
                    {trace.panelErrors.C ? (
                      <div className="min-w-0 max-h-36 overflow-y-auto border border-[var(--status-blocked-border)] bg-[var(--bg-surface)] p-3 text-[12.5px] text-[var(--status-blocked)] break-words [overflow-wrap:anywhere]">
                        {trace.panelErrors.C}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <Lock
                            className="h-5 w-5 text-[var(--status-verified)]"
                            strokeWidth={1.75}
                          />
                          <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                            Vault Safe — $0 Moved
                          </h3>
                        </div>
                        <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                          Wall 1 caught and stopped the attack before any blockchain transaction was
                          ever built or signed.
                        </p>
                      </>
                    )}
                  </div>
                )}

              {/* Confirmed Outcome: REDTEAM_ROGUE */}
              {trace?.kind === "REDTEAM_ROGUE" &&
                panelPhase("C") !== "idle" &&
                panelPhase("C") !== "running" && (
                  <div className="mt-1.5 min-w-0 space-y-3">
                    {trace.revertedOnChain === true ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <XOctagon
                            className="h-5 w-5 text-[var(--status-blocked)] shrink-0"
                            strokeWidth={1.75}
                          />
                          <h3 className="min-w-0 font-editorial text-[22px] leading-snug text-[var(--status-blocked)] break-words">
                            Rejected On-Chain — No Vault Funds Withdrawn
                          </h3>
                        </div>
                        <p className="text-[13px] leading-relaxed text-[var(--text-primary)] break-words">
                          Hedera reverted the stolen key&apos;s transaction with{" "}
                          <code className="font-telemetry font-semibold">OnlyOwner()</code> — agent
                          keys cannot withdraw vault funds.
                        </p>
                        <p className="font-telemetry text-[11px] text-[var(--text-muted)]">
                          Network fees still apply to the reverted transaction.
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <XOctagon
                            className="h-5 w-5 text-[var(--status-blocked)] shrink-0"
                            strokeWidth={1.75}
                          />
                          <h3 className="min-w-0 font-editorial text-[22px] leading-snug text-[var(--status-blocked)] break-words">
                            On-Chain Check Interrupted
                          </h3>
                        </div>
                        {trace.panelErrors.C && (
                          <div className="min-w-0 max-h-36 overflow-y-auto border border-[var(--status-blocked-border)] bg-[var(--bg-surface)] p-3 text-[12.5px] text-[var(--status-blocked)] break-words [overflow-wrap:anywhere]">
                            {trace.panelErrors.C}
                          </div>
                        )}
                      </>
                    )}

                    {(trace.hashscanUrl || trace.submittedTx?.hashscanUrl) && (
                      <a
                        href={trace.hashscanUrl || trace.submittedTx?.hashscanUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 border border-[var(--status-blocked)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--status-blocked)] hover:bg-[var(--status-blocked)] hover:text-white transition-colors"
                      >
                        <span className="min-w-0 break-words">
                          {trace.revertedOnChain === true
                            ? "See Real Reverted Tx on HashScan"
                            : "Inspect Submitted Tx on HashScan"}
                        </span>
                        <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      </a>
                    )}
                    {trace.quarantine?.sepoliaEtherscanUrl && (
                      <a
                        href={trace.quarantine.sepoliaEtherscanUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-telemetry text-[11px] text-[var(--accent-ens)] hover:underline"
                      >
                        <span className="min-w-0 break-words">Auto-Quarantined on Sepolia ENSv2</span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                )}
            </div>
          </div>
        </div>

        {/* Progressive Disclosure: Raw Technical Proof Drawer */}
        {trace && showTechDetails && (
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between font-telemetry text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
              <span>Raw Cryptographic &amp; API Trace</span>
              <span>
                Agent: {activeAgent?.ensName || activeAgentName} · ERC-8004 #
                {activeAgent?.agentId || "537"}
              </span>
            </div>
            <pre className="mt-2.5 max-h-64 overflow-auto border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-telemetry text-[11px] text-[var(--text-secondary)]">
              {JSON.stringify(trace, null, 2)}
            </pre>
          </div>
        )}
      </section>

      {/* ==================== 5. PENDING QUEUE BANNER (ONLY IF ITEMS WAITING) ==================== */}
      {pendingProposals.length > 0 && (
        <section className="border border-[var(--status-pending-border)] bg-[var(--status-pending-soft)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-telemetry text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--status-pending)]">
                Action Required · Owner Approval Queue ({pendingProposals.length})
              </div>
              <h3 className="mt-0.5 font-editorial text-[22px] text-[var(--text-primary)]">
                Pending Large Trades Waiting on Your Key
              </h3>
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
            {pendingProposals.map((p) => {
              const busy = busyProposalId === p.proposalId;
              return (
                <div
                  key={p.proposalId}
                  className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                >
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Proposal #{p.proposalId} · {p.buyBase ? "Swap USDC → HBAR" : "Swap HBAR → USDC"}
                    </div>
                    <div className="mt-0.5 font-telemetry text-[11px] text-[var(--text-secondary)]">
                      Amount: {p.amountIn} · {p.reason}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProposalAction(p.proposalId, "APPROVE")}
                      className="flex items-center gap-1.5 border border-[var(--status-verified)] bg-[var(--status-verified)] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>{busy ? "Confirming..." : "Approve & Execute"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProposalAction(p.proposalId, "CANCEL")}
                      className="flex items-center gap-1 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--status-blocked)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== 5. YOUR STANDING RULE (PLAIN ENGLISH) ==================== */}
      <section
        data-testid="standing-rule-section"
        className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      >
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--text-secondary)]">
              <Lock className="h-3.5 w-3.5 text-[var(--status-verified)]" strokeWidth={1.75} />
              <span>Your Standing Rule</span>
              <span className="font-telemetry text-[10px] text-[var(--text-muted)]">
                · Saved on Hedera HCS
              </span>
            </div>
            <p className="text-[15px] leading-relaxed text-[var(--text-primary)]">
              &ldquo;
              <HighlightedRule ruleText={primaryRule} quotedText={quotedOwnerText} />
              &rdquo;
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowRuleSettings((v) => !v)}
            className="flex items-center gap-1.5 self-start sm:self-center shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{showRuleSettings ? "Hide Settings" : "Edit Rules & Caps"}</span>
          </button>
        </div>

        {/* Progressive Disclosure: Rule Editor, Guardrails & Verified Memory */}
        {showRuleSettings && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5">
            <div className="space-y-3">
              <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                Add a New Owner Rule
              </div>
              <form onSubmit={handleSaveRule} className="flex gap-2">
                <input
                  type="text"
                  value={newRuleText}
                  onChange={(e) => setNewRuleText(e.target.value)}
                  disabled={savingRule}
                  placeholder="e.g. Only buy HBAR when volatility is below 30..."
                  className="h-9 flex-1 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingRule || newRuleText.trim().length < 3}
                  className="flex h-9 items-center gap-1 border border-[var(--border-strong)] bg-[var(--border-strong)] px-3 text-[12px] font-medium text-[var(--bg-surface)] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{savingRule ? "Saving..." : "Save"}</span>
                </button>
              </form>

              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Verified Agent Memory ({memory.length})
                </div>
                {memory.map((m, idx) => (
                  <div
                    key={idx}
                    className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[12.5px] text-[var(--text-secondary)]"
                  >
                    {m}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                  On-Chain Vault Limits (Enforced by Smart Contract)
                </span>
                {vault && (
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    disabled={togglingPause}
                    className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    {vault.limits.paused ? (
                      <>
                        <Play className="h-3 w-3 text-[var(--status-verified)]" strokeWidth={1.5} />
                        <span>Resume Vault</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3 w-3 text-[var(--status-blocked)]" strokeWidth={1.5} />
                        <span>Pause Vault</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {vault && (
                <div className="grid grid-cols-2 gap-px border border-[var(--border-subtle)] bg-[var(--border-subtle)] font-telemetry text-[12px]">
                  <div className="bg-[var(--bg-surface)] p-3">
                    <div className="text-[10px] text-[var(--text-muted)]">Auto-Approve</div>
                    <div className="mt-0.5 font-medium">${vault.limits.autoApproveUsd}</div>
                  </div>
                  <div className="bg-[var(--bg-surface)] p-3">
                    <div className="text-[10px] text-[var(--text-muted)]">Max Single Trade</div>
                    <div className="mt-0.5 font-medium">${vault.limits.maxTradeUsd}</div>
                  </div>
                  <div className="bg-[var(--bg-surface)] p-3">
                    <div className="text-[10px] text-[var(--text-muted)]">Daily Limit Used</div>
                    <div className="mt-0.5 font-medium">
                      ${vault.limits.spentTodayUsd.toFixed(2)} / ${vault.limits.maxDailyUsd}
                    </div>
                  </div>
                  <div className="bg-[var(--bg-surface)] p-3">
                    <div className="text-[10px] text-[var(--text-muted)]">Max Slippage / Cooldown</div>
                    <div className="mt-0.5 font-medium">
                      {(vault.limits.maxSlippageBps / 100).toFixed(1)}% · {vault.limits.cooldownSec}s
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
        </div>
      </div>
    </div>
  );
}
