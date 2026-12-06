"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Plus,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { AgentEnsProfile } from "@wardvault/shared";

interface EnsFleetTabProps {
  parentNamespace: string;
  agents: AgentEnsProfile[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: "info" | "error") => void;
}

export function EnsFleetTab({
  parentNamespace,
  agents,
  onRefresh,
  onNotify,
}: EnsFleetTabProps) {
  const [lookupName, setLookupName] = useState(`trader-1.${parentNamespace}`);
  const [lookupResult, setLookupResult] = useState<{
    profile: AgentEnsProfile;
    sepoliaExplorerUrl: string;
  } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [spawnLabel, setSpawnLabel] = useState("trader-2");
  const [spawning, setSpawning] = useState(false);
  const [quarantining, setQuarantining] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<{
    sepolia?: string;
    hedera?: string;
    label: string;
  } | null>(null);

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupName.trim()) return;
    setLookingUp(true);
    try {
      const res = await fetch(
        `/api/ens/resolve?name=${encodeURIComponent(lookupName.trim().toLowerCase())}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ENS resolution failed");
      setLookupResult(json);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Resolution failed", "error");
    } finally {
      setLookingUp(false);
    }
  };

  const handleSpawn = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = spawnLabel.trim().toLowerCase();
    if (!clean) return;
    setSpawning(true);
    try {
      const res = await fetch("/api/ens/fleet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SPAWN", label: clean }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to spawn Gen-2 agent");
      setLastTx({
        label: `Spawned ${json.ensName}`,
        sepolia: json.sepoliaEtherscanUrl,
        hedera: json.hederaHashscanUrl,
      });
      onNotify(`Spawned ${json.ensName} on Sepolia ENSv2 UserRegistry + Hedera WardVault.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Spawn failed", "error");
    } finally {
      setSpawning(false);
    }
  };

  const handleQuarantine = async (agent: AgentEnsProfile) => {
    const label = agent.ensName.split(".")[0];
    setQuarantining(agent.ensName);
    try {
      const res = await fetch("/api/ens/fleet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "QUARANTINE",
          label,
          agentAddress: agent.resolvedAddress,
          reason: "Owner fleet quarantine via WardVault Dashboard",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Quarantine failed");
      setLastTx({
        label: `Quarantined ${json.ensName}`,
        sepolia: json.sepoliaEtherscanUrl,
        hedera: json.hederaHashscanUrl,
      });
      onNotify(`Quarantined ${json.ensName}: Sepolia EAC revoked & Hedera Vault locked.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Quarantine failed", "error");
    } finally {
      setQuarantining(null);
    }
  };

  return (
    <div className="p-5 space-y-5">
      {/* Top Bar — Live UniversalResolverV2 Lookup + Spawn Gen-2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleResolve}
          className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Live Sepolia UniversalResolverV2 Lookup (Zero Hardcoding)
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={lookupName}
              onChange={(e) => setLookupName(e.target.value)}
              className="h-9 flex-1 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-telemetry text-[12px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookingUp}
              className="flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--border-strong)] px-3 font-telemetry text-[11px] text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{lookingUp ? "Resolving..." : "Resolve"}</span>
            </button>
          </div>
        </form>

        <form
          onSubmit={handleSpawn}
          className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Spawn Gen-2 Subname ({parentNamespace} UserRegistry + EAC)
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="flex h-9 flex-1 items-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-telemetry text-[12px]">
              <input
                type="text"
                value={spawnLabel}
                onChange={(e) => setSpawnLabel(e.target.value)}
                disabled={spawning}
                className="w-full bg-transparent text-[var(--text-primary)] focus:outline-none"
                placeholder="trader-2"
              />
              <span className="text-[var(--text-muted)] shrink-0">.{parentNamespace}</span>
            </div>
            <button
              type="submit"
              disabled={spawning || !spawnLabel.trim()}
              className="flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-telemetry text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--border-strong)] hover:text-[var(--bg-surface)] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{spawning ? "Deploying (~20s)..." : "Spawn Gen-2"}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Latest Fleet Mutation Proof */}
      {lastTx && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--status-verified-border)] bg-[var(--status-verified-soft)] px-3.5 py-2 font-telemetry text-[11px]">
          <span className="font-medium text-[var(--status-verified)]">{lastTx.label}</span>
          <div className="flex items-center gap-4">
            {lastTx.sepolia && (
              <a
                href={lastTx.sepolia}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-[var(--accent-ens)] hover:underline"
              >
                <span>Sepolia Etherscan</span>
                <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
              </a>
            )}
            {lastTx.hedera && (
              <a
                href={lastTx.hedera}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-[var(--accent-hedera)] hover:underline"
              >
                <span>Hedera HashScan</span>
                <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Optional On-Demand Lookup Result */}
      {lookupResult && (
        <div className="border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-center justify-between">
            <span className="font-telemetry text-[11px] font-semibold text-[var(--text-primary)]">
              LIVE RESOLUTION: {lookupResult.profile.ensName}
            </span>
            <a
              href={lookupResult.sepoliaExplorerUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 font-telemetry text-[11px] text-[var(--accent-ens)] hover:underline"
            >
              <span>Open in ENS App</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </a>
          </div>
          <pre className="mt-2 max-h-48 overflow-auto border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-telemetry text-[11px] text-[var(--text-secondary)]">
            {JSON.stringify(lookupResult.profile, null, 2)}
          </pre>
        </div>
      )}

      {/* Architectural Swiss Fleet Table */}
      <div className="border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        {agents.map((agent) => {
          const isQuarantined = agent.statusRecord === "QUARANTINED";
          const isBusy = quarantining === agent.ensName;
          return (
            <div key={agent.ensName} className="p-4 bg-[var(--bg-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <a
                    href={`https://sepolia.app.ens.domains/${agent.ensName}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 font-telemetry text-[14px] font-semibold text-[var(--text-primary)] hover:underline"
                  >
                    <span>{agent.ensName}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[var(--accent-ens)]" strokeWidth={1.5} />
                  </a>
                  <span className="font-telemetry text-[11px] text-[var(--text-muted)]">
                    {agent.resolvedAddress}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className="font-telemetry text-[11px] font-semibold uppercase"
                    style={{
                      color: isQuarantined
                        ? "var(--status-blocked)"
                        : "var(--status-verified)",
                    }}
                  >
                    {agent.statusRecord}
                  </span>
                  {!isQuarantined && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleQuarantine(agent)}
                      className="flex items-center gap-1 border border-[var(--status-blocked-border)] px-2.5 py-1 font-telemetry text-[10px] uppercase text-[var(--status-blocked)] hover:bg-[var(--status-blocked)] hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
                      <span>{isBusy ? "Revoking..." : "Quarantine"}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 4 Official ENSIP Verification Columns (No Pill Soup) */}
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px border border-[var(--border-subtle)] bg-[var(--border-subtle)] font-telemetry text-[11px]">
                <div className="bg-[var(--bg-canvas)] p-2.5">
                  <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    ENSIP-25 · ERC-8004 Link
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-medium">
                    {agent.ensip25Verified ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[var(--status-verified)]"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <XCircle
                        className="h-3.5 w-3.5 text-[var(--text-muted)]"
                        strokeWidth={1.5}
                      />
                    )}
                    <span>
                      {agent.ensip25Verified
                        ? `Verified #${agent.agentId}`
                        : "Not Linked"}
                    </span>
                  </div>
                  {agent.reputationScore !== undefined && (
                    <div className="mt-0.5 text-[10px] text-[var(--status-verified)]">
                      Hedera Rep Score: {agent.reputationScore}/100
                    </div>
                  )}
                </div>

                <div className="bg-[var(--bg-canvas)] p-2.5">
                  <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    ENSIP-26 · Discovery
                  </div>
                  <div className="mt-1 truncate text-[var(--text-primary)]" title={agent.mcpEndpoint}>
                    MCP: {agent.mcpEndpoint || "—"}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[var(--text-secondary)]">
                    {agent.agentContext.slice(0, 56)}...
                  </div>
                </div>

                <div className="bg-[var(--bg-canvas)] p-2.5">
                  <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    ENSIP-28 · EIP-712 Consent
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-medium">
                    {agent.ensip28ConsentVerified ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[var(--status-verified)]"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <XCircle
                        className="h-3.5 w-3.5 text-[var(--text-muted)]"
                        strokeWidth={1.5}
                      />
                    )}
                    <span>
                      {agent.ensip28ConsentVerified ? "Sig Verified (296)" : "Unverified"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                    Vault: {agent.vaultAddress.slice(0, 10)}...
                  </div>
                </div>

                <div className="bg-[var(--bg-canvas)] p-2.5">
                  <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    ENSIP-31 · Payment Prefs
                  </div>
                  <div className="mt-1 space-y-0.5 text-[10px] text-[var(--text-primary)]">
                    {agent.paymentPreferences.length > 0 ? (
                      agent.paymentPreferences.map((pref, i) => (
                        <div key={i} className="truncate">
                          {i + 1}. {pref}
                        </div>
                      ))
                    ) : (
                      <span className="text-[var(--text-muted)]">None</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
