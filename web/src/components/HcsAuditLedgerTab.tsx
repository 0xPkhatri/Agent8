"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { HcsAuditEntry } from "@wardvault/shared";

interface HcsAuditLedgerTabProps {
  topicId: string | null;
  entries: HcsAuditEntry[];
}

const FILTERS = ["ALL", "OWNER_RULE", "WARD", "X402", "ROGUE"] as const;

export function HcsAuditLedgerTab({ topicId, entries }: HcsAuditLedgerTabProps) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");

  const filtered = entries.filter((e) => {
    if (filter === "ALL") return true;
    if (filter === "OWNER_RULE") return e.eventType === "OWNER_RULE";
    if (filter === "WARD")
      return e.eventType.startsWith("WARD_") || e.eventType === "MEMORY_BLOCK";
    if (filter === "X402") return e.eventType === "X402_PAYMENT";
    return e.eventType === "ROGUE_REVERT" || e.eventType === "AGENT_QUARANTINED";
  });

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Hedera Consensus Service · Immutable Audit Black-Box
          </div>
          <div className="mt-0.5 flex items-baseline gap-3">
            <h3 className="font-editorial text-[22px] text-[var(--text-primary)]">
              Topic {topicId || "0.0.11750527"}
            </h3>
            {topicId && (
              <a
                href={`https://hashscan.io/testnet/topic/${topicId}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 font-telemetry text-[11px] text-[var(--accent-hedera)] hover:underline"
              >
                <span>Inspect on HashScan</span>
                <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
              </a>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 font-telemetry text-[10px]">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`border px-2.5 py-1 uppercase transition-colors cursor-pointer ${
                filter === f
                  ? "border-[var(--border-strong)] bg-[var(--border-strong)] text-[var(--bg-surface)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center font-telemetry text-[11px] text-[var(--text-muted)]">
          No HCS messages match filter `{filter}`.
        </div>
      ) : (
        <div className="border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {filtered.map((entry) => {
            const isDanger =
              entry.eventType === "WARD_BLOCK_INJECTION" ||
              entry.eventType === "MEMORY_BLOCK" ||
              entry.eventType === "ROGUE_REVERT" ||
              entry.eventType === "AGENT_QUARANTINED";
            const isVerified =
              entry.eventType === "OWNER_RULE" ||
              entry.eventType === "WARD_ALLOW" ||
              entry.eventType === "TRADE_EXECUTED";

            return (
              <div
                key={`${entry.sequenceNumber}-${entry.consensusTimestamp}`}
                className="grid grid-cols-1 md:grid-cols-[90px_170px_1fr_auto] gap-3 p-3.5 bg-[var(--bg-surface)] text-[12px]"
              >
                <div className="font-telemetry text-[11px] text-[var(--text-muted)]">
                  SEQ #{entry.sequenceNumber}
                </div>
                <div
                  className="font-telemetry text-[11px] font-semibold uppercase"
                  style={{
                    color: isDanger
                      ? "var(--status-blocked)"
                      : isVerified
                        ? "var(--status-verified)"
                        : "var(--accent-hedera)",
                  }}
                >
                  {entry.eventType}
                </div>
                <div className="space-y-1">
                  <div className="text-[var(--text-primary)] leading-relaxed">
                    {entry.summary}
                  </div>
                  {entry.quotedOwnerText && (
                    <div className="font-telemetry text-[11px] text-[var(--text-secondary)]">
                      Verbatim Quote: &ldquo;{entry.quotedOwnerText}&rdquo;
                    </div>
                  )}
                  <div className="font-telemetry text-[10px] text-[var(--text-muted)]">
                    Consensus TS: {entry.consensusTimestamp}
                    {entry.agentEnsName ? ` · ${entry.agentEnsName}` : ""}
                  </div>
                </div>
                <div className="flex items-start justify-end">
                  {entry.hashscanUrl && (
                    <a
                      href={entry.hashscanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 font-telemetry text-[11px] text-[var(--text-primary)] hover:underline"
                    >
                      <span>Proof</span>
                      <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
