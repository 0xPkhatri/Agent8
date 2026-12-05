# WardVault — Frontend Research & Design Specification (`DESIGN_SPEC.md`)

> **STATUS:** `PLACEHOLDER — RESEARCH & DESIGN PENDING (PHASE 7)`  
> **STRICT RULE:** **NO frontend components, pages, or styles may be implemented** until a dedicated Frontend Design conversation completes Stages A–D below and the project owner explicitly approves this document!

---

## Mandatory 5-Stage Frontend Workflow

| Stage | Activity | Deliverable | Code Allowed? |
| :--- | :--- | :--- | :--- |
| **Stage A** | Research existing design references & inspiration | Populated §1 below | **NO** |
| **Stage B** | Analyze DeFi, cybersecurity/SOC, AI-agent & monitoring dashboards | Populated §2 below | **NO** |
| **Stage C** | Propose WardVault visual direction, UX, navigation & component architecture | Populated §3–§6 below | **NO** |
| **Stage D** | Present complete design proposal to owner for review & explicit approval | Owner sign-off in §7 | **NO** |
| **Stage E** | Incremental frontend implementation against Phase 6 live APIs | Phase 8 (`web/src/`) | **YES (Phase 8 ONLY)** |

---

## Stage A — Design References & Inspiration *(To Be Completed in Phase 7)*

*Instructions for Frontend Design Conversation:* Research and cite 4–6 concrete visual/UX references spanning:
- **Glass-Box AI Telemetry & Security Visualizers** (e.g., live multi-zone packet flow, explicit "wall" boundary indicators, verbatim quote highlighters)
- **DeFi / On-Chain Execution Consoles** (e.g., clean portfolio/vault guardrail meters, crisp explorer tx pills, pending approval cards)
- **Cybersecurity / SOC / Firewall Dashboards** (e.g., distinct visual treatment for untrusted payloads vs verified policy vs blocked/reverted alerts)
- **ENS / Identity Profile Cards** (e.g., human-readable `.eth` identity headers, verified badges, capability tags)

> *[Pending Phase 7 research]*

---

## Stage B — Comparative Dashboard Analysis *(To Be Completed in Phase 7)*

*Instructions for Frontend Design Conversation:* Analyze what works vs. what fails in DeFi + cybersecurity + AI-agent dashboards specifically for a **3-minute hackathon judge demo**:
1. Information density vs. immediate comprehension in <10 seconds.
2. Visual hierarchy that makes the **Dual-Wall Security Thesis** immediately obvious without narration.
3. Preventing visual clutter while keeping real on-chain proofs (HashScan + Sepolia Etherscan links) one click away.
4. Clear visual separation between **Untrusted External Content** (news/signals) and **Owner-Verified Rules** (preventing UX confusion and accidental trust).

> *[Pending Phase 7 analysis]*

---

## Stage C — WardVault Visual Direction, UX & Component Architecture *(To Be Completed in Phase 7)*

### 1. Visual Direction & Design Tokens
- **Theme / Palette:** *(To be proposed: e.g., high-contrast dark security telemetry console vs crisp editorial lab aesthetic — defining exact semantic colors for `UNTRUSTED`, `WARD_ALLOW`, `WARD_HOLD`, `WARD_BLOCK`, `ONCHAIN_VERIFIED`, `QUARANTINED`)*
- **Typography:** *(Display + UI sans + monospace for addresses, quotes, hashes, and JSON)*
- **Motion & Micro-Interactions:** *(Purposeful packet-flow animation across Zone 1 → Wall 1 → Wall 2 during live runs & red-team attacks — no distracting gimmicks)*

### 2. Navigation & Layout Architecture
- **Single-Screen Command Center vs Multi-Tab Layout:** *(Recommend optimal layout for 1280×720 / 1440×900 demo recording without constant page reloads)*
- **Core Functional Surfaces Required by `PLAN.md` & `PROJECT_CONTEXT.md`:**
  1. **Top Command Bar:** Hedera Testnet (`296`) + Sepolia ENSv2 (`11155111`) live status pills, active agent ENSv2 badge (`trader-1.<ns>.eth`), HCS Topic link, copyable live Streamable HTTP MCP URL (`ENSIP-26`).
  2. **Centerpiece — 3-Zone Glass-Box Security Visualizer:**
     - **Zone 1 (Untrusted World & Strategist):** Live spot price, paid x402 Signal Card (with HashScan payment receipt), Untrusted News Feed (safely escaped!).
     - **Wall 1 (The Isolation Ward):** Visual barrier showing *Zero Untrusted Data Crosses*, **Verbatim Owner Quote Highlighter** (green exact match vs red `STOPPED: No matching owner quote`), and Isolated Memory Guard status.
     - **Wall 2 (Hedera `WardVault.sol` & HCS Black-Box):** Live guardrail meters (`Daily Cap`, `Auto-Approve Limit`, `Cooldown`, `Paused`), on-chain execution/revert verdict, and direct HashScan tx link.
  3. **Owner Standing Rules & Human Approval Queue:** Plain-English standing rule editor/chat (showing HCS sequence number), on-chain guardrail sliders/controls, and **Pending Large-Trade Proposals** with one-click **Approve & Execute** / **Cancel**.
  4. **Interactive Red-Team Attack Console:**
     - Button 1: **Inject Poisoned 1px News / Memory Attack** → animates Wall 1 catch + HCS log.
     - Button 2: **Simulate Stolen Agent Key (Bypass Wall 1)** → executes real Hedera revert on Wall 2 + triggers **Auto-Quarantine**.
  5. **ENSv2 Agent Fleet & Identity Inspector:** Live ENSv2 resolution input (`trader-1.<ns>.eth`, `signals.<ns>.eth`), **ENSIP-25** verified badge (Hedera ERC-8004), **ENSIP-26 / 28 / 31** inspector, **EAC** delegated role indicator, **Spawn Gen-2 Agent**, and **Quarantine** actions.
  6. **Immutable Audit Ledger:** Live HCS Mirror Node timeline + Sepolia Etherscan & HashScan verification links.
  7. *(Optional Phase 9 Slot)* **Keeperless HSS (`0x16b`) Guard Status Badge & Schedule Trigger.**

### 3. Component Tree & Data Contract Mapping
*(To be populated in Phase 7 mapping each component strictly to the API contracts defined in `PROJECT_CONTEXT.md §6`.)*

### 4. Key States & Edge Cases
*(Loading/tx-pending states across ~3s Hedera & ~12s Sepolia finality, empty states, RPC error banners, quarantined agent takeover state, rate-limit notices.)*

---

## Stage D — Owner Design Approval Gate

- **Design Proposal Presented:** `PENDING`
- **Owner Review Feedback:** `PENDING`
- **Explicit Approval to Proceed to Phase 8:** `[ ] NOT YET APPROVED`

---

## Stage E — Incremental Frontend Implementation Checklist *(Phase 8 ONLY — Locked Until Stage D Approved)*

- [ ] Step 8.1: Layout shell, typography, semantic design tokens (`web/src/app/layout.tsx`, `globals.css`)
- [ ] Step 8.2: Top Command Bar & ENSv2 Agent Fleet/Identity Inspector
- [ ] Step 8.3: 3-Zone Glass-Box Security Visualizer
- [ ] Step 8.4: Owner Standing Rules, Trade Runner & Pending Human Approvals Queue
- [ ] Step 8.5: Interactive Red-Team Console (Poisoned News + Rogue Key Bypass) & Immutable HCS Audit Feed
- [ ] Step 8.6: End-to-end browser verification (`pnpm --dir web lint` + `pnpm --dir web build` + real testnet click-through)
