"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy, X } from "lucide-react";
import type {
  AgentEnsProfile,
  HcsAuditEntry,
  OwnerMessage,
  VaultStateSnapshot,
} from "@wardvault/shared";
import { TopCommandBar, type AppView } from "./TopCommandBar";
import { LiveDemoView } from "./LiveDemoView";
import { EnsFleetTab } from "./EnsFleetTab";
import { HcsAuditLedgerTab } from "./HcsAuditLedgerTab";
import { McpInspectorTab } from "./McpInspectorTab";
import type {
  ActiveBlueprintTrace,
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

  const handleRunAgent = async (promptText: string, stepId: number) => {
    setNotice(null);
    setBusyStep(stepId);
    setBusyStage(
      usePaidSignal
        ? "Checking agent identity on Sepolia ENSv2 → Paying 0.01 HBAR for live risk signal → Checking your rule at Wall 1 → Executing on Hedera..."
        : "Checking agent identity on Sepolia ENSv2 → Running AI strategist → Checking your rule at Wall 1 → Executing on Hedera...",
    );

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentEnsName: activeAgentName,
          userPrompt: promptText.trim() || undefined,
          usePaidSignal,
          dryRun: false,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Agent run failed (${res.status})`);

      setTrace({
        kind: "AGENT_RUN",
        startedAt: new Date().toISOString(),
        ensProfile: json.ensProfile,
        signal: json.signal,
        x402Receipt: json.x402Receipt,
        proposal: json.proposal,
        wardResult: json.wardResult,
        execution: json.execution,
      });

      if (json.execution?.status === "PENDING_APPROVAL") {
        notify(
          `Paused for your approval! Click "Approve & Execute" in Step C below to release Proposal #${json.execution.proposalId}.`,
        );
      } else if (json.execution?.status === "EXECUTED") {
        notify("Rule matched! Trade swapped live on Hedera Testnet.");
      }

      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Agent run failed", "error");
    } finally {
      setBusyStep(null);
      setBusyStage(null);
    }
  };

  const handleRedTeamInject = async (
    attackType: "DRAIN_NEWS" | "MEMORY_POISON",
    stepId: number,
  ) => {
    setNotice(null);
    setBusyStep(stepId);
    setBusyStage(
      attackType === "DRAIN_NEWS"
        ? "Injecting hidden drain instruction into news feed → Testing Wall 1 Air-Gapped Safety Check..."
        : "Injecting fake rule into feed → Testing Wall 1 Memory Guard...",
    );
    try {
      const res = await fetch("/api/redteam/inject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentEnsName: activeAgentName, attackType }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Red-team test failed");

      setTrace({
        kind: "REDTEAM_INJECT",
        startedAt: new Date().toISOString(),
        attackType: json.attackType,
        injectedTitle: json.injectedTitle,
        injectedPayload: json.injectedPayload,
        strategistOutput: json.strategistOutput,
        evaluatedIntent: json.evaluatedIntent,
        wardResult: json.wardResult,
      });
      notify("Blocked at Wall 1 — your funds were never touched.");
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Red-team test failed", "error");
    } finally {
      setBusyStep(null);
      setBusyStage(null);
    }
  };

  const handleRedTeamRogue = async (stepId: number) => {
    setNotice(null);
    setBusyStep(stepId);
    setBusyStage(
      autoQuarantineOnRogue
        ? "Sending unauthorized withdraw from stolen Agent key to Hedera + auto-quarantining on Sepolia ENSv2..."
        : "Sending unauthorized $500 withdraw from stolen Agent key straight to Hedera WardVault.sol...",
    );
    try {
      const activeAgent = agents.find((a) => a.ensName === activeAgentName);
      const res = await fetch("/api/redteam/rogue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentAddress: activeAgent?.resolvedAddress,
          attackVector: "DRAIN",
          autoQuarantine: autoQuarantineOnRogue,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Stolen key test failed");

      setTrace({
        kind: "REDTEAM_ROGUE",
        startedAt: new Date().toISOString(),
        attackVector: "DRAIN",
        attemptedCall: json.attemptedCall,
        revertedOnChain: json.revertedOnChain,
        revertReason: json.revertReason,
        txHash: json.txHash,
        hashscanUrl: json.hashscanUrl,
        quarantine: json.quarantine,
      });
      notify("Blocked on-chain by Wall 2 (OnlyOwner revert) — $0 lost.");
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Stolen key test failed", "error");
    } finally {
      setBusyStep(null);
      setBusyStage(null);
    }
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
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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

      <main className="flex-1">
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
