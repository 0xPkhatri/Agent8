"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  MinusCircle,
  Radio,
  ShieldAlert,
  ShieldOff,
  Square,
  Trash2,
  X,
  XCircle,
  XOctagon,
} from "lucide-react";
import {
  buildChatChecklist,
  summarizeTraceForChat,
  type ChatChecklistItem,
  type DemoChatTurn,
  type DraftScenario,
} from "./demo-chat";
import type { ActiveBlueprintTrace } from "./types";

const DEFAULT_SIDEBAR_WIDTH = 560;
const MIN_SIDEBAR_WIDTH = 280;
const MAX_SIDEBAR_WIDTH = 640;
const MAX_INPUT_HEIGHT_PX = 220;
const MIN_INPUT_HEIGHT_PX = 44;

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
  busyProposalId?: number | null;
  approvedProposals?: Record<number, string>;
  cancelledProposals?: Record<number, boolean>;
  onProposalAction?: (proposalId: number, decision: "APPROVE" | "CANCEL") => Promise<void>;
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
  busyProposalId = null,
  approvedProposals = {},
  cancelledProposals = {},
  onProposalAction,
  inputRef,
}: DemoChatSidebarProps) {
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const isRunning = Boolean(busyStage);
  const canSend = draftPrompt.trim().length > 0;

  // Auto-expand the chat input up to MAX_INPUT_HEIGHT_PX, then scroll internally
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const scrollH = el.scrollHeight;
    const clamped = Math.max(MIN_INPUT_HEIGHT_PX, Math.min(scrollH, MAX_INPUT_HEIGHT_PX));
    el.style.height = `${clamped}px`;
    el.style.overflowY = scrollH > MAX_INPUT_HEIGHT_PX ? "auto" : "hidden";
  }, [draftPrompt, sidebarWidth, inputRef]);

  const activePendingProposalId =
    trace?.kind === "AGENT_RUN" && trace.execution?.status === "PENDING_APPROVAL"
      ? trace.execution.proposalId ?? null
      : null;

  // Keep latest chat turn & inline approval buttons in view as messages arrive
  useEffect(() => {
    if (turns.length === 0) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, activePendingProposalId]);

  const clampSidebarWidth = (candidate: number) => {
    const viewportCap =
      typeof window !== "undefined"
        ? Math.max(MIN_SIDEBAR_WIDTH, Math.floor(window.innerWidth * 0.48))
        : MAX_SIDEBAR_WIDTH;
    const upper = Math.min(MAX_SIDEBAR_WIDTH, viewportCap);
    return Math.max(MIN_SIDEBAR_WIDTH, Math.min(upper, candidate));
  };

  const handleStartResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    setIsResizing(true);

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handleMove = (ev: PointerEvent) => {
      const next = clampSidebarWidth(startWidth + (ev.clientX - startX));
      setSidebarWidth(next);
    };

    const handleUp = () => {
      setIsResizing(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const handleResizeKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setSidebarWidth((w) => clampSidebarWidth(w + 24));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSidebarWidth((w) => clampSidebarWidth(w - 24));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSubmit();
    }
  };

  const sidebarStyle = {
    "--chat-sidebar-width": `${sidebarWidth}px`,
  } as CSSProperties;

  return (
    <aside
      data-testid="demo-chat-sidebar"
      aria-label="WardVault Agent Chat"
      style={sidebarStyle}
      className="chat-dark-surface relative flex w-full flex-col border-b border-[#262a35] bg-[#14161b] text-[#f4f5f7] lg:h-full lg:min-h-0 lg:w-[min(var(--chat-sidebar-width),42vw)] lg:shrink-0 lg:border-b-0 lg:border-r"
    >
      {/* Top Rail Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#262a35] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-telemetry text-[10px] font-semibold uppercase tracking-[0.14em] text-[#a1a7b5]">
              Command Chat
            </span>
            <span className="inline-flex items-center gap-1 border border-[#262a35] bg-[#1b1e26] px-1.5 py-0.5 font-telemetry text-[9px] uppercase tracking-[0.08em] text-[#22c55e]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
              Hedera 296
            </span>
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

      {/* Scrollable Chat Thread (individual messages show full text — no inner scrollbars) */}
      <div
        data-testid="demo-chat-messages"
        className="chat-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4 min-h-[200px] max-h-[380px] lg:max-h-none"
      >
        {turns.length === 0 ? (
          <div className="space-y-3 pt-2">
            <div className="border border-dashed border-[#262a35] bg-[#1b1e26] p-4 text-[12.5px] leading-relaxed text-[#a1a7b5]">
              <div className="font-telemetry text-[10px] uppercase tracking-[0.12em] text-[#f4f5f7]">
                Ready for Live Demo
              </div>
              <p className="mt-1.5">
                Click <strong className="text-[#f4f5f7]">Steps 1–4</strong> on the right to load the
                real prompt &amp; feed below, or type your own trade instruction directly.
              </p>
              <p className="mt-1.5 text-[11.5px] text-[#6e7585]">
                Press{" "}
                <kbd className="border border-[#262a35] bg-[#14161b] px-1.5 py-0.5 font-telemetry text-[10px] text-[#f4f5f7]">
                  Enter
                </kbd>{" "}
                to send and watch Steps A → B → C update live. Step 5 runs directly from its card
                (no AI).
              </p>
            </div>
          </div>
        ) : (
          <>
            {turns.map((turn) => {
              const isCurrentTurn = turn.id === activeTurnId;
              const reply = isCurrentTurn
                ? summarizeTraceForChat(trace, busyStage)
                : turn.frozenReply || {
                    status: "neutral" as const,
                    headline: "Completed",
                    detail: "See trace output.",
                  };
              const checklist: ChatChecklistItem[] = isCurrentTurn
                ? buildChatChecklist(
                    trace,
                    turn.mode,
                    turn.usePaidSignal ?? usePaidSignal,
                  )
                : turn.frozenChecklist || [];

              const statusAccent =
                reply.status === "verified"
                  ? "#22c55e"
                  : reply.status === "pending"
                    ? "#f59e0b"
                    : reply.status === "blocked" || reply.status === "error"
                      ? "#f43f5e"
                      : "#a1a7b5";

              return (
                <div key={turn.id} className="space-y-2.5">
                  {/* User Message — shows full prompt text cleanly without inner scrollbars */}
                  <div
                    data-testid="chat-user-message"
                    className="ml-4 border border-[#2f3542] bg-[#1b1e26] px-3.5 py-2.5"
                  >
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
                    <p
                      data-testid="chat-user-prompt-text"
                      className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#f4f5f7] break-words [overflow-wrap:anywhere]"
                    >
                      {turn.prompt}
                    </p>
                  </div>

                  {/* Live Step-by-Step Checklist + Concise Outcome */}
                  <div
                    data-testid="chat-step-checklist"
                    className="mr-2 border bg-[#0d0e11] px-3.5 py-3"
                    style={{ borderColor: reply.status === "running" ? "#4b5263" : "#262a35" }}
                  >
                    {checklist.length > 0 && (
                      <ul className="space-y-2">
                        {checklist.map((item) => {
                          const textClass =
                            item.status === "running"
                              ? "text-[#f4f5f7] font-medium"
                              : item.status === "done"
                                ? "text-[#8e95a5]"
                                : item.status === "pending_approval"
                                  ? "text-[#fbbf24]"
                                  : item.status === "blocked" || item.status === "error"
                                    ? "text-[#fb7185]"
                                    : "text-[#6e7585]";

                          return (
                            <li
                              key={item.id}
                              data-step-status={item.status}
                              className="flex items-start gap-2 text-[12px] leading-snug"
                            >
                              {item.status === "done" ? (
                                <CheckCircle2
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22c55e]"
                                  strokeWidth={1.75}
                                />
                              ) : item.status === "running" ? (
                                <Loader2
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#f4f5f7]"
                                  strokeWidth={1.75}
                                />
                              ) : item.status === "pending_approval" ? (
                                <Clock
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f59e0b]"
                                  strokeWidth={1.75}
                                />
                              ) : item.status === "blocked" ? (
                                <XCircle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f43f5e]"
                                  strokeWidth={1.75}
                                />
                              ) : item.status === "error" ? (
                                <XOctagon
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f43f5e]"
                                  strokeWidth={1.75}
                                />
                              ) : item.status === "skipped" ? (
                                <MinusCircle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6e7585]"
                                  strokeWidth={1.5}
                                />
                              ) : (
                                <Circle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4b5263]"
                                  strokeWidth={1.5}
                                />
                              )}
                              <span className={`min-w-0 break-words ${textClass}`}>
                                {item.label}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* Outcome Footer */}
                    <div
                      className={
                        checklist.length > 0
                          ? "mt-2.5 border-t border-[#1f232d] pt-2.5"
                          : ""
                      }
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

                      {reply.pendingProposal && onProposalAction && (
                        <div
                          data-testid={`chat-approval-controls-${reply.pendingProposal.proposalId}`}
                          className="mt-2.5 space-y-2"
                        >
                          {approvedProposals[reply.pendingProposal.proposalId] ? (
                            <a
                              href={approvedProposals[reply.pendingProposal.proposalId]}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center justify-between gap-2 border border-[#22c55e]/50 bg-[#22c55e]/10 px-2.5 py-2 font-telemetry text-[11px] font-medium text-[#22c55e] hover:bg-[#22c55e]/15"
                            >
                              <span>Approved &amp; Executed — View on HashScan</span>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                            </a>
                          ) : cancelledProposals[reply.pendingProposal.proposalId] ? (
                            <div className="border border-[#262a35] bg-[#14161b] px-2.5 py-1.5 font-telemetry text-[11px] text-[#a1a7b5]">
                              Proposal #{reply.pendingProposal.proposalId} cancelled — $0 moved.
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyProposalId === reply.pendingProposal.proposalId}
                                onClick={() =>
                                  void onProposalAction(
                                    reply.pendingProposal!.proposalId,
                                    "APPROVE",
                                  )
                                }
                                className="flex items-center gap-1.5 border border-[#22c55e] bg-[#15803d] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#16a34a] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                <span>
                                  {busyProposalId === reply.pendingProposal.proposalId
                                    ? "Executing..."
                                    : "Approve & Execute"}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={busyProposalId === reply.pendingProposal.proposalId}
                                onClick={() =>
                                  void onProposalAction(
                                    reply.pendingProposal!.proposalId,
                                    "CANCEL",
                                  )
                                }
                                className="flex items-center gap-1 border border-[#2f3542] bg-[#14161b] px-3 py-1.5 text-[12px] text-[#a1a7b5] hover:border-[#f43f5e]/50 hover:text-[#f43f5e] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {reply.status === "running" && (
                        <div className="relative mt-2 h-[2px] w-full overflow-hidden bg-[#1b1e26]">
                          <div className="animate-telemetry-sweep h-full w-1/3 bg-[#e4e6eb]" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Pinned Bottom Auto-Expanding Composer & Compact Demo Options */}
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
          className="border border-[#2f3542] bg-[#14161b] focus-within:border-[#e4e6eb] transition-colors"
        >
          <textarea
            ref={inputRef}
            data-testid="demo-chat-input"
            rows={1}
            value={draftPrompt}
            onChange={(e) => onChangeDraftPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a prompt or click Steps 1–4 on the right, then press Enter..."
            className="chat-scroll block min-h-[44px] max-h-[220px] w-full resize-none bg-transparent px-3 pt-2.5 pb-1.5 text-[13px] leading-relaxed text-[#f4f5f7] placeholder:text-[#6e7585] selection:bg-[#f59e0b] selection:text-[#111113] focus:outline-none"
          />

          <div className="flex items-center justify-between gap-2 border-t border-[#20242e] px-2.5 py-2">
            <span className="font-telemetry text-[10px] text-[#6e7585]">
              Enter to send · Shift+Enter newline
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {isRunning && (
                <button
                  type="button"
                  onClick={onStopRun}
                  aria-label="Stop running stream"
                  title="Stop live run"
                  className="flex h-7 items-center gap-1 border border-[#f43f5e]/50 bg-[#1b1e26] px-2 font-telemetry text-[10px] text-[#f43f5e] hover:bg-[#f43f5e] hover:text-white transition-colors cursor-pointer"
                >
                  <Square className="h-2.5 w-2.5 fill-current" strokeWidth={1.5} />
                  <span>Stop</span>
                </button>
              )}
              <button
                type="submit"
                data-testid="demo-chat-send"
                disabled={!canSend}
                aria-label="Send prompt"
                title="Send prompt (Enter)"
                className="flex h-7 w-7 items-center justify-center bg-[#f59e0b] text-[#111113] hover:bg-[#fbbf24] disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.25} />
              </button>
            </div>
          </div>
        </form>

        {/* Sleek Single-Row Toggle Pills (never clip on short viewports) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={usePaidSignal}
            onClick={() => onTogglePaidSignal(!usePaidSignal)}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-telemetry text-[10.5px] transition-colors cursor-pointer ${
              usePaidSignal
                ? "border-[#a78bfa]/60 bg-[#a78bfa]/15 text-[#f4f5f7]"
                : "border-[#262a35] bg-[#14161b] text-[#6e7585] hover:text-[#a1a7b5]"
            }`}
          >
            <Radio
              className={`h-3 w-3 shrink-0 ${usePaidSignal ? "text-[#a78bfa]" : "text-[#6e7585]"}`}
              strokeWidth={1.75}
            />
            <span>x402 0.01 HBAR</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={autoQuarantineOnRogue}
            onClick={() => onToggleAutoQuarantine(!autoQuarantineOnRogue)}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-telemetry text-[10.5px] transition-colors cursor-pointer ${
              autoQuarantineOnRogue
                ? "border-[#f43f5e]/60 bg-[#f43f5e]/15 text-[#f4f5f7]"
                : "border-[#262a35] bg-[#14161b] text-[#6e7585] hover:text-[#a1a7b5]"
            }`}
          >
            <ShieldAlert
              className={`h-3 w-3 shrink-0 ${autoQuarantineOnRogue ? "text-[#f43f5e]" : "text-[#6e7585]"}`}
              strokeWidth={1.75}
            />
            <span>Auto-Quarantine (Step 5)</span>
          </button>
        </div>
      </div>

      {/* Desktop Draggable Resize Handle on Right Edge */}
      <div
        data-testid="demo-chat-resize-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat sidebar"
        aria-valuemin={MIN_SIDEBAR_WIDTH}
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        onPointerDown={handleStartResize}
        onDoubleClick={() => setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)}
        onKeyDown={handleResizeKeyDown}
        title="Drag to resize chat width (double-click to reset)"
        className={`group hidden lg:flex absolute inset-y-0 -right-1.5 z-20 w-3 cursor-col-resize items-center justify-center ${
          isResizing ? "bg-[#38bdf8]/15" : "hover:bg-[#38bdf8]/10"
        }`}
      >
        <div
          className={`h-12 w-[2px] transition-colors ${
            isResizing
              ? "bg-[#e4e6eb]"
              : "bg-transparent group-hover:bg-[#6e7585]"
          }`}
        />
      </div>
    </aside>
  );
}
