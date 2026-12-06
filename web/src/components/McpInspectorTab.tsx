"use client";

import { useState } from "react";
import { Play, Radio, Terminal } from "lucide-react";

export function McpInspectorTab() {
  const [busy, setBusy] = useState<string | null>(null);
  const [outputLabel, setOutputLabel] = useState<string>("Ready to query live Streamable HTTP MCP & x402 endpoints");
  const [outputJson, setOutputJson] = useState<string>("");

  const callMcp = async (method: string, params: Record<string, unknown>, label: string) => {
    setBusy(label);
    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      });
      const json = await res.json();
      setOutputLabel(`${label} · HTTP ${res.status}`);
      setOutputJson(JSON.stringify(json, null, 2));
    } catch (err) {
      setOutputLabel(`${label} · ERROR`);
      setOutputJson(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(null);
    }
  };

  const probeX402Challenge = async () => {
    setBusy("x402-402");
    try {
      const res = await fetch("/api/signals/risk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset: "HBAR" }),
      });
      const json = await res.json();
      const header = res.headers.get("payment-required");
      setOutputLabel(`POST /api/signals/risk (Unpaid Probe) · HTTP ${res.status} Payment Required`);
      setOutputJson(
        JSON.stringify(
          {
            httpStatus: res.status,
            hasPaymentRequiredHeader: Boolean(header),
            challenge: json,
          },
          null,
          2,
        ),
      );
    } catch (err) {
      setOutputLabel("x402 Probe · ERROR");
      setOutputJson(err instanceof Error ? err.message : "Probe failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            ENSIP-26 Streamable HTTP MCP (HederaMCPToolkit) &amp; x402 v2 Protocol
          </div>
          <h3 className="mt-0.5 font-editorial text-[22px] text-[var(--text-primary)]">
            Live Protocol Inspector
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => callMcp("tools/list", {}, "MCP tools/list")}
            className="flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--border-strong)] px-3 py-1.5 font-telemetry text-[11px] text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Terminal className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{busy === "MCP tools/list" ? "Listing..." : "tools/list"}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() =>
              callMcp(
                "tools/call",
                {
                  name: "propose_governed_trade",
                  arguments: { buyBase: true, amountUsd: 15, maxSlippageBps: 100 },
                },
                "MCP propose_governed_trade ($15)",
              )
            }
            className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-telemetry text-[11px] text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>
              {busy === "MCP propose_governed_trade ($15)"
                ? "Evaluating..."
                : "propose_governed_trade ($15)"}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={probeX402Challenge}
            className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-telemetry text-[11px] text-[var(--accent-hedera)] hover:border-[var(--accent-hedera)] disabled:opacity-50 cursor-pointer"
          >
            <Radio className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{busy === "x402-402" ? "Probing..." : "Probe HTTP 402 Challenge"}</span>
          </button>
        </div>
      </div>

      <div className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
        <div className="border-b border-[var(--border-subtle)] px-3.5 py-2 font-telemetry text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
          {outputLabel}
        </div>
        <pre className="max-h-72 overflow-auto p-3.5 font-telemetry text-[11px] leading-relaxed text-[var(--text-primary)]">
          {outputJson ||
            "// Click `tools/list`, `propose_governed_trade ($15)`, or `Probe HTTP 402 Challenge` to inspect live JSON-RPC 2.0 & Blocky402 responses."}
        </pre>
      </div>
    </div>
  );
}
