"use client";

import type { KeyboardEvent, RefObject } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Radio,
  ShieldAlert,
  ShieldOff,
  Square,
  Trash2,
  X,
  XOctagon,
} from "lucide-react";
import {
  summarizeTraceForChat,
  type DemoChatTurn,
  type DraftScenario,
} from "./demo-chat";
import type { ActiveBlueprintTrace } from "./types";

interface DemoChatSidebarProps {
  activeAgentName: string;
  turns: DemoChatTurn[];
  activeTurnId: number | null;
  trace: ActiveBlueprintTrace;
  busyStage: string | null;
  draftPrompt: string;
  draftScenario: DraftScenario | null;
  onChangeDraftPrompt: (val: string) => void;
  onClearScenario: () => void;
  onSubmit: () => void;
  onStopRun: () => void;
  onClearChat: () => void;
  usePaidSignal: boolean;
  onTogglePaidSignal: (v: boolean) => void;
  autoQuarantineOnRogue: boolean;
  onToggleAutoQuarantine: (v: boolean) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}

export function DemoChatSidebar({
  activeAgentName,
  turns,
  activeTurnId,
  trace,
  busyStage,
  draftPrompt,
  draftScenario,
  onChangeDraftPrompt,
  onClearScenario,
  onSubmit,
  onStopRun,
  onClearChat,
  usePaidSignal,
  onTogglePaidSignal,
  autoQuarantineOnRogue,
  onToggleAutoQuarantine,
  inputRef,
}: DemoChatSidebarProps) {
  const isRunning = Boolean(busyStage);
  const canSend = draftPrompt.trim().length > 0;
  const textareaRows = draftPrompt.includes("\n") || draftPrompt.length > 90 ? 6 : 2;

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSubmit();
    }
  };

  return (
    <aside
      data-testid="demo-chat-sidebar"
      aria-label="WardVault Agent Chat"
      className="flex w-full flex-col border-b border-[#262a35] bg-[#14161b] text-[#f4f5f7] lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[330px] xl:w-[360px] lg:shrink-0 lg:border-b-0 lg:border-r"
    >
      {/* Top Rail Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#262a35] px-4 py-3.5">
        <div className="min-w-0">
          <div className="font-telemetry text-[10px] uppercase tracking-[0.14em] text-[#a1a7b5]">
            Command Chat
          </div>
          <div className="mt-0.5 truncate font-telemetry text-[12px] font-medium text-[#f4f5f7]">
            {activeAgentName}
          </div>
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="flex items-center gap-1 border border-[#262a35] bg-[#1b1e26] px-2.5 py-1 font-telemetry text-[10.5px] text-[#a1a7b5] hover:border-[#4b5263] hover:text-[#f4f5f7] transition-colors cursor-pointer"
            title="Clear chat history"
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.5} />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Scrollable Chat History */}
      <div
        data-testid="demo-chat-messages"
        className="flex-1 space-y-4 overflow-y-auto px-4 py-4 min-h-[180px] max-h-[320px] lg:max-h-none"
      >
        {turns.length === 0 ? (
          <div className="space-y-3 pt-2">
            <div className="border border-dashed border-[#262a35] bg-[#1b1e26] p-3.5 text-[12.5px] leading-relaxed text-[#a1a7b5]">
              <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[#f4f5f7]">
                Ready for Live Demo
              </div>
              <p className="mt-1.5">
                Click <strong className="text-[#f4f5f7]">Steps 1–4</strong> on the right to load the
                real prompt &amp; feed below, or type your own trade instruction directly.
              </p>
              <p className="mt-1.5 text-[11.5px] text-[#6e7585]">
                Press <kbd className="border border-[#262a35] bg-[#14161b] px-1.5 py-0.5 font-telemetry text-[10px] text-[#f4f5f7]">Enter</kbd> to send and watch Steps A → B → C update live. Step 5 runs directly from its card (no AI).
              </p>
            </div>
          </div>
        ) : (
          turns.map((turn) => {
            const reply =
              turn.id === activeTurnId
                ? summarizeTraceForChat(trace, busyStage)
                : turn.frozenReply || {
                    status: "neutral" as const,
                    headline: "Completed",
                    detail: "See trace output.",
                  };

            const statusAccent =
              reply.status === "verified"
                ? "#22c55e"
                : reply.status === "pending"
                  ? "#f59e0b"
                  : reply.status === "blocked" || reply.status === "error"
                    ? "#f43f5e"
                    : "#a1a7b5";

            return (
              <div key={turn.id} className="space-y-2">
                {/* User Message */}
                <div className="ml-4 border border-[#2f3542] bg-[#1b1e26] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-telemetry text-[9.5px] uppercase tracking-[0.1em] text-[#a1a7b5]">
                      You
                    </span>
                    {turn.stepLabel && (
                      <span className="truncate font-telemetry text-[9.5px] text-[#38bdf8]">
                        {turn.stepLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-[12px] leading-relaxed text-[#f4f5f7] break-words [overflow-wrap:anywhere]">
                    {turn.prompt}
                  </p>
                </div>

                {/* Live Agent / Vault Reply */}
                <div
                  className="mr-3 border bg-[#0d0e11] px-3 py-2.5"
                  style={{ borderColor: reply.status === "running" ? "#4b5263" : "#262a35" }}
                >
                  <div className="flex items-center gap-1.5">
                    {reply.status === "verified" ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: statusAccent }}
                        strokeWidth={1.75}
                      />
                    ) : reply.status === "pending" || reply.status === "running" ? (
                      <Clock
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: statusAccent }}
                        strokeWidth={1.75}
                      />
                    ) : reply.status === "blocked" ? (
                      <ShieldOff
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: statusAccent }}
                        strokeWidth={1.75}
                      />
                    ) : reply.status === "error" ? (
                      <XOctagon
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: statusAccent }}
                        strokeWidth={1.75}
                      />
                    ) : null}
                    <span
                      className="font-telemetry text-[10.5px] font-semibold uppercase tracking-[0.06em] break-words"
                      style={{ color: statusAccent }}
                    >
                      {reply.headline}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#a1a7b5] break-words [overflow-wrap:anywhere]">
                    {reply.detail}
                  </p>
                  {reply.status === "running" && (
                    <div className="relative mt-2 h-[2px] w-full overflow-hidden bg-[#1b1e26]">
                      <div className="animate-telemetry-sweep h-full w-1/3 bg-[#e4e6eb]" />
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pinned Bottom Chat Input & Compact Demo Options */}
      <div className="border-t border-[#262a35] bg-[#0d0e11] p-3.5 space-y-2.5">
        {draftScenario && (
          <div
            data-testid="chat-scenario-pill"
            className="flex items-center justify-between gap-2 border border-[#2f3542] bg-[#1b1e26] px-2.5 py-1.5"
          >
            <span className="truncate font-telemetry text-[10.5px] text-[#f4f5f7]">
              Loaded: {draftScenario.label}
            </span>
            <button
              type="button"
              onClick={onClearScenario}
              aria-label="Clear loaded walkthrough scenario"
              className="shrink-0 text-[#a1a7b5] hover:text-[#f4f5f7] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) onSubmit();
          }}
          className="flex items-end gap-2 border border-[#2f3542] bg-[#14161b] p-2 focus-within:border-[#e4e6eb] transition-colors"
        >
          <textarea
            ref={inputRef}
            data-testid="demo-chat-input"
            rows={textareaRows}
            value={draftPrompt}
            onChange={(e) => onChangeDraftPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a prompt or click Steps 1–4 on the right, then press Enter..."
            className="min-w-0 max-h-44 flex-1 resize-none overflow-y-auto bg-transparent px-1.5 py-1 text-[12.5px] leading-snug text-[#f4f5f7] placeholder:text-[#6e7585] focus:outline-none"
          />

          <div className="flex flex-col gap-1.5 shrink-0">
            {isRunning && (
              <button
                type="button"
                onClick={onStopRun}
                aria-label="Stop running stream"
                title="Stop live run"
                className="flex h-8 w-8 items-center justify-center border border-[#f43f5e]/50 bg-[#1b1e26] text-[#f43f5e] hover:bg-[#f43f5e] hover:text-white transition-colors cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
              </button>
            )}
            <button
              type="submit"
              data-testid="demo-chat-send"
              disabled={!canSend}
              aria-label="Send prompt"
              title="Send prompt (Enter)"
              className="flex h-9 w-9 items-center justify-center bg-[#f4f5f7] text-[#111113] hover:bg-white disabled:opacity-35 transition-opacity cursor-pointer"
            >
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </form>

        {/* Compact Live Options */}
        <div className="space-y-1.5 pt-0.5 text-[11px] text-[#a1a7b5]">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={usePaidSignal}
              onChange={(e) => onTogglePaidSignal(e.target.checked)}
              className="accent-[#e4e6eb]"
            />
            <Radio className="h-3 w-3 shrink-0 text-[#a78bfa]" strokeWidth={1.5} />
            <span className="truncate">Pay 0.01 HBAR via x402 for live signal</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoQuarantineOnRogue}
              onChange={(e) => onToggleAutoQuarantine(e.target.checked)}
              className="accent-[#f43f5e]"
            />
            <ShieldAlert className="h-3 w-3 shrink-0 text-[#f43f5e]" strokeWidth={1.5} />
            <span className="truncate">Auto-Quarantine agent after Step 5</span>
          </label>
        </div>
      </div>
    </aside>
  );
}
