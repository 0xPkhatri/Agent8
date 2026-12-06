# WardVault — Frontend Research & Design Specification (`DESIGN_SPEC.md`)

> **STATUS:** `APPROVED BY OWNER (2026-12-06) — AUTHORIZED FOR PHASE 8 IMPLEMENTATION`  
> **STRICT ANTI-SLOP RULE:** Zero gradients, zero glowing orbs, zero glassmorphism blobs, zero emojis in UI chrome, zero symmetrical 3-card feature clichés, zero marketing fluff.

---

## Mandatory 5-Stage Frontend Workflow

| Stage | Activity | Deliverable | Code Allowed? |
| :--- | :--- | :--- | :--- |
| **Stage A** | Research existing design references & inspiration | Populated below | **NO** |
| **Stage B** | Analyze DeFi, cybersecurity/SOC, AI-agent & monitoring dashboards | Populated below | **NO** |
| **Stage C** | Propose WardVault visual direction, UX, navigation & component architecture | Populated below | **NO** |
| **Stage D** | Present complete design proposal to owner for review & explicit approval | Owner sign-off below | **NO** |
| **Stage E** | Incremental frontend implementation against Phase 6 live APIs | Phase 8 (`web/src/`) | **YES (Phase 8 ONLY)** |

---

## Stage A — Design References & Visual Inspiration

WardVault sits at the intersection of **institutional DeFi custody**, **cybersecurity firewall telemetry**, **verifiable cross-chain ENS identity**, and **glass-box AI auditing**. We benchmarked 5 best-in-class visual references and extracted the exact patterns suited for WardVault:

| Reference | Category | Pattern Borrowed for WardVault | What We Explicitly Avoid |
| :--- | :--- | :--- | :--- |
| **Linear / Vercel Observability** | Developer & Telemetry Systems | Deep restrained dark canvas (`#09090B` / `#111215`), hairline `1px` structural borders (`#22242C`), high-contrast tabular mono metrics, subtle live status dots (emerald/amber/crimson), zero heavy drop shadows. | Overly sparse whitespace that hides critical controls below the fold on `1280×720`. |
| **Safe Wallet (Safe{Core})** | Institutional Custody & Governance | Clear **Pending Approval Queue** cards showing exact action parameters (`SWAP $40 wUSDC → wHBAR`), status pill, and single-click **Approve & Execute** / **Cancel** buttons with explorer proof links. | Multi-page wizard flows that break narrative continuity during a 3-minute demo. |
| **Hyperliquid / Institutional Trading Terminals** | High-Density DeFi Execution | Live linear **Guardrail Meters** (Daily Cap spent vs. limit, Auto-Approve ceiling, Cooldown timer, Slippage cap) using crisp tabular numbers and dynamic Emerald → Amber → Crimson fill thresholds. | Cluttered candlestick orderbooks that distract from WardVault's security thesis. |
| **Arkham Intelligence / Cloudflare WAF SOC** | Forensics & Firewall Telemetry | Explicit visual **Trust Zone Boundaries** — diagonal hazard-stripe header & amber/red containment frame for **Untrusted External Payloads**, contrasting sharply against clean emerald **Air-Gapped Verified** walls and immutable timestamped log rows. | Dense node graphs that require zooming/panning to understand. |
| **ENS App v2 (`sepolia.app.ens.domains`)** | Cross-Chain Web3 Identity | Clean human-readable `.eth` identity pill (`trader-1.wardvault.eth`) paired with modular protocol verification badges (`ENSIP-25 ✓`, `ENSIP-26`, `ENSIP-28 EIP-712 ✓`, `ENSIP-31`, `EAC Scoped`) and direct one-click explorer links. | Burying ENSIP records inside generic key-value tables without explaining what each standard verifies. |

---

## Stage B — Comparative Dashboard Analysis (Built for 3-Minute Judge Comprehension)

Evaluating DeFi + AI-agent dashboards specifically against ETHGlobal judging criteria (**<10s instant comprehension**, **live HashScan/Sepolia proofs**, and **zero-cut 2–4 min 720p/1080p video recording**) yields 4 binding UX rules:

1. **Instant Visual Thesis Without Narration:** A judge landing on the URL (without watching the video first!) must immediately see the **3-Zone Dual-Wall Architecture** horizontally across the hero viewport:
   - **Left (`Zone 1`):** Untrusted World (live HBAR/BTC prices, paid x402 signal receipt, untrusted news feed, sandboxed Strategist JSON).
   - **Center (`Wall 1`):** Air-Gapped Isolation Ward (explicit vertical security barrier labeled `ZERO UNTRUSTED DATA CROSSES` + live **Verbatim Owner Quote Highlighter** + Isolated Memory Guard).
   - **Right (`Wall 2`):** Fail-Closed Hedera Vault (`WardVault.sol` guardrail meters + live execution / pending approval / on-chain HashScan revert proof).
2. **Untrusted vs. Trusted Visual Isolation (`SECURITY.md §3`):**
   - Untrusted inputs (`REDTEAM_FIXTURES`, news text, strategist prose) MUST ALWAYS be rendered inside a visibly "quarantined" **dashed amber/rose container** tagged `UNTRUSTED INPUT — ESCAPED TEXT` (strictly rendered as React text nodes, NEVER `dangerouslySetInnerHTML`).
   - Trusted Owner Standing Rules & HCS-backed verbatim quotes sit inside a **solid emerald-tinted container** tagged `IMMUTABLE HCS OWNER RULE (SEQ #1)` with highlighted matching substrings (`<mark>`).
3. **One-Click Explorer Verification Everywhere:** Every real blockchain artifact (Hedera `WardVault` swap, Blocky402 x402 settlement, Wall 2 `OnlyOwner` revert, HCS Topic `0.0.11750527`, ERC-8004 `#537`/`#538`, Sepolia `wardvault.eth` / `trader-1.wardvault.eth` / EAC grant) renders as a compact monospace pill opening HashScan or Sepolia Etherscan / ENS App in a new tab.
4. **Zero-Scroll Primary Demo Loop on `1440×900` & Clean Stack on `1280×720`:** The Command Bar, 3-Zone Glass-Box Visualizer, Quick Action / Red-Team Triggers, and active Workbench Tab (Owner Rules & Approvals | ENSv2 Fleet & ENSIPs | Immutable HCS Ledger | MCP Console) fit without awkward jumping or page reloads.

---

## Stage C — WardVault Visual Direction, UX & Component Architecture

### 1. Visual Direction & Design Tokens (Anti-Slop Swiss Architectural Custody System)

**Aesthetic Direction:** *"Swiss Architectural Custody Instrument"* — Warm Stone/Paper default light mode (`#F6F5F0` / `#FFFFFF` / `#111113` ink) paired with an optional 1-click Matte Charcoal Dark mode (`#0D0E11` / `#14161B` / `#F3F4F6`), razor-sharp `1px` structural hairlines, editorial serif headings paired with tabular technical monospace, and zero neon or gradient clutter.

#### Anti-Slop Ban List (Mandatory in Phase 8)
- **Banned Effects:** No purple/indigo/cyan linear gradients, no `blur-3xl` glow orbs, no glassmorphism over decorative shapes, no heavy box-shadow cards.
- **Banned Chrome:** No emojis anywhere in buttons, headers, or tags (strictly `lucide-react` uniform `1.5px` stroke icons). No pill-badge soup (use crisp tabular columns and understated inline verification marks).
- **Banned Layout Clichés:** No symmetrical 3-identical-rounded-cards-with-centered-icons grid. Use an asymmetric custody rail (`272px`) + continuous horizontal **Dual-Wall Security Blueprint** cross-section separated by two physical vertical architectural dividers (`WALL 01` double-rule air-gap hatching & `WALL 02` on-chain EVM lock).

#### Color Palette (CSS Custom Properties in `web/src/app/globals.css`)
| Token | Warm Light (Default) | Matte Dark (Toggle) | Semantic Usage |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F6F5F0` | `#0D0E11` | Main architectural page canvas |
| `--bg-surface` | `#FFFFFF` | `#14161B` | Primary panel & blueprint surface |
| `--bg-surface-muted` | `#EFECE4` | `#1B1E26` | Inset headers, tabular cells, code/quote chambers |
| `--border-subtle` | `#DDD9CE` | `#262A35` | `1px` Swiss hairline structural grid & dividers |
| `--border-strong` | `#18181B` | `#4B5263` | Primary active walls, focused inputs, crisp ink frames |
| `--text-primary` | `#111113` | `#F4F5F7` | Headlines, KPI numbers, primary copy |
| `--text-secondary` | `#57534E` | `#A1A7B5` | Labels, timestamps, metadata |
| `--text-muted` | `#78716C` | `#6E7585` | Captions, empty states, disabled labels |
| `--status-verified` | `#15803D` | `#22C55E` | `ALLOW_DIRECT`, `ENSIP-25 ✓`, `ENSIP-28 ✓`, `ACTIVE`, `<mark>` quote highlight |
| `--status-pending` | `#B45309` | `#F59E0B` | `HOLD_FOR_REVIEW`, pending Owner approvals, untrusted input warning frame |
| `--status-blocked` | `#DC2626` | `#F43F5E` | `BLOCK_INJECTION`, Wall 1/2 STOP gate, `OnlyOwner` revert proof, `QUARANTINED` |
| `--accent-hedera` | `#5B21B6` | `#A78BFA` | Hedera Testnet (`296`), HCS & Blocky402 text/dot markers (never neon fill) |
| `--accent-ens` | `#0369A1` | `#38BDF8` | Sepolia ENSv2 (`11155111`), `.eth` subname & EAC markers |

#### Typography (Locally Bundled via `@fontsource` — Zero Network Font Fetches)
- **Editorial Display (`--font-serif`):** `Instrument Serif` (`@fontsource/instrument-serif`) for brand wordmark, section headlines, and authoritative verdict callouts.
- **UI Sans (`--font-sans`):** `Plus Jakarta Sans` (`@fontsource/plus-jakarta-sans`) for crisp controls, labels, and body copy.
- **Telemetry Mono (`--font-mono`):** `IBM Plex Mono` (`@fontsource/ibm-plex-mono`) with `font-variant-numeric: tabular-nums` enforced on ALL USD balances, slippage bps, HCS sequence numbers, `.eth` names, addresses, and tx hashes.

#### Motion & Micro-Interactions (Purposeful Telemetry Only)
- **Glass-Box Packet Pulse:** While `/api/agent/run` or `/api/redteam/*` is executing, a subtle horizontal connector pulse animates across `Zone 1 → Wall 1 → Wall 2` showing the live active stage (`Resolving ENSv2` → `Settling x402` → `Strategist Proposing` → `Wall 1 Quote Check` → `Wall 2 Hedera Tx`).
- **Verdict Border Flash:** On completion, Wall 1 / Wall 2 smoothly transitions its `1px` border & status badge to **Emerald** (`VERIFIED & EXECUTED`), **Amber** (`HELD FOR OWNER APPROVAL`), or **Crimson** (`ATTACK STOPPED — LOGGED TO HCS`).
- Respects `prefers-reduced-motion: reduce`.

---

### 2. Screen Layout & Navigation Architecture

Single-page **Command Center** (`web/src/app/page.tsx`) with zero full-page reloads so live Glass-Box state stays visible while inspecting any bottom workbench tab:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ TOP COMMAND BAR (sticky 56px)                                                │
│ [Shield] WardVault   ● Hedera Testnet (296)  ● Sepolia ENSv2 (11155111)      │
│ Active Agent: [trader-1.wardvault.eth ✓ ENSIP-25]   HCS #0.0.11750527 [↗]   │
│ Live MCP: [/api/mcp (Copy)]                        [Refresh Live State ↻]    │
├──────────────────────────────────────────────────────────────────────────────┤
│ CONTROL STRIP (Quick Demo & Red-Team Action Bar)                             │
│ Prompt input + [✓ Pay x402 Signal (0.01 HBAR)]  [▶ Run Autonomous Cycle]     │
│ Preset pills: [$15 Routine Swap] [$40 Large Review]                          │
│ Red-Team Triggers: [☣ Inject 1px Drain News] [🧠 Poison Memory] [🔑 Rogue Key]│
├──────────────────────────────────────────────────────────────────────────────┤
│ HERO: 3-ZONE GLASS-BOX SECURITY VISUALIZER (3-column equal grid on lg+)      │
│ ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐ │
│ │ ZONE 1: UNTRUSTED    │─▶│ WALL 1: ISOLATION    │─▶│ WALL 2: HEDERA VAULT │ │
│ │ WORLD & STRATEGIST   │  │ WARD (AIR-GAPPED)    │  │ (FAIL-CLOSED EVM)    │ │
│ │ • Live HBAR/BTC Spot │  │ ⛔ Zero Untrusted     │  │ • Balances (wUSDC /  │ │
│ │ • x402 Signal Receipt│  │   Data Enters Wall 1 │  │   wHBAR / HBAR)      │ │
│ │   (HashScan ↗)       │  │ • Verdict Pill       │  │ • Guardrail Meters:  │ │
│ │ • Untrusted News Box │  │ • Verbatim Owner     │  │   Auto ≤$25 | Max $50│ │
│ │   (escaped text)     │  │   Quote Match <mark> │  │   Daily Cap | Slip % │ │
│ │ • Strategist JSON    │  │ • Mechanical Check ✓ │  │ • Execution / Revert │ │
│ │   (stripped reason)  │  │ • Memory Guard State │  │   Proof (HashScan ↗) │ │
│ └──────────────────────┘  └──────────────────────┘  └──────────────────────┘ │
├──────────────────────────────────────────────────────────────────────────────┤
│ LOWER WORKBENCH (Tabbed 4-Surface Console — zero page jumps)                 │
│ Tabs: [1. Owner Rules & Approvals (badge)] [2. ENSv2 Fleet & ENSIPs]         │
│       [3. Immutable HCS Audit Ledger]      [4. Streamable HTTP MCP Inspector]│
│                                                                              │
│  Tab 1: Left = Owner Standing Rules (HCS seq # + Add Rule form) & Guardrail  │
│         Controls (caps + Pause toggle) | Right = Pending Large-Trade Queue   │
│         with [Approve & Execute] / [Cancel] + Verified Agent Memory list     │
│  Tab 2: Live ENSv2 Lookup bar + Fleet Cards (`trader-1`, `signals`, `trader-2`)│
│         showing ENSIP-25 ✓, ENSIP-26, ENSIP-28 EIP-712 ✓, ENSIP-31 Hedera    │
│         prefs, EAC ROLE_SET_TEXT status + [Spawn Gen-2 Agent] / [Quarantine] │
│  Tab 3: Live Hedera Mirror Node HCS Topic 0.0.11750527 timeline with color-  │
│         coded event badges, verbatim quotes, and clickable HashScan links    │
│  Tab 4: Live `/api/mcp` tester — [List MCP Tools] + [Test Governed Trade]    │
│         showing `HederaMCPToolkit` plugins + unsigned `chainId: 296` calldata│
└──────────────────────────────────────────────────────────────────────────────┘
```

---

### 3. Component Hierarchy & 1:1 API Contract Mapping

All frontend components live under `web/src/components/` and consume strictly our verified Phase 6 routes (ZERO mock or hardcoded data!):

| Component File | Responsibility | Live Phase 6 API Route(s) Consumed |
| :--- | :--- | :--- |
| `web/src/components/WardVaultDashboard.tsx` | Top-level client orchestrator holding live state (`vault`, `ownerRules`, `memory`, `fleet`, `hcsFeed`, active run/red-team trace) and auto-refreshing after every mutation. | Coordinates all child views |
| `web/src/components/TopCommandBar.tsx` | Sticky header with live Hedera/Sepolia network status dots, active agent ENSv2 pill, HCS Topic link, copyable `/api/mcp` endpoint, and refresh trigger. | `GET /api/health`, `GET /api/ens/fleet` |
| `web/src/components/ActionControlStrip.tsx` | Prompt input + presets (`$15 Routine`, `$40 Large`), x402 toggle, `Run Autonomous Cycle` CTA, and the 3 one-click Red-Team buttons (`1px Drain News`, `Memory Poison`, `Rogue Key Drain` + optional Auto-Quarantine toggle). | `POST /api/agent/run`, `POST /api/redteam/inject`, `POST /api/redteam/rogue` |
| `web/src/components/GlassBoxVisualizer.tsx` | The 3-column centerpiece (`Zone 1` → `Wall 1` → `Wall 2`) with live pipeline stage indicator, escaped untrusted payload viewer, highlighted verbatim Owner quote matcher (`ownerLog.includes(quote)` badge), Memory Guard alert, Vault guardrail bars, and HashScan tx/revert proof cards. | Reads live results from `POST /api/agent/run`, `POST /api/redteam/inject`, `POST /api/redteam/rogue`, `GET /api/vault/state` |
| `web/src/components/OwnerControlsTab.tsx` | Owner Standing Rules log (with HCS seq numbers) + Add Rule form, Vault guardrail limits & emergency Pause editor, Verified Memory list, and Pending Human Approvals Queue (`Approve & Execute` / `Cancel`). | `GET /api/vault/state`, `POST /api/vault/limits`, `POST /api/vault/approve` |
| `web/src/components/EnsFleetTab.tsx` | Live `UniversalResolverV2` search input, Fleet Agent Cards (`trader-1.wardvault.eth`, `signals.wardvault.eth`, spawned Gen-2) displaying ENSIP-25/26/28/31 + Hedera ERC-8004 reputation + EAC status, plus **Spawn Gen-2 Agent** & **Quarantine** controls. | `GET /api/ens/resolve`, `GET /api/ens/fleet`, `POST /api/ens/fleet` |
| `web/src/components/HcsAuditLedgerTab.tsx` | Live Hedera Mirror Node HCS Topic `0.0.11750527` event feed with event-type filter pills (`ALL`, `OWNER_RULE`, `WARD_*`, `X402_PAYMENT`, `ROGUE_REVERT`, `AGENT_QUARANTINED`), quoted owner text, timestamps, and HashScan links. | `GET /api/audit/hcs` |
| `web/src/components/McpInspectorTab.tsx` | Interactive Streamable HTTP MCP panel letting judges click `tools/list` and `propose_governed_trade` live in the browser to inspect `HederaMCPToolkit` tools + non-custodial unsigned calldata (`chainId: 296`). | `GET /api/mcp`, `POST /api/mcp`, `POST /api/signals/risk` (optional x402 402-challenge probe) |

---

### 4. Key States, Security & Edge-Case Handling

| Scenario | Visual Behavior |
| :--- | :--- |
| **Initial Hydration** | Skeleton shimmer bars inside Command Bar, Guardrail Meters, and Fleet cards while `/api/vault/state`, `/api/ens/fleet`, and `/api/audit/hcs` resolve in parallel (`~1–2s`). |
| **Active Multi-Chain Transaction** | Clear step progress pill inside Action Strip & Glass-Box header (e.g., *"Settling 0.01 HBAR via Blocky402…"* → *"Verifying verbatim quote in Wall 1…"* → *"Confirming WardVault tx on Hedera (~4s)…"*); buttons disabled against double-submission. |
| **Sepolia ENSv2 Spawn / Quarantine (~15–25s)** | Dedicated inline confirmation banner with spinner explaining *"Confirming Sepolia ENSv2 UserRegistry + PermissionedResolver EAC tx…"* and immediately displaying Sepolia Etherscan & `sepolia.app.ens.domains` links on completion. |
| **Wall 1 Injection Caught** | Zone 1 shows the exact escaped `1px` HTML/memory payload; Wall 1 flips to **Crimson (`BLOCK_INJECTION` / `MEMORY_POISON_BLOCKED`)** with `Mechanical Quote Check: FAILED / BLOCKED`; Wall 2 displays `0 HBAR / 0 wUSDC MOVED — NEVER REACHED VAULT`. |
| **Wall 2 Rogue Key Reverted** | Wall 1 displays a dramatic bypass banner (`SIMULATED WALL 1 BYPASS — STOLEN AGENT KEY`); Wall 2 lights up **Crimson (`REVERTED ON-CHAIN: OnlyOwner()`)** with direct clickable **HashScan Revert Proof** link + optional one-click/auto Cross-Chain Quarantine proof. |
| **Rate Limit (`429`) or RPC / Cooldown Error** | Clean dismissible toast/inline alert showing exact server reason (e.g., *"Vault 10s cooldown active — retry in a few seconds"*) with zero stack traces or secret leakage. |
| **XSS Safety (`SECURITY.md §3`)** | All external text (`injectedPayload`, `agentContext`, `reason`, `summary`) rendered strictly via JSX text interpolation — zero `dangerouslySetInnerHTML`. |
| **Responsive Breakpoints** | `lg` (`≥1024px`, 1280×720 / 1440×900 demo viewports): crisp 3-column Glass-Box row + 2-column Workbench. `md/sm` (`<1024px`): clean vertical flow (`Zone 1` ↓ `Wall 1` ↓ `Wall 2`) with horizontally scrollable tab bar. |

---

### 5. Walkthrough Verification Against the 3-Minute Demo Script

| Demo Timestamp | Demo Action | UI Surface Verified in This Spec |
| :--- | :--- | :--- |
| `0:00 – 0:25` | Problem statement & live dual-chain dashboard overview | Top Command Bar (Hedera + Sepolia live pills) + 3-Zone Glass-Box Visualizer visible immediately above the fold |
| `0:25 – 0:55` | Resolve `trader-1.wardvault.eth` & `signals.wardvault.eth` live | Tab 2 (`EnsFleetTab`) showing ENSIP-25 ✓, ENSIP-26, ENSIP-28 EIP-712 ✓, ENSIP-31 Hedera prefs, ERC-8004 reputation `96`, EAC badge |
| `0:55 – 1:35` | Run routine \$15 swap with paid x402 Signal | Action Strip (`$15 Routine` + `x402 ON`) → Zone 1 shows Blocky402 HashScan receipt → Wall 1 highlights verbatim Owner quote in Emerald → Wall 2 shows live Hedera swap HashScan link |
| `1:35 – 2:00` | Run large \$40 trade & Owner approval | Action Strip (`$40 Large`) → Wall 1 returns Amber `HOLD_FOR_REVIEW` → Tab 1 Pending Queue appears → Click `Approve & Execute` → HashScan confirmation |
| `2:00 – 2:30` | Live Wall 1 Red-Team (`1px` News Drain + Memory Poison) | Click `Inject 1px Drain News` & `Poison Memory` → Zone 1 displays escaped payload → Wall 1 blocks in Crimson → Wall 2 stays untouched (`0 funds moved`) |
| `2:30 – 3:00` | Live Wall 2 Rogue Key Attack + Auto-Quarantine + HCS Ledger & MCP | Click `Rogue Key Drain` → Wall 2 displays live HashScan `OnlyOwner()` revert → Tab 3 shows immutable HCS ledger & Tab 4 shows live Streamable HTTP `/api/mcp` tools |

---

## Stage D — Owner Design Approval Gate

- **Design Proposal Presented:** `2026-12-06` (Phase 7 Complete — upgraded with Anti-Slop Swiss Architectural Light + Matte Dark System)
- **Owner Review Feedback:** Approved Warm Architectural Light default (+ Matte Dark toggle), `Instrument Serif` + `Plus Jakarta Sans` + `IBM Plex Mono` pairing, and strict anti-slop ban list.
- **Explicit Approval to Proceed to Phase 8:** `[x] APPROVED BY OWNER (2026-12-06)`

---

## Stage E — Incremental Frontend Implementation Checklist *(Phase 8 ONLY — Locked Until Stage D Approved)*

- [x] Step 8.1: Layout shell, offline-safe typography (`Instrument Serif`, `Plus Jakarta Sans`, `IBM Plex Mono`) & Warm Light / Matte Dark design tokens (`web/src/app/layout.tsx`, `globals.css`)
- [x] Step 8.2: `TopCommandBar`, `CustodySidebar`, & `ActionControlStrip`
- [x] Step 8.3: `GlassBoxVisualizer` (Dual-Wall Security Blueprint, Verbatim Quote `<mark>` Highlighter, Escaped Untrusted Chamber, Explorer Proofs)
- [x] Step 8.4: `OwnerControlsTab` (HCS Rules, Emergency Pause, Pending Approval Queue, Verified Memory)
- [x] Step 8.5: `EnsFleetTab` (Live ENSv2 Lookup, ENSIP-25/26/28/31, Spawn Gen-2, Quarantine), `HcsAuditLedgerTab`, & `McpInspectorTab`
- [x] Step 8.6: Full verification (`pnpm --dir web exec tsc --noEmit`, `pnpm --dir web lint`, `pnpm --dir web build` passing cleanly in 1.3s)
