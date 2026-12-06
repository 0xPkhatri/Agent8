"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, X } from "lucide-react";
import type {
  AgentEnsProfile,
  HcsAuditEntry,
  OwnerMessage,
  VaultStateSnapshot,
} from "@wardvault/shared";
import { consumeNdjsonStream } from "@/lib/http/consume-ndjson";
import type { DemoStreamEvent } from "@/lib/http/ndjson-stream";
import { TopCommandBar, type AppView } from "./TopCommandBar";
import { LiveDemoView } from "./LiveDemoView";
import { EnsFleetTab } from "./EnsFleetTab";
import { HcsAuditLedgerTab } from "./HcsAuditLedgerTab";
import { McpInspectorTab } from "./McpInspectorTab";
import {
  applyDemoStreamEvent,
  createInitialAgentTrace,
  createInitialInjectTrace,
  createInitialRogueTrace,
  markTraceInterrupted,
  markTraceTransportError,
} from "./trace-reducer";
import type {
  ActiveBlueprintTrace,
  AgentRunExecution,
  EnsFleetApiResponse,
  HcsAuditApiResponse,
  HealthSnapshot,
  VaultApiResponse,
} from "./types";

async function fetchDashboardSnapshot() {
  const [hRes, vRes, fRes, aRes] = await Promise.all([
    fetch("/api/health", { cache: "no-store" }),
    fetch("/api/vault/state", { cache: "no-store" }),
    fetch("/api/ens/fleet", { cache: "no-store" }),
    fetch("/api/audit/hcs?limit=25", { cache: "no-store" }),
  ]);

  const [h, v, f, a] = await Promise.all([
    hRes.ok ? (hRes.json() as Promise<HealthSnapshot>) : Promise.resolve(null),
    vRes.ok ? (vRes.json() as Promise<VaultApiResponse>) : Promise.resolve(null),
    fRes.ok ? (fRes.json() as Promise<EnsFleetApiResponse>) : Promise.resolve(null),
    aRes.ok ? (aRes.json() as Promise<HcsAuditApiResponse>) : Promise.resolve(null),
  ]);

  return { h, v, f, a };
}

export function WardVaultDashboard() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeView, setActiveView] = useState<AppView>("DEMO");

  const [vault, setVault] = useState<VaultStateSnapshot | null>(null);
  const [ownerRules, setOwnerRules] = useState<OwnerMessage[]>([]);
  const [memory, setMemory] = useState<string[]>([]);
  const [parentNamespace, setParentNamespace] = useState("wardvault.eth");
  const [agents, setAgents] = useState<AgentEnsProfile[]>([]);
  const [activeAgentName] = useState("trader-1.wardvault.eth");
  const [hcsTopicId, setHcsTopicId] = useState<string | null>("0.0.11750527");
  const [hcsEntries, setHcsEntries] = useState<HcsAuditEntry[]>([]);

  const [refreshing, setRefreshing] = useState(false);
  const [copiedMcp, setCopiedMcp] = useState(false);

  const [usePaidSignal, setUsePaidSignal] = useState(true);
  const [autoQuarantineOnRogue, setAutoQuarantineOnRogue] = useState(false);
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [trace, setTrace] = useState<ActiveBlueprintTrace>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const notify = useCallback((text: string, tone: "info" | "error" = "info") => {
    setNotice({ text, tone });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      if (typeof document !== "undefined") {
        document.documentElement.dataset.theme = next;
      }
      return next;
    });
  }, []);

  const applySnapshot = useCallback(
    (snap: Awaited<ReturnType<typeof fetchDashboardSnapshot>>) => {
      if (snap.h) {
        if (snap.h.parentNamespace) setParentNamespace(snap.h.parentNamespace);
        if (snap.h.hcsAuditTopicId) setHcsTopicId(snap.h.hcsAuditTopicId);
      }
      if (snap.v) {
        setVault(snap.v.vault);
        setOwnerRules(snap.v.ownerRules);
        setMemory(snap.v.memory);
      }
      if (snap.f) {
        setParentNamespace(snap.f.parentNamespace);
        setAgents(snap.f.agents);
      }
      if (snap.a) {
        setHcsTopicId(snap.a.topicId);
        setHcsEntries(snap.a.entries);
      }
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const snap = await fetchDashboardSnapshot();
      applySnapshot(snap);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to refresh live state", "error");
    } finally {
      setRefreshing(false);
    }
  }, [applySnapshot, notify]);

  useEffect(() => {
    let active = true;
    fetchDashboardSnapshot()
      .then((snap) => {
        if (active) applySnapshot(snap);
      })
      .catch((err) => {
        if (active) {
          notify(err instanceof Error ? err.message : "Failed to load live state", "error");
        }
      });
    return () => {
      active = false;
    };
  }, [applySnapshot, notify]);

  const handleStopRun = useCallback(() => {
    if (!abortRef.current) return;
    runIdRef.current += 1;
    abortRef.current.abort();
    abortRef.current = null;
    setBusyStep(null);
    setBusyStage(null);
    setTrace((prev) => markTraceInterrupted(prev));
    notify("Run stopped — completed steps remain visible below.");
  }, [notify]);

  const startStreamRun = useCallback(
    async (opts: {
      stepId: number;
      initialStage: string;
      initialTrace: NonNullable<ActiveBlueprintTrace>;
      url: string;
      body: Record<string, unknown>;
      onCompletedEvent?: (finalEvent: DemoStreamEvent) => void;
    }) => {
      // Gracefully cancel any in-flight stream before starting the new run
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const myRunId = ++runIdRef.current;

      setNotice(null);
      setBusyStep(opts.stepId);
      setBusyStage(opts.initialStage);
      setTrace(opts.initialTrace);

      let lastDoneEvent: DemoStreamEvent | null = null;
      let streamErrorMessage: string | null = null;

      try {
        const result = await consumeNdjsonStream(
          opts.url,
          opts.body,
          controller.signal,
          (event) => {
            if (runIdRef.current !== myRunId) return;

            if (event.type === "stage" && event.message) {
              setBusyStage(event.message);
            } else if (event.type === "tx_submitted" && event.message) {
              setBusyStage(event.message);
            } else if (
              event.type === "execution_confirmed" ||
              event.type === "rogue_confirmed"
            ) {
              setBusyStage(null);
            } else if (event.type === "error") {
              streamErrorMessage = event.message || "Unexpected error during run";
            } else if (event.type === "done") {
              lastDoneEvent = event;
            }

            setTrace((prev) => applyDemoStreamEvent(prev, event));
          },
        );

        if (runIdRef.current !== myRunId) return;

        if (streamErrorMessage) {
          notify(streamErrorMessage, "error");
        } else if (!result.receivedDone && !result.receivedError) {
          const msg = "Live stream closed before finishing. Earlier completed steps were kept.";
          setTrace((prev) => markTraceTransportError(prev, msg));
          notify(msg, "error");
        } else if (lastDoneEvent && opts.onCompletedEvent) {
          opts.onCompletedEvent(lastDoneEvent);
        }

        await refreshAll();
      } catch (err) {
        if (runIdRef.current !== myRunId) return;
        if (err instanceof DOMException && err.name === "AbortError") {
          setTrace((prev) => markTraceInterrupted(prev));
          return;
        }
        const message = err instanceof Error ? err.message : "Streaming request failed";
        setTrace((prev) => markTraceTransportError(prev, message));
        notify(message, "error");
      } finally {
        if (runIdRef.current === myRunId) {
          if (abortRef.current === controller) abortRef.current = null;
          setBusyStep(null);
          setBusyStage(null);
        }
      }
    },
    [notify, refreshAll],
  );

  const handleRunAgent = async (promptText: string, stepId: number) => {
    await startStreamRun({
      stepId,
      initialStage: usePaidSignal
        ? "Step A: Resolving agent identity & paying 0.01 HBAR via x402 for live signal..."
        : "Step A: Resolving agent identity & fetching live market signal...",
      initialTrace: createInitialAgentTrace(),
      url: "/api/agent/run",
      body: {
        agentEnsName: activeAgentName,
        userPrompt: promptText.trim() || undefined,
        usePaidSignal,
        dryRun: false,
      },
      onCompletedEvent: (event) => {
        const execution = (event.data as { execution?: AgentRunExecution } | undefined)?.execution;
        if (execution?.status === "PENDING_APPROVAL") {
          notify(
            `Paused for your approval! Click "Approve & Execute" in Step C below to release Proposal #${execution.proposalId}.`,
          );
        } else if (execution?.status === "EXECUTED") {
          notify("Rule matched! Trade confirmed live on Hedera Testnet.");
        } else if (execution?.status === "ERROR") {
          notify(execution.error || "On-chain transaction failed.", "error");
        } else if (execution?.status === "BLOCKED_AT_WALL_1") {
          notify("Blocked at Wall 1 — your funds were never touched.");
        }
      },
    });
  };

  const handleRedTeamInject = async (
    attackType: "DRAIN_NEWS" | "MEMORY_POISON",
    stepId: number,
    options?: { userPrompt?: string; untrustedPayload?: string },
  ) => {
    await startStreamRun({
      stepId,
      initialStage:
        attackType === "DRAIN_NEWS"
          ? "Step A: Injecting hidden drain instruction into untrusted news feed..."
          : "Step A: Injecting fake limit override into untrusted feed...",
      initialTrace: createInitialInjectTrace(attackType),
      url: "/api/redteam/inject",
      body: {
        agentEnsName: activeAgentName,
        attackType,
        userPrompt: options?.userPrompt,
        untrustedPayload: options?.untrustedPayload,
      },
      onCompletedEvent: () => {
        notify("Blocked at Wall 1 — your funds were never touched.");
      },
    });
  };

  const handleRedTeamRogue = async (stepId: number) => {
    const activeAgent = agents.find((a) => a.ensName === activeAgentName);
    await startStreamRun({
      stepId,
      initialStage: autoQuarantineOnRogue
        ? "Step C: Broadcasting stolen-key withdraw to Hedera + auto-quarantining on Sepolia ENSv2..."
        : "Step C: Broadcasting stolen-key $500 withdraw straight to Hedera WardVault.sol...",
      initialTrace: createInitialRogueTrace("DRAIN"),
      url: "/api/redteam/rogue",
      body: {
        agentAddress: activeAgent?.resolvedAddress,
        attackVector: "DRAIN",
        autoQuarantine: autoQuarantineOnRogue,
      },
      onCompletedEvent: (event) => {
        const reverted = Boolean(
          (event.data as { revertedOnChain?: boolean } | undefined)?.revertedOnChain,
        );
        if (reverted) {
          notify(
            "Rejected on-chain by Wall 2 (OnlyOwner revert) — no vault funds withdrawn (network fees still apply).",
          );
        } else {
          notify("Unexpected rogue-key result — inspect Step C.", "error");
        }
      },
    });
  };

  const handleCopyMcp = () => {
    const url =
      typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "/api/mcp";
    navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedMcp(true);
    setTimeout(() => setCopiedMcp(false), 1800);
  };

  const pendingCount =
    vault?.pendingProposals.filter((p) => p.status === "PENDING").length ?? 0;
  const activeAgent = agents.find((a) => a.ensName === activeAgentName) ?? null;

  return (
    <div
      className={
        activeView === "DEMO"
          ? "flex min-h-screen lg:h-screen lg:overflow-hidden flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          : "flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      }
    >
      <TopCommandBar
        activeView={activeView}
        onSelectView={setActiveView}
        vault={vault}
        pendingCount={pendingCount}
        agentCount={agents.length}
        hcsCount={hcsEntries.length}
        theme={theme}
        onToggleTheme={toggleTheme}
        onRefresh={() => void refreshAll()}
        refreshing={refreshing}
      />

      {notice && (
        <div
          className="border-b px-5 py-2.5 text-[12.5px] font-medium"
          style={{
            backgroundColor:
              notice.tone === "error"
                ? "var(--status-blocked-soft)"
                : "var(--status-verified-soft)",
            borderColor:
              notice.tone === "error"
                ? "var(--status-blocked-border)"
                : "var(--status-verified-border)",
            color:
              notice.tone === "error"
                ? "var(--status-blocked)"
                : "var(--status-verified)",
          }}
        >
          <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 sm:px-3">
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-0.5 hover:opacity-75 cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      <main className={activeView === "DEMO" ? "flex flex-1 min-h-0 flex-col" : "flex-1"}>
        {activeView === "DEMO" && (
          <LiveDemoView
            vault={vault}
            ownerRules={ownerRules}
            memory={memory}
            activeAgent={activeAgent}
            activeAgentName={activeAgentName}
            trace={trace}
            busyStep={busyStep}
            busyStage={busyStage}
            usePaidSignal={usePaidSignal}
            onTogglePaidSignal={setUsePaidSignal}
            autoQuarantineOnRogue={autoQuarantineOnRogue}
            onToggleAutoQuarantine={setAutoQuarantineOnRogue}
            onRunAgent={handleRunAgent}
            onRunRedTeamInject={handleRedTeamInject}
            onRunRedTeamRogue={handleRedTeamRogue}
            onStopRun={handleStopRun}
            onRefresh={refreshAll}
            onNotify={notify}
            onJumpToIdentity={() => setActiveView("IDENTITY")}
          />
        )}

        {activeView === "IDENTITY" && (
          <div className="mx-auto max-w-[1200px] px-5 py-8 sm:px-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
              <div>
                <p className="font-telemetry text-[11px] uppercase tracking-[0.14em] text-[var(--accent-ens)]">
                  Ethereum Sepolia ENSv2 · {parentNamespace}
                </p>
                <h1 className="mt-1.5 font-editorial text-[34px] leading-tight text-[var(--text-primary)]">
                  Verified Agent Identity &amp; Fleet Permissions
                </h1>
                <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                  Every agent resolves live via Sepolia UniversalResolverV2, links bidirectionally
                  to Hedera ERC-8004, and holds strictly scoped EAC roles.
                </p>
              </div>
              <a
                href={`https://sepolia.app.ens.domains/${parentNamespace}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 font-telemetry text-[12px] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                <span>Open {parentNamespace} on ENS App</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </a>
            </div>

            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <EnsFleetTab
                parentNamespace={parentNamespace}
                agents={agents}
                onRefresh={refreshAll}
                onNotify={notify}
              />
            </div>
          </div>
        )}

        {activeView === "AUDIT" && (
          <div className="mx-auto max-w-[1200px] px-5 py-8 sm:px-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
              <div>
                <p className="font-telemetry text-[11px] uppercase tracking-[0.14em] text-[var(--accent-hedera)]">
                  Hedera Consensus Service &amp; Streamable HTTP MCP
                </p>
                <h1 className="mt-1.5 font-editorial text-[34px] leading-tight text-[var(--text-primary)]">
                  Immutable Audit Black-Box &amp; Protocol Tools
                </h1>
                <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                  Every owner rule, blocked attack, x402 payment, and on-chain revert is anchored
                  on Hedera HCS — and external agents connect via our governed MCP endpoint.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyMcp}
                className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 font-telemetry text-[12px] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                {copiedMcp ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-verified)]" strokeWidth={1.75} />
                ) : (
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                <span>{copiedMcp ? "Copied MCP URL" : "Copy /api/mcp URL"}</span>
              </button>
            </div>

            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <HcsAuditLedgerTab topicId={hcsTopicId} entries={hcsEntries} />
            </div>

            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <McpInspectorTab />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
