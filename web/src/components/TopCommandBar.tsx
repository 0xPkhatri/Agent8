"use client";

import { Moon, RefreshCw, Sun } from "lucide-react";
import type { VaultStateSnapshot } from "@wardvault/shared";

export type AppView = "DEMO" | "IDENTITY" | "AUDIT";

interface TopCommandBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  vault: VaultStateSnapshot | null;
  pendingCount: number;
  agentCount: number;
  hcsCount: number;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}

export function TopCommandBar({
  activeView,
  onSelectView,
  vault,
  pendingCount,
  agentCount,
  hcsCount,
  theme,
  onToggleTheme,
  onRefresh,
  refreshing,
}: TopCommandBarProps) {
  const usdcBalance = vault ? Number(vault.balances.wUsdc) : null;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
        {/* Brand — Crisp Double-Wall Mark + Editorial Serif */}
        <button
          type="button"
          onClick={() => onSelectView("DEMO")}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[var(--text-primary)]"
          >
            <rect
              x="2"
              y="3"
              width="20"
              height="18"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="9"
              y1="3"
              x2="9"
              y2="21"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="15"
              y1="3"
              x2="15"
              y2="21"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <rect x="11" y="9" width="2" height="6" fill="currentColor" />
          </svg>
          <span className="font-editorial text-[26px] leading-none tracking-tight text-[var(--text-primary)]">
            WardVault
          </span>
        </button>

        {/* 3 Calm Top-Level Views */}
        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          {(
            [
              {
                id: "DEMO",
                label: pendingCount > 0 ? `Live Demo (${pendingCount})` : "Live Demo",
              },
              {
                id: "IDENTITY",
                label: `Agent Identity (${agentCount})`,
              },
              {
                id: "AUDIT",
                label: `Audit & MCP (${hcsCount})`,
              },
            ] as const
          ).map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative px-3 py-2 text-[13px] transition-colors cursor-pointer ${
                  active
                    ? "font-semibold text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[var(--border-strong)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right — Compact Live Balance + Refresh + Theme Toggle */}
        <div className="flex items-center gap-2">
          {usdcBalance !== null && (
            <div className="hidden md:flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-telemetry text-[12px]">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: vault?.limits.paused
                    ? "var(--status-blocked)"
                    : "var(--status-verified)",
                }}
              />
              <span className="font-medium text-[var(--text-primary)]">
                ${usdcBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] text-[var(--text-muted)]">VAULT</span>
            </div>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="flex h-8 w-8 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50 transition-colors cursor-pointer"
            title="Refresh live Hedera & Sepolia balances"
            aria-label="Refresh live state"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              strokeWidth={1.5}
            />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            title={theme === "light" ? "Switch to Matte Dark" : "Switch to Warm Light"}
            aria-label="Toggle color theme"
          >
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
