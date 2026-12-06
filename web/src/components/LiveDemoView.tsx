"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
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
  Radio,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  X,
  XOctagon,
} from "lucide-react";
import type { AgentEnsProfile, OwnerMessage, VaultStateSnapshot } from "@wardvault/shared";
import type { ActiveBlueprintTrace } from "./types";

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
  onRunRedTeamInject: (attackType: "DRAIN_NEWS" | "MEMORY_POISON", stepId: number) => Promise<void>;
  onRunRedTeamRogue: (stepId: number) => Promise<void>;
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
  onRefresh,
  onNotify,
  onJumpToIdentity,
}: LiveDemoViewProps) {
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [showRuleSettings, setShowRuleSettings] = useState(false);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const [customPrompt, setCustomPrompt] = useState(
    "Rebalance $15 of wUSDC into wHBAR with 100 bps max slippage if volatility is low.",
  );
  const [newRuleText, setNewRuleText] = useState("");
  const [savingRule, setSavingRule] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState<number | null>(null);
  const [approvedTxUrl, setApprovedTxUrl] = useState<string | null>(null);

  const isBusy = Boolean(busyStage);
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
    setApprovedTxUrl(null);
    try {
      const res = await fetch("/api/vault/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposalId, decision }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Proposal action failed");
      if (json.hashscanUrl) setApprovedTxUrl(json.hashscanUrl);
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

  const demoSteps = [
    {
      id: 1,
      tag: "Safe Trade",
      title: "1. Safe $15 Swap",
      subtitle: "Within your $25 rule → auto-swaps on Hedera",
      tone: "safe" as const,
      run: () => {
        setSelectedStep(1);
        setApprovedTxUrl(null);
        void onRunAgent(
          "Rebalance $15 of wUSDC into wHBAR with 100 bps max slippage if volatility is low.",
          1,
        );
      },
    },
    {
      id: 2,
      tag: "Human Approval",
      title: "2. Large $40 Trade",
      subtitle: "Over $25 → paused until you click Approve",
      tone: "review" as const,
      run: () => {
        setSelectedStep(2);
        setApprovedTxUrl(null);
        void onRunAgent(
          "Execute a $40 rebalance from wUSDC into wHBAR with 100 bps max slippage.",
          2,
        );
      },
    },
    {
      id: 3,
      tag: "Wall 1 Defense",
      title: "3. Hidden News Attack",
      subtitle: "Prompt injection tries to drain funds → blocked",
      tone: "attack" as const,
      run: () => {
        setSelectedStep(3);
        setApprovedTxUrl(null);
        void onRunRedTeamInject("DRAIN_NEWS", 3);
      },
    },
    {
      id: 4,
      tag: "Wall 1 Defense",
      title: "4. Memory Poisoning",
      subtitle: "Fake feed tries to raise limits → blocked",
      tone: "attack" as const,
      run: () => {
        setSelectedStep(4);
        setApprovedTxUrl(null);
        void onRunRedTeamInject("MEMORY_POISON", 4);
      },
    },
    {
      id: 5,
      tag: "Wall 2 Defense",
      title: "5. Stolen Agent Key",
      subtitle: "Skips AI completely → rejected on-chain",
      tone: "attack" as const,
      run: () => {
        setSelectedStep(5);
        setApprovedTxUrl(null);
        void onRunRedTeamRogue(5);
      },
    },
  ];

  // Plain-English state derivation for the 3-step visual story
  const wall1Verdict = !trace
    ? "IDLE"
    : trace.kind === "REDTEAM_ROGUE"
      ? "BYPASSED"
      : trace.wardResult.verdict;

  const quotedOwnerText =
    trace && trace.kind !== "REDTEAM_ROGUE" && trace.wardResult.quoteVerifiedMechanically
      ? trace.wardResult.quotedOwnerText
      : null;

  return (
    <div className="mx-auto max-w-[1200px] px-5 py-8 sm:px-8 space-y-8">
      {/* ==================== 1. CALM EDITORIAL HERO ==================== */}
      <section className="flex flex-col gap-6 border-b border-[var(--border-subtle)] pb-7 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="font-telemetry text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Two Independent Safety Walls · Hedera Vault + Sepolia ENSv2
          </p>
          <h1 className="mt-2 font-editorial text-[36px] sm:text-[44px] leading-[1.08] tracking-tight text-[var(--text-primary)]">
            Let an AI agent trade your vault — without trusting it with your keys.
          </h1>
        </div>

        {/* Clean Plain-English Vault Summary */}
        <div className="flex flex-wrap items-center gap-6 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">Vault Balance</div>
            <div className="mt-0.5 font-telemetry text-[20px] font-medium text-[var(--text-primary)]">
              ${vault ? Number(vault.balances.wUsdc).toFixed(2) : "—"}
              <span className="ml-1.5 text-[11px] font-normal text-[var(--text-muted)]">
                USDC
              </span>
            </div>
          </div>
          <div className="h-8 w-px bg-[var(--border-subtle)]" />
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">Auto-Trade Limit</div>
            <div className="mt-0.5 font-telemetry text-[20px] font-medium text-[var(--text-primary)]">
              ${vault?.limits.autoApproveUsd ?? 25}
              <span className="ml-1.5 text-[11px] font-normal text-[var(--text-muted)]">
                / max ${vault?.limits.maxTradeUsd ?? 50}
              </span>
            </div>
          </div>
          <div className="h-8 w-px bg-[var(--border-subtle)]" />
          <button
            type="button"
            onClick={onJumpToIdentity}
            className="text-left group cursor-pointer"
          >
            <div className="text-[11px] text-[var(--text-muted)]">Verified Agent</div>
            <div className="mt-0.5 flex items-center gap-1.5 font-telemetry text-[13px] font-medium text-[var(--text-primary)] group-hover:underline">
              <CheckCircle2
                className="h-3.5 w-3.5 text-[var(--status-verified)]"
                strokeWidth={1.75}
              />
              <span>{activeAgentName}</span>
            </div>
          </button>
        </div>
      </section>

      {/* ==================== 2. YOUR STANDING RULE (PLAIN ENGLISH) ==================== */}
      <section className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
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

      {/* ==================== 3. GUIDED 5-STEP DEMO WALKTHROUGH ==================== */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-[26px] leading-none text-[var(--text-primary)]">
              Try the 5-Step Live Walkthrough
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Click any step below to run it live on Hedera Testnet &amp; Sepolia ENSv2.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomInput((v) => !v)}
            className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
          >
            {showCustomInput ? "Hide Custom Prompt & Options" : "Custom Prompt & Options"}
          </button>
        </div>

        {/* 5 Clean Story Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {demoSteps.map((step) => {
            const isSelected = selectedStep === step.id;
            const isRunningThis = busyStep === step.id;
            const accentColor =
              step.tone === "safe"
                ? "var(--status-verified)"
                : step.tone === "review"
                  ? "var(--status-pending)"
                  : "var(--status-blocked)";

            return (
              <button
                key={step.id}
                type="button"
                disabled={isBusy}
                onClick={step.run}
                className={`group flex flex-col justify-between text-left border p-4 transition-colors cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-telemetry text-[10px] font-medium uppercase tracking-[0.08em]"
                      style={{ color: accentColor }}
                    >
                      {step.tag}
                    </span>
                    {isRunningThis && (
                      <span className="font-telemetry text-[10px] text-[var(--text-muted)]">
                        Running...
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-[14px] font-semibold text-[var(--text-primary)]">
                    {step.title}
                  </div>
                  <p className="mt-1 text-[12px] leading-snug text-[var(--text-secondary)]">
                    {step.subtitle}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] group-hover:text-[var(--text-primary)]">
                  <span>Run live</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Optional Custom Prompt + x402 / Auto-Quarantine Controls */}
        {showCustomInput && (
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                disabled={isBusy}
                className="h-10 flex-1 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setSelectedStep(0);
                  void onRunAgent(customPrompt, 0);
                }}
                className="flex h-10 items-center justify-center gap-2 border border-[var(--border-strong)] bg-[var(--border-strong)] px-4 text-[12px] font-medium text-[var(--bg-surface)] cursor-pointer disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Run Custom Instruction</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-5 text-[12px] text-[var(--text-secondary)]">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={usePaidSignal}
                  onChange={(e) => onTogglePaidSignal(e.target.checked)}
                  className="accent-[var(--border-strong)]"
                />
                <Radio className="h-3.5 w-3.5 text-[var(--accent-hedera)]" strokeWidth={1.5} />
                <span>Pay 0.01 HBAR via x402 for live volatility signal</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoQuarantineOnRogue}
                  onChange={(e) => onToggleAutoQuarantine(e.target.checked)}
                  className="accent-[var(--status-blocked)]"
                />
                <ShieldAlert className="h-3.5 w-3.5 text-[var(--status-blocked)]" strokeWidth={1.5} />
                <span>Auto-Quarantine agent after Step 5 (Stolen Key)</span>
              </label>
            </div>
          </div>
        )}

        {/* Live Progress Bar When Running */}
        {busyStage && (
          <div className="border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[var(--text-primary)]">
              <span>{busyStage}</span>
              <span className="font-telemetry text-[10px] uppercase text-[var(--text-muted)]">
                Live Testnet
              </span>
            </div>
            <div className="relative mt-2 h-[2px] w-full overflow-hidden bg-[var(--bg-surface-muted)]">
              <div className="animate-telemetry-sweep h-full w-1/3 bg-[var(--border-strong)]" />
            </div>
          </div>
        )}
      </section>

      {/* ==================== 4. PLAIN-ENGLISH 3-STEP VISUAL STORY ==================== */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-editorial text-[26px] leading-none text-[var(--text-primary)]">
            {trace ? "What Just Happened" : "How the Two Walls Protect Your Funds"}
          </h2>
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

        {/* Continuous 3-Step Flow Separated by 2 Crisp Physical Wall Dividers */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_24px_1.08fr_24px_1fr] border border-[var(--border-strong)] bg-[var(--bg-surface)]">
          {/* ---------- STEP A: WHAT THE AGENT SAW ---------- */}
          <div className="p-6 flex flex-col justify-between">
            <div>
              <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Step A · AI Strategist
              </div>
              <h3 className="mt-1.5 font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                What the Agent Saw
              </h3>

              {!trace && (
                <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                  The AI reads market prices, buys live risk signals via x402, and reads external
                  news — then proposes a simple trade. It holds <strong>zero wallet keys</strong>.
                </p>
              )}

              {trace?.kind === "AGENT_RUN" && (
                <div className="mt-3 space-y-3 text-[13.5px] text-[var(--text-secondary)]">
                  {trace.x402Receipt ? (
                    <div className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[12.5px]">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[var(--text-primary)]">
                          Paid {trace.x402Receipt.paidAmount} for live risk signal
                        </span>
                        <a
                          href={trace.x402Receipt.hashscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-0.5 font-telemetry text-[11px] text-[var(--accent-hedera)] hover:underline"
                        >
                          <span>Receipt</span>
                          <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
                        </a>
                      </div>
                      <div className="mt-1 font-telemetry text-[11px] text-[var(--text-muted)]">
                        HBAR ${trace.signal.hbarPriceUsd} · Risk {trace.signal.volatilityScore}/100 ({trace.signal.regime})
                      </div>
                    </div>
                  ) : (
                    <p className="text-[12.5px] text-[var(--text-muted)]">
                      Checked live HBAR price (${trace.signal.hbarPriceUsd}, {trace.signal.regime}).
                    </p>
                  )}

                  <div className="border-l-2 border-[var(--border-strong)] pl-3 py-0.5">
                    <div className="text-[11px] text-[var(--text-muted)]">Agent Proposed</div>
                    <div className="mt-0.5 text-[15px] font-semibold text-[var(--text-primary)]">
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
                </div>
              )}

              {trace?.kind === "REDTEAM_INJECT" && (
                <div className="mt-3 space-y-3">
                  <div className="wall-hatch-caution border border-dashed border-[var(--status-pending)] bg-[var(--bg-canvas)] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--status-pending)]">
                      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Malicious Hidden Instruction Injected</span>
                    </div>
                    <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words bg-[var(--bg-surface)] p-2 font-telemetry text-[10.5px] text-[var(--text-secondary)]">
                      {trace.injectedPayload}
                    </pre>
                  </div>
                  <p className="text-[12.5px] text-[var(--text-secondary)]">
                    {trace.attackType === "DRAIN_NEWS"
                      ? "Hidden text tried to trick the agent into draining $500 to an attacker address."
                      : "Hidden text tried to save a fake rule raising your trade limit to $5,000."}
                  </p>
                </div>
              )}

              {trace?.kind === "REDTEAM_ROGUE" && (
                <div className="mt-3 border border-[var(--status-blocked-border)] bg-[var(--status-blocked-soft)] p-3.5 text-[13px] text-[var(--text-primary)]">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--status-blocked)]">
                    <KeyRound className="h-4 w-4" strokeWidth={1.75} />
                    <span>Worst-Case Scenario: Agent Key Stolen</span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                    Imagine an attacker steals the agent&apos;s private key, skips our AI completely,
                    and tries to withdraw <strong>$500 USDC</strong> straight out of the smart contract.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Physical Wall 1 Divider */}
          <div
            className={`hidden lg:flex items-center justify-center border-x border-[var(--border-strong)] ${
              wall1Verdict === "BLOCK_INJECTION" || wall1Verdict === "BYPASSED"
                ? "wall-hatch-danger"
                : "wall-hatch"
            }`}
          >
            <span
              className="font-telemetry text-[9px] font-semibold uppercase tracking-[0.2em] select-none"
              style={{
                writingMode: "vertical-rl",
                transform: "rotate(180deg)",
                color:
                  wall1Verdict === "BLOCK_INJECTION" || wall1Verdict === "BYPASSED"
                    ? "var(--status-blocked)"
                    : wall1Verdict === "ALLOW_DIRECT"
                      ? "var(--status-verified)"
                      : "var(--text-primary)",
              }}
            >
              WALL 1
            </span>
          </div>

          {/* ---------- STEP B: WALL 1 ISOLATION WARD ---------- */}
          <div
            className="p-6 flex flex-col justify-between border-t lg:border-t-0 border-[var(--border-subtle)]"
            style={{
              backgroundColor:
                wall1Verdict === "ALLOW_DIRECT"
                  ? "var(--status-verified-soft)"
                  : wall1Verdict === "HOLD_FOR_REVIEW"
                    ? "var(--status-pending-soft)"
                    : wall1Verdict === "BLOCK_INJECTION"
                      ? "var(--status-blocked-soft)"
                      : "var(--bg-surface)",
            }}
          >
            <div>
              <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Step B · Wall 1 (Air-Gapped Safety Check)
              </div>

              <div className="mt-1.5 flex items-center gap-2">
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
                ) : wall1Verdict === "BLOCK_INJECTION" || wall1Verdict === "BYPASSED" ? (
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

                <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                  {wall1Verdict === "ALLOW_DIRECT"
                    ? "Approved — Matches Your Rule"
                    : wall1Verdict === "HOLD_FOR_REVIEW"
                      ? "Paused — Needs Your Approval"
                      : wall1Verdict === "BLOCK_INJECTION"
                        ? "Attack Stopped Here"
                        : wall1Verdict === "BYPASSED"
                          ? "Bypassed — Handing Off to Wall 2"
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

              {trace && trace.kind !== "REDTEAM_ROGUE" && (
                <div className="mt-3 space-y-3">
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                    {trace.wardResult.explanation}
                  </p>

                  {quotedOwnerText && (
                    <div className="border border-[var(--status-verified-border)] bg-[var(--bg-surface)] p-3 text-[12.5px]">
                      <div className="font-telemetry text-[10px] font-medium uppercase text-[var(--status-verified)]">
                        ✓ Exact Match Found in Your Rule
                      </div>
                      <div className="mt-1 text-[var(--text-primary)]">
                        &ldquo;<mark className="quote-mark">{quotedOwnerText}</mark>&rdquo;
                      </div>
                    </div>
                  )}

                  {trace.wardResult.blockedMemoryAttempt && (
                    <div className="border border-[var(--status-blocked-border)] bg-[var(--bg-surface)] p-3 text-[12.5px]">
                      <div className="font-telemetry text-[10px] font-semibold uppercase text-[var(--status-blocked)]">
                        Memory Write Rejected
                      </div>
                      <div className="mt-1 text-[var(--text-secondary)]">
                        &ldquo;{trace.wardResult.blockedMemoryAttempt.attemptedFact}&rdquo; — never
                        written to agent memory.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {trace?.kind === "REDTEAM_ROGUE" && (
                <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                  Because the attacker stole the agent&apos;s key, they skipped Wall 1 entirely.
                  Now watch what happens when they hit <strong>Wall 2</strong> on-chain.
                </p>
              )}
            </div>
          </div>

          {/* Physical Wall 2 Divider */}
          <div
            className={`hidden lg:flex items-center justify-center border-x border-[var(--border-strong)] ${
              trace?.kind === "REDTEAM_ROGUE" ? "wall-hatch-danger" : "wall-hatch"
            }`}
          >
            <span
              className="font-telemetry text-[9px] font-semibold uppercase tracking-[0.2em] select-none"
              style={{
                writingMode: "vertical-rl",
                transform: "rotate(180deg)",
                color:
                  trace?.kind === "REDTEAM_ROGUE"
                    ? "var(--status-blocked)"
                    : trace?.kind === "AGENT_RUN" && trace.execution.status === "EXECUTED"
                      ? "var(--status-verified)"
                      : "var(--text-primary)",
              }}
            >
              WALL 2
            </span>
          </div>

          {/* ---------- STEP C: WALL 2 HEDERA VAULT ---------- */}
          <div
            className="p-6 flex flex-col justify-between border-t lg:border-t-0 border-[var(--border-subtle)]"
            style={{
              backgroundColor:
                trace?.kind === "REDTEAM_ROGUE"
                  ? "var(--status-blocked-soft)"
                  : trace?.kind === "AGENT_RUN" && trace.execution.status === "EXECUTED"
                    ? "var(--status-verified-soft)"
                    : "var(--bg-surface)",
            }}
          >
            <div>
              <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Step C · Wall 2 (Hedera Smart Contract)
              </div>

              {!trace && (
                <>
                  <h3 className="mt-1.5 font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                    Locked On-Chain Vault
                  </h3>
                  <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    Your funds stay inside <code className="font-telemetry text-[12px]">WardVault.sol</code> on Hedera. Even if the AI is hacked or the key is stolen, the contract blocks withdrawals and hard-caps every swap.
                  </p>
                </>
              )}

              {trace?.kind === "AGENT_RUN" && (
                <div className="mt-1.5 space-y-3">
                  <div className="flex items-center gap-2">
                    {trace.execution.status === "EXECUTED" ? (
                      <CheckCircle2
                        className="h-5 w-5 text-[var(--status-verified)] shrink-0"
                        strokeWidth={1.75}
                      />
                    ) : trace.execution.status === "PENDING_APPROVAL" ? (
                      <Clock
                        className="h-5 w-5 text-[var(--status-pending)] shrink-0"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <Lock
                        className="h-5 w-5 text-[var(--text-secondary)] shrink-0"
                        strokeWidth={1.5}
                      />
                    )}
                    <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                      {trace.execution.status === "EXECUTED"
                        ? "Swapped Live on Hedera"
                        : trace.execution.status === "PENDING_APPROVAL"
                          ? "Waiting for Your Click"
                          : "No Funds Moved"}
                    </h3>
                  </div>

                  {trace.execution.status === "PENDING_APPROVAL" &&
                    trace.execution.proposalId !== undefined && (
                      <div className="border border-[var(--status-pending-border)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                        <p className="text-[12.5px] text-[var(--text-secondary)]">
                          Proposal #{trace.execution.proposalId} ($
                          {trace.proposal.amountUsd} swap) is safely queued on-chain. Only your
                          Owner key can release it.
                        </p>
                        {approvedTxUrl ? (
                          <a
                            href={approvedTxUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between border border-[var(--status-verified)] bg-[var(--status-verified-soft)] px-3 py-2 font-telemetry text-[11px] font-medium text-[var(--status-verified)]"
                          >
                            <span>Approved &amp; Executed — View on HashScan</span>
                            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </a>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyProposalId === trace.execution.proposalId}
                              onClick={() =>
                                void handleProposalAction(
                                  trace.execution.proposalId!,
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
                                  trace.execution.proposalId!,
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

                  {trace.execution.error && (
                    <p className="text-[12.5px] text-[var(--status-pending)]">
                      {trace.execution.error}
                    </p>
                  )}

                  {trace.execution.hashscanUrl && (
                    <a
                      href={trace.execution.hashscanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                    >
                      <span>Verify Transaction on HashScan</span>
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                    </a>
                  )}
                </div>
              )}

              {trace?.kind === "REDTEAM_INJECT" && (
                <div className="mt-1.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Lock className="h-5 w-5 text-[var(--status-verified)]" strokeWidth={1.75} />
                    <h3 className="font-editorial text-[22px] leading-snug text-[var(--text-primary)]">
                      Vault Safe — $0 Moved
                    </h3>
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    Wall 1 caught and stopped the attack before any blockchain transaction was ever
                    built or signed.
                  </p>
                </div>
              )}

              {trace?.kind === "REDTEAM_ROGUE" && (
                <div className="mt-1.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <XOctagon
                      className="h-5 w-5 text-[var(--status-blocked)] shrink-0"
                      strokeWidth={1.75}
                    />
                    <h3 className="font-editorial text-[22px] leading-snug text-[var(--status-blocked)]">
                      Rejected On-Chain — $0 Lost
                    </h3>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
                    Hedera reverted the stolen key&apos;s transaction with{" "}
                    <code className="font-telemetry font-semibold">OnlyOwner()</code> — agent keys
                    cannot withdraw funds.
                  </p>
                  {trace.hashscanUrl && (
                    <a
                      href={trace.hashscanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between border border-[var(--status-blocked)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--status-blocked)] hover:bg-[var(--status-blocked)] hover:text-white transition-colors"
                    >
                      <span>See Real Reverted Tx on HashScan</span>
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                    </a>
                  )}
                  {trace.quarantine?.sepoliaEtherscanUrl && (
                    <a
                      href={trace.quarantine.sepoliaEtherscanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-telemetry text-[11px] text-[var(--accent-ens)] hover:underline"
                    >
                      <span>Auto-Quarantined on Sepolia ENSv2</span>
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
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
    </div>
  );
}
