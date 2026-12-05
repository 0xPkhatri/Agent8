# WardVault — Master Implementation Plan (`PLAN.md`)

> **Status:** PLANNING ONLY — Awaiting explicit owner approval before Phase 0 begins.  
> **Companion Docs:** [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) · [TASK_BOARD.md](./TASK_BOARD.md) · [EXTERNAL_DEPENDENCIES.md](./EXTERNAL_DEPENDENCIES.md) · [SECURITY.md](./SECURITY.md) · [DESIGN_SPEC.md](./DESIGN_SPEC.md)  
> **Event:** ETHGlobal Agentic Markets 2026 — Classic ("From Scratch") Track  
> **Submission Cutoff:** Sunday, Dec 6, 2026 — 12:00 PM EST / 17:00 UTC / 10:30 PM IST *(verify live countdown on Hacker Dashboard)*

---

## 1. Project Overview

**WardVault** is a **Glass-Box, Dual-Walled Autonomous DeFi Agent Platform** built on **Hedera Testnet** and **ENSv2 (Sepolia)**. It enables AI agents to discover market intelligence, pay for live risk signals via **x402**, and execute DeFi swaps/rebalances autonomously while making it structurally impossible for prompt injections, memory poisoning, or even a compromised agent key to drain user funds.

- **Wall 1 — The Isolation Ward (Off-Chain):** An air-gapped Checker and Memory Writer with zero tools, zero internet access, and zero exposure to untrusted external content (news feeds, token descriptions, third-party agent responses). Every proposed trade or memory write requires **mechanical verbatim owner-quote verification** (`ownerLog.includes(quotedText)`).
- **Wall 2 — The On-Chain Guardrailed Vault (Hedera):** A fail-closed Solidity vault (`WardVault.sol`) enforcing hard on-chain spending limits, cooldowns, slippage bounds, human approval queues for large trades, and **zero withdraw capability for the agent key**, paired with an immutable **HCS (Hedera Consensus Service)** decision audit black-box and optional **HSS (`0x16b`)** keeperless scheduling.
- **Identity & Fleet Plane (ENSv2 on Sepolia + ERC-8004 on Hedera):** Live ENSv2 subnames (`trader-1.<ns>.eth`, `signals.<ns>.eth`), full **ENSIP-25 / 26 / 28 / 31** metadata, **Enhanced Access Control (EAC)** scoped record delegation, and one-click **Auto-Quarantine & Gen-2 Respawn** when an agent breaches policy.

---

## 2. Product Requirements & ETHGlobal Scope Classification

### Target Tracks (Max 2 Partner Prizes Selected — Under Max-3 Cap)
1. **Hedera — 🧠 Smartest DeFi Agent** ($7,000 pool: 1st $4,000 / 2nd $2,000 / 3rd $1,000)
2. **ENS — 🤖 Best Integration of AI Agents with ENSv2** ($5,000 pool: 1st $2,000 / 2nd $1,500 / 3rd $1,000 / 4th $500)
3. **ETHGlobal Finalist (Top 10 — Classic Track)**

*(Explicitly NOT targeting Hedera "Built on Hedera" [Continuity only] or "Most Profitable Agent" [requires real non-builder counterparty revenue].)*

### Priority Classification

| Priority Tier | Feature / Requirement | Track Impact | Target Phase |
| :--- | :--- | :--- | :--- |
| **Mandatory (Track Qualification)** | Real autonomous AI DeFi action executed on Hedera Testnet (HashScan tx) | Hedera DQ gate | Phases 1, 2, 5, 6 |
| **Mandatory (Track Qualification)** | Real ENSv2 names registered & resolving live on Sepolia (zero mocks/hardcoding) | ENS DQ gate | Phase 4 |
| **Mandatory (Track Qualification)** | Working public live hosted URL (Vercel) — video alone disqualifies ENS & Finalists | ENS + Finalist DQ gate | Phase 10 |
| **Mandatory (Track Qualification)** | Public GitHub repo, incremental git commits, `PLAN.md`, AI disclosure, README decision docs | Finalist + Hedera DQ gate | All Phases + Phase 10 |
| **Mandatory (Track Qualification)** | Direct-uploaded 2–4 min ≥720p human-voiced video (no TTS, no music, no speed-ups) | ETHGlobal auto-check | Phase 10 |
| **High-Value Competitive** | Wall 1 Isolation Ward + exact verbatim quote verifier + memory-poisoning defense | Finalist WOW + Hedera Guardrails | Phase 5 |
| **High-Value Competitive** | Wall 2 Fail-Closed `WardVault.sol` (caps, cooldown, pending large-trade approval, Rogue Key reverts) | Hedera Guardrails + Finalist | Phases 1, 2 |
| **High-Value Competitive** | Immutable **HCS** audit black-box (every quote check, blocked attack & trade on HashScan) | Hedera Extra Points | Phase 3 |
| **High-Value Competitive** | **ERC-8004** Identity + Reputation on Hedera Testnet linked via **ENSIP-25** | Hedera + ENS Extra Points | Phases 3, 4 |
| **High-Value Competitive** | **ENSv2 Subtree Fleet + EAC** (spawn `trader-2`, scoped status edit, auto-quarantine revoke) | ENS 1st-Place Differentiator | Phase 4 |
| **High-Value Competitive** | **ENSIP-26** (`agent-context`, `agent-endpoint[mcp]`), **ENSIP-28** (vault), **ENSIP-31** (Hedera pay prefs) | ENS 1st-Place Differentiator | Phase 4 |
| **High-Value Competitive** | **x402 Paid Signal Agent** on Hedera (`trader-1` pays `signals` over HTTP 402) | Hedera Extra Points (multi-agent + x402) | Phase 6 |
| **High-Value Competitive** | **Glass-Box 3-Zone Visualizer UI** + interactive Red-Team Playground (Poisoned News + Rogue Key) | Finalist Usability & WOW | Phases 7, 8 |
| **High-Value Competitive** | Live Streamable HTTP **MCP Server** (`/api/mcp`) discoverable via `ENSIP-26` | ENS + Ecosystem Interop | Phase 6 |
| **Optional Enhancement (Decoupled)** | **Hedera Schedule Service (`0x16b`, HIP-1215)** keeperless on-chain safety schedule | Hedera Novelty Bonus | Phase 9 |
| **Optional Enhancement (Deferrable)** | Ethereum Mainnet parent ENSv2 registration (Sepolia fully qualifies; Mainnet = bonus) | ENS Bonus Only | Phase 10 (if funded) |
| **Optional Enhancement (Deferrable)** | External SaucerSwap Testnet adapter (in addition to live-pegged `WardAmmDex.sol`) | Nice-to-have | Deferred unless fast |
| **High-Risk (Explicitly Deferred)** | Hedera Mainnet real-money trading, custom zkML proofs, PostgreSQL/Docker infra, native desktop app | Time sink / high failure risk | Out of Scope |

---

## 3. Complete System Architecture

```text
                       ┌───────────────────────────────────────────┐
                       │     Glass-Box Web Dashboard (Next.js)     │
                       │  & External MCP Clients (Streamable HTTP) │
                       └─────────────────────┬─────────────────────┘
                                             │
                 ┌───────────────────────────┼───────────────────────────┐
                 ▼                           ▼                           ▼
   ┌───────────────────────────┐ ┌─────────────────────────┐ ┌─────────────────────────┐
   │  IDENTITY & FLEET PLANE   │ │   WALL 1: ISOLATION     │ │  PAID SIGNAL AGENT      │
   │  ENSv2 (Sepolia 11155111) │ │   WARD (Server-Side)    │ │  /api/signals/risk      │
   │  • Parent Namespace       │ │  • Main Strategist LLM  │ │  • HTTP 402 Paywall     │
   │  • UserRegistry Subtree   │ │    (sees untrusted web/ │ │  • @x402/hedera         │
   │  • EAC Scoped Roles       │ │     news + x402 signal) │ │  • Blocky402 Testnet    │
   │  • ENSIP-25/26/28/31      │ │  • Air-Gapped Checker   │ │    Facilitator          │
   │  • Auto-Quarantine/Spawn  │ │    (owner quotes ONLY)  │ │  • Live BTC/HBAR Risk   │
   └─────────────┬─────────────┘ │  • Verbatim Quote Check │ └────────────┬────────────┘
                 │               │  • Isolated Memory Gate │              │
                 │ ENSIP-25      └────────────┬────────────┘              │ x402 HBAR/USDC
                 │ back-link                  │                           │ settlement
                 ▼                            ▼                           ▼
   ┌───────────────────────────────────────────────────────────────────────────────────┐
   │                     EXECUTION & AUDIT PLANE: HEDERA TESTNET (296)                 │
   │  • WardVault.sol (Fail-closed limits, Pending Owner Queue, No Agent Withdraw)     │
   │  • WardAmmDex.sol (Constant-product wHBAR/wUSDC pool pegged to live spot price)   │
   │  • HCS Audit Topic (Immutable log of every quote check, block, trade, receipt)    │
   │  • ERC-8004 Identity (0x4c74...) & Reputation (0xc565...) Registries              │
   │  • [Phase 9] HSS System Contract (0x16b, HIP-1215) Keeperless Safety Schedule     │
   └───────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Component Responsibilities

| Component | Responsibility | Strict Boundary |
| :--- | :--- | :--- |
| **`contracts/` (Hedera EVM)** | `WardVault.sol` (guardrails, proposals, quarantine), `WardAmmDex.sol` (test DeFi swap venue), `TestToken.sol`, optional `WardScheduler.sol` (HSS `0x16b`). | Never trusts off-chain callers; enforces every cap/cooldown/slippage/role rule on-chain. |
| **`packages/shared/`** | Canonical TypeScript interfaces, Zod schemas, error types, and chain/deployment config loaders. | Pure types/schemas/helpers — no side effects, no secrets, no UI code. |
| **Hedera Service (`web/src/lib/hedera/`)** | Vault RPC client, HCS audit logger + Mirror Node reader, ERC-8004 Identity/Reputation client, x402 client & verifier, HSS scheduler. | Server-only; reads private keys strictly from server env vars. |
| **ENSv2 Service (`web/src/lib/ens/`)** | Live Sepolia ENSv2 resolution (`UniversalResolverV2`), ENSIP-25/26/28/31 encoder/decoder, subname spawning (`UserRegistry`), EAC role grant/revoke. | Real Sepolia RPC calls only — zero mocked resolution. |
| **AI & Isolation Ward (`web/src/lib/ai/`)** | `MainStrategist` (untrusted context), `IsolationWardChecker` (isolated owner-only context + verbatim substring check), `IsolatedMemoryWriter`. | **Hard code boundary:** untrusted text types cannot be passed into Checker or Memory Writer functions (see [SECURITY.md](./SECURITY.md)). |
| **API & MCP Layer (`web/src/app/api/`)** | REST endpoints for UI + `POST /api/signals/risk` (x402 gated) + `POST /api/mcp` (Streamable HTTP MCP server). | Follows Next.js 16 conventions (`web/AGENTS.md`); validates all inputs with Zod. |
| **Glass-Box Frontend (`web/src/components/`, `web/src/app/`)** | Visual 3-zone telemetry, ENSv2 fleet explorer, standing rules chat, human approval queue, red-team simulator, HashScan/Etherscan links. | Designed & approved in Phase 7 ([DESIGN_SPEC.md](./DESIGN_SPEC.md)) before any code is written in Phase 8. |

---

## 5. Technology Stack

- **Monorepo & Runtime:** Existing `pnpm@10.10.0` workspace, Node.js `v26.12.1`, TypeScript `^5`
- **Web Framework:** Existing `web/` scaffold — **Next.js `16.5.0`** (App Router), **React `19.3.1`**, **Tailwind CSS `4.3.3`**, ESLint `^10` *(must follow `web/node_modules/next/dist/docs/` per `web/AGENTS.md`)*
- **Smart Contracts:** Hardhat + Solidity `^0.8.24` (compiled & deployed to Hedera Testnet RPC `https://testnet.hashio.io/api`, Chain ID `296`)
- **Hedera Libraries:** `@hiero-ledger/sdk` (Project Hiero official JS SDK), `@hashgraph/hedera-agent-kit` (v4 modular plugins: `coreConsensusPlugin`, `coreConsensusQueryPlugin`, `coreEVMPlugin`, `coreAccountQueryPlugin` + `AgentMode.AUTONOMOUS` / `AgentMode.RETURN_BYTES`), `@hashgraph/hedera-agent-kit-mcp` (`HederaMCPToolkit`), `viem`, `@x402/core`, `@x402/hedera` (x402 v2 with open-access Blocky402 testnet facilitator `https://api.testnet.blocky402.com` + self-hosted fallback)
- **ENSv2 Libraries:** `viem` targeting Sepolia (`11155111`) ENSv2 contracts (`PermissionedResolver` DNS-encoded calls, `UserRegistry` ERC-1155 + `setSubregistry()`, `UniversalResolverV2`) + ENSIP-24 `data()`/`setData()` & ERC-7930 binary codecs (informed by official `docs.ens.domains/llms.txt` and `ensdomains/ens-cli` unsigned-calldata pattern)
- **Official AI-Builder References:** `docs.hedera.com/mcp` & `docs.hedera.com/llms.txt`, `github.com/hedera-dev/hedera-skills`, `docs.ens.domains/llms.txt` & `docs.ens.domains/building-with-ai/`
- **AI / LLM:** `@google/genai` using `GEMINI_API_KEY` (`gemini-4-hydrogen` / `gemini-3.5-flash-lite` with strict JSON schema output)
- **MCP:** `@modelcontextprotocol/sdk` (Streamable HTTP transport)
- **State Persistence:** Lightweight JSON/SQLite-free server state backed by **on-chain source of truth** (Hedera Vault state + HCS Mirror Node + Sepolia ENSv2) + in-memory/Upstash-optional session log for Vercel serverless compatibility *(see Risk #5 in Section 20)*
- **Hosting:** Vercel (connected to `github.com/0xPkhatri/Agent8`)

---

## 6. Repository and Folder Structure Proposal

Preserves existing root files (`package.json`, `README.md`, `hackathon_brief.md`, `workshop_notes.md`, `wardvault_research.md`, `web/`) and extends cleanly:

```text
/Users/prakash_mac/Code/agentETH/
├── PLAN.md                      # Master implementation plan (this file)
├── PROJECT_CONTEXT.md           # Shared multi-conversation architecture & API contracts
├── TASK_BOARD.md                # Live phase tracker & handoff report format
├── EXTERNAL_DEPENDENCIES.md     # Human actions, wallets, faucets, keys & statuses
├── SECURITY.md                  # Security boundaries, threat model & invariants
├── DESIGN_SPEC.md               # Frontend research & approved UI specification
├── .env.example                 # Template of required env vars (never real secrets)
├── config/
│   └── deployments.json         # Verified Hedera Testnet & Sepolia ENSv2 addresses
├── packages/
│   └── shared/                  # Shared TS types, Zod schemas, ERC-7930 helpers
│       ├── package.json
│       └── src/
│           ├── types.ts
│           ├── schemas.ts
│           ├── erc7930.ts
│           └── index.ts
├── contracts/                   # Hardhat workspace for Hedera Testnet (296)
│   ├── hardhat.config.ts
│   ├── package.json
│   ├── contracts/
│   │   ├── WardVault.sol
│   │   ├── WardAmmDex.sol
│   │   ├── TestToken.sol
│   │   └── interfaces/
│   │       └── IHederaScheduleService.sol
│   ├── scripts/
│   │   ├── deploy.ts
│   │   ├── configure-vault.ts
│   │   ├── rogue-attack.ts
│   │   └── schedule-guard.ts    # Phase 9
│   └── test/
│       ├── WardVault.test.ts
│       └── WardAmmDex.test.ts
└── web/                         # Existing Next.js 16.5 App Router package
    ├── AGENTS.md                # Preserved Next.js 16 notice
    ├── src/
    │   ├── app/
    │   │   ├── page.tsx
    │   │   └── api/
    │   │       ├── health/route.ts
    │   │       ├── ens/resolve/route.ts
    │   │       ├── ens/fleet/route.ts
    │   │       ├── signals/risk/route.ts      # x402-protected Signal Agent
    │   │       ├── agent/run/route.ts         # Full Strategist -> Wall 1 -> Wall 2 loop
    │   │       ├── vault/state/route.ts
    │   │       ├── vault/approve/route.ts
    │   │       ├── vault/limits/route.ts
    │   │       ├── redteam/inject/route.ts    # Wall 1 Poisoned News + Memory test
    │   │       ├── redteam/rogue/route.ts     # Wall 2 Raw Key Revert + Quarantine
    │   │       ├── audit/hcs/route.ts         # HCS Mirror Node audit feed
    │   │       └── mcp/route.ts               # Streamable HTTP MCP Server
    │   ├── lib/
    │   │   ├── ai/              # MainStrategist, IsolationWardChecker, MemoryWriter
    │   │   ├── hedera/          # Vault client, HCS logger, ERC-8004, x402, HSS
    │   │   ├── ens/             # ENSv2 Sepolia resolver, fleet spawner, EAC, ENSIP codecs
    │   │   └── store/           # Owner rules & message log store
    │   └── components/          # Created ONLY in Phase 8 after Phase 7 Design approval
    └── tests/                   # Unit & integration tests for AI, Hedera, ENSv2, API
```

---

## 7. Smart Contract Architecture (Hedera Testnet — Chain ID `296`)

### 7.1 `WardVault.sol` (Fail-Closed Guardrailed Vault)
- **Roles:**
  - `owner` (Owner EOA — deploys contract, sets limits, withdraws funds, approves/cancels pending trades, registers/quarantines agents, pauses vault).
  - `activeAgents[address]` mapping + `quarantinedAgents[address]` mapping (dust-gas Agent EOAs — **zero withdraw function**).
- **Fail-Closed Defaults:** All limits initialize to `0` (`maxTradeUsd = 0`, `maxDailyUsd = 0`, `autoApproveUsd = 0`) until explicitly configured by `owner`.
- **Enforced Guardrails (`Limits` struct):**
  - `maxTradeUsd` (6 decimals): hard ceiling per single trade.
  - `autoApproveUsd` (6 decimals): ceiling for immediate autonomous execution; trades where `autoApproveUsd < amount <= maxTradeUsd` **must** use `proposeTrade()` (Pending Approval queue).
  - `maxDailyUsd` (6 decimals): UTC-day rolling spend tracked via `block.timestamp / 1 days`.
  - `cooldownSec`: minimum seconds between executed trades.
  - `maxSlippageBps`: maximum allowed deviation vs reference DEX spot price.
  - `paused`: global owner emergency kill-switch.
- **Core Functions:**
  - `executeTrade(bool buyBase, uint256 amountIn, uint256 minOut, bytes32 hcsAuditHash, string calldata reason)` (`onlyActiveAgent`, `!paused`, enforces `amount <= autoApproveUsd`, `dailySpend`, `cooldown`, `slippage`, executes swap on allowlisted `dex` only, emits `TradeExecuted`).
  - `proposeTrade(bool buyBase, uint256 amountIn, uint256 minOut, bytes32 hcsAuditHash, string calldata reason)` (`onlyActiveAgent`, enforces `amount <= maxTradeUsd`, stores `Proposal` with status `PENDING`, emits `TradeProposed`).
  - `approveProposal(uint256 proposalId)` / `cancelProposal(uint256 proposalId)` (`onlyOwner`).
  - `quarantineAgent(address agent, string calldata reason)` (`onlyOwner`, sets `activeAgents[agent] = false`, `quarantinedAgents[agent] = true`, emits `AgentQuarantined`).
  - `addAgent(address agent)` (`onlyOwner`, reverts if previously quarantined).
  - `withdraw(address token, uint256 amount, address to)` (`onlyOwner` ONLY — never callable by agents).
- **Phase 9 Extension (HSS `0x16b`):**
  - `scheduleSafetyCheck(uint256 delaySec, uint256 gasLimit)` calls `IHederaScheduleService(0x16b).hasScheduleCapacity` & `scheduleCall` to invoke `runScheduledSafetyCheck()` autonomously on-chain.

### 7.2 `WardAmmDex.sol` + `TestToken.sol`
- Simple, auditable constant-product AMM (`x * y = k`, 30 bps fee) pairing `wHBAR` (8 decimals) and `wUSDC` (6 decimals) on Hedera Testnet, seeded by owner at live market ratio so every demo swap settles deterministically in ~3s on HashScan without external testnet liquidity droughts.

---

## 8. AI Agent Architecture (Dual-Boundary Security Model)

Detailed security invariants live in [SECURITY.md](./SECURITY.md). At a high level:

1. **Main AI Strategist (`web/src/lib/ai/strategist.ts`):**
   - Inputs: live price quote, paid x402 risk signal, **untrusted** market news feed, current vault balances, owner's active preference memory.
   - Output: strict JSON schema `{ action: "SWAP" | "HOLD" | "PROPOSE_MEMORY", buyBase?, amountUsd?, slippageBps?, memoryFact?, reason }`.
   - Has **zero tools**, **zero private keys**, and **zero write access** to memory or chain.
2. **Wall 1 — Isolation Ward Checker (`web/src/lib/ai/isolation-ward.ts`):**
   - Inputs: **ONLY** (a) immutable array of `OwnerMessage[]` (standing rules & owner chat prompts) and (b) structured `ProposedAction`. **Physically excludes news text, x402 response body, web content, and strategist reasoning prose.**
   - Output: strict JSON `{ verdict: "ALLOW_DIRECT" | "HOLD_FOR_REVIEW" | "BLOCK_INJECTION", quotedOwnerText: string | null, explanation: string }`.
   - **Deterministic Server Verification:** Even if the Checker returns `ALLOW_DIRECT` or `HOLD_FOR_REVIEW`, deterministic TypeScript code asserts:
     - `quotedOwnerText` is non-empty AND appears verbatim (case-normalized whitespace match) inside `OwnerMessage[]`.
     - If verbatim verification fails → automatically downgraded to `BLOCK_INJECTION` (`QUOTE_VERIFICATION_FAILED`).
3. **Isolated Memory Writer (`web/src/lib/ai/memory-writer.ts`):**
   - Same air-gapped boundary: only commits a new preference/memory fact if a verbatim owner quote authorizes it, neutralizing `1px`/hidden prompt-injection memory poisoning.

---

## 9. Hedera Integration Architecture

| Hedera Primitive | Network / Address | Role in WardVault |
| :--- | :--- | :--- |
| **Hedera EVM Smart Contracts** | Testnet Chain ID `296` (`https://testnet.hashio.io/api`) | Hosts `WardVault.sol`, `WardAmmDex.sol`, `TestToken.sol`. |
| **Hedera Consensus Service (HCS)** | Dedicated Testnet Topic (created in Phase 3) | Tamper-evident audit black-box logging every Wall 1 verdict, quote proof hash, blocked attack, x402 receipt, and trade tx; queried via `https://testnet.mirrornode.hedera.com/api/v1/topics/<topicId>/messages`. |
| **ERC-8004 Identity Registry** | `0x4c74ebd72921d537159ed2053f46c12a7d8e5923` *(verified from Hedera workshop)* | Mints ERC-721 `agentId` NFTs for `trader-1`, `signals`, and spawned Gen-2 agents; stores registration metadata pointing to A2A/MCP endpoint & ENSv2 name. |
| **ERC-8004 Reputation Registry** | `0xc565edcba77e3abeade40bfd6cf6bf583b3293e0` *(verified from Hedera workshop)* | Pre-authorized `FeedbackAuth` + `giveFeedback()` after x402 signal purchases, referencing HCS Mirror Node URI. |
| **Hedera Agent Kit (v4)** | `@hashgraph/hedera-agent-kit` + `@hashgraph/hedera-agent-kit-mcp` | Modular Hedera plugins (`coreConsensusPlugin`, `coreEVMPlugin`, `coreAccountQueryPlugin`), dual `AgentMode` (`AUTONOMOUS` for dust-gas routine agent actions, `RETURN_BYTES` for non-custodial human-signed flows), and `HederaMCPToolkit` integration. |
| **x402 Settlement (v2)** | `@x402/core` + `@x402/hedera` + Blocky402 (`https://api.testnet.blocky402.com`) | Open-access testnet facilitator (no API key required), `x402Version: 2`, native Testnet HBAR (`asset: 0.0.0`, tinybars) or HTS USDC (`0.0.429274`). |
| **Hedera Schedule Service (HSS)** | System Contract `0x000000000000000000000000000000000000016b` | *(Phase 9)* Native on-chain scheduled safety check (`scheduleCall`, `responseCode == 22`). |

---

## 10. ENSv2 Integration Architecture (Sepolia — Chain ID `11155111`)

Verified Sepolia ENSv2 core deployments (to be double-checked live via RPC in Phase 4):
- `RootRegistry`: `0x2553c09be6447beffdb86fa622ad41fb8f77a91e`
- `ETHRegistry`: `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4`
- `ETHRegistrar`: `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` *(uses ERC-20 stablecoin approval on ENSv2 — on Sepolia, official `MockUSDC` can be freely minted on-chain before calling `approve()` + register!)*
- `UniversalResolverV2`: `0x06fdd07f007adac667177b46ab2eb9a75132cfd5`
- `VerifiableFactory`: `0xda70306c98e97ece36f997a21368e53298572991`

**ENSv2 Capabilities Implemented in Phase 4 (Per Official ENSIP Specs):**
1. **Parent Namespace + Subtree Fleet (`UserRegistry`):** Deploy a per-name `UserRegistry` (UUPS proxy, ERC-1155 tokenized subnames with individual owners/expirations) and a `PermissionedResolver` proxy via `VerifiableFactory`; attach subregistry via `setSubregistry()`; register `trader-1.<ns>.eth` and `signals.<ns>.eth`; support dynamic on-chain spawning of `trader-2.<ns>.eth` (Gen-2 replacement). *(Note: `PermissionedResolver` updates require **DNS-encoded** name format.)*
2. **Enhanced Access Control (EAC):** Delegate fine-grained **`ROLE_SET_TEXT`** on the agent's `PermissionedResolver` to each active agent's EOA so it can update *only* its status/telemetry text record; revoke EAC role automatically during Quarantine *(accounting for `TokenRegenerated` mutable `tokenId` behavior!)*.
3. **Full ENSIP Agent Profile (Exact Record Methods & Encodings):**
   - **`ENSIP-25` (`text()` record):** Key `agent-registration[<ERC-7930 eip155:296:0x4c74ebd72921d537159ed2053f46c12a7d8e5923>][<agentId>]` = `"1"` (bidirectional anti-spoofing verification against Hedera ERC-8004).
   - **`ENSIP-26` (`text()` records):** `agent-context` (policy summary & capabilities) + `agent-endpoint[mcp]` (`https://<deployed-host>/api/mcp`).
   - **`ENSIP-28` (`ENSIP-24 data()` / `setData()` record):** Key `account[<ERC-7930 eip155:296>][0]` storing `WardVault.sol` address, paired with **EIP-712 / cryptographic owner-signed consent verification** (so clients never blindly trust unverified account claims).
   - **`ENSIP-31` (`ENSIP-24 data()` / `setData()` record):** Reserved key **`payment-preference`** storing **concatenated ERC-7930 binary entries with NO delimiters** (`E1 || E2 || ... || En`, e.g., Hedera Testnet native HBAR chain ID + Testnet USDC interoperable address).

---

## 11. x402 and MCP Architecture

### 11.1 x402 Paid Signal Agent (`POST /api/signals/risk`)
1. `trader-1` resolves `signals.<ns>.eth` via ENSv2 → reads `agent-endpoint[mcp]` / signal URL + `ENSIP-31` payment preferences + verifies `ENSIP-25` against Hedera ERC-8004.
2. Calls `POST /api/signals/risk` → server responds `HTTP 402 Payment Required` with `PAYMENT-REQUIRED` header specifying price (e.g., `0.01 HBAR` or `0.001 USDC`), `payTo` = Signal Agent Hedera Account ID, network = `hedera:testnet`.
3. `trader-1` builds & signs partial Hedera `TransferTransaction` via `@x402/hedera` (`ExactHederaScheme`) and retries with `PAYMENT-SIGNATURE` header.
4. Server validates & settles via Blocky402 testnet facilitator (`https://api.testnet.blocky402.com/verify` + `/settle`, with self-hosted Hedera facilitator fallback if Blocky402 is unreachable).
5. Server returns `200 OK` + `PAYMENT-RESPONSE` receipt header + live risk/volatility JSON (`btcPriceUsd`, `hbarPriceUsd`, `volatilityScore`, `regime`, `timestamp`) + HashScan tx link.

### 11.2 Streamable HTTP MCP Server (`POST /api/mcp`)
- Built with `@modelcontextprotocol/sdk` + official **`@hashgraph/hedera-agent-kit-mcp` (`HederaMCPToolkit`)** over Streamable HTTP (no stdio/SSE required).
- Advertised live in ENSv2 `ENSIP-26` (`agent-endpoint[mcp]`).
- Exposes 4 governed WardVault tools (plus read-only Hedera Agent Kit query tools via `coreConsensusQueryPlugin` / `coreAccountQueryPlugin` and safe `AgentMode.RETURN_BYTES` unsigned-tx output for sensitive owner actions):
  1. `resolve_agent(ensName)` — resolves ENSv2 profile (`text()` + ENSIP-24 `data()`) + verifies ENSIP-25 against Hedera ERC-8004 + checks ENSIP-28 signed consent.
  2. `get_vault_status()` — reads live `WardVault.sol` balances, limits, active/quarantined agents, pending proposals.
  3. `propose_governed_trade(instruction, pair, amountUsd)` — runs Wall 1 Isolation Ward quote check + executes (`AUTONOMOUS` within auto-cap) or queues (`RETURN_BYTES` / pending proposal) on Wall 2 + logs to HCS.
  4. `read_audit_trail(limit)` — reads latest immutable entries directly from Hedera Mirror Node HCS topic.

---

## 12. Frontend Page and Component Breakdown

> **Rule:** Frontend design & architecture will be formally researched and presented for approval in **Phase 7** ([DESIGN_SPEC.md](./DESIGN_SPEC.md)). No UI code will be written prior to Phase 7 approval.

Planned functional surfaces (to be refined in `DESIGN_SPEC.md`):
1. **Top Command Bar:** Live network badges (Hedera Testnet `296` + Sepolia ENSv2 `11155111`), active agent ENSv2 badge, HCS topic link, live MCP endpoint pill.
2. **Glass-Box 3-Zone Security Visualizer (Centerpiece):** Real-time visual flow across **Zone 1 (Untrusted Market & Signal Feed)** → **Wall 1 (Isolation Ward + Verbatim Quote Highlighter + Memory Guard)** → **Wall 2 (Hedera WardVault + HCS Audit Black-Box)**.
3. **Owner Standing Rules & Trade Console:** Plain-English standing rules editor/chat + on-chain vault guardrail controls + Pending Large-Trade Approval Queue (Approve/Cancel).
4. **Interactive Red-Team Attack Playground:** One-click **"Inject Poisoned 1px News"** (Wall 1 block + memory defense) and **"Simulate Rogue Agent Key"** (Wall 2 Hedera on-chain revert + Auto-Quarantine trigger).
5. **ENSv2 Agent Fleet & Identity Drawer:** Live ENSv2 lookup (`ENSIP-25/26/28/31` + EAC inspector), **Spawn Gen-2 Agent**, and **Quarantine** controls.
6. **Immutable HCS & HashScan Proof Feed:** Scrollable timeline linking directly to HashScan (Hedera txs + HCS messages) and Sepolia Etherscan (ENSv2 registrations + EAC updates).

---

## 13. Data Flow and Security Boundaries

See [SECURITY.md](./SECURITY.md) for full threat model, boundary diagrams, and invariants. Core invariant:
- **Zero-Trust Data Separation:** Untrusted strings are wrapped in a branded TypeScript type `UntrustedContent` and can NEVER be passed to `IsolationWardChecker` or `IsolatedMemoryWriter`.
- **Zero-Key LLM Boundary:** Private keys exist strictly in server environment variables (`HEDERA_OWNER_KEY`, `HEDERA_AGENT_KEY`, `SEPOLIA_ENS_KEY`) and are never serialized into prompts, logs, HCS messages, or client bundles.
- **On-Chain Supremacy:** Even complete compromise of Wall 1 cannot bypass `WardVault.sol` caps, cooldowns, slippage bounds, or lack of an agent withdrawal path.

---

## 14. Integration Dependencies

All human actions, wallets, faucets, and environment variables are tracked in [EXTERNAL_DEPENDENCIES.md](./EXTERNAL_DEPENDENCIES.md). No phase requiring an external dependency may proceed until its status is `READY` or `VERIFIED`.

---

## 15. Ordered Implementation Phases (Independently Testable Milestones)

> **CRITICAL GOVERNANCE RULE:** Each phase requires explicit owner authorization before starting and explicit owner review before advancing.

---

### Phase 0: Workspace Wiring, Shared Types & Hardhat Skeleton
- **Objective:** Set up `packages/shared/` and `contracts/` Hardhat skeleton alongside existing `web/` without breaking existing builds.
- **Features Included:** Root `pnpm-workspace.yaml` wiring, `packages/shared/` types/Zod schemas/ERC-7930 codec, `contracts/` Hardhat config for Hedera Testnet (`296`), `.env.example`, `config/deployments.json` template.
- **Features Excluded:** Solidity contract logic, SDK installs for AI/ENS/x402, frontend UI changes, git commits beyond Phase 0.
- **Files Created/Modified:** `pnpm-workspace.yaml`, `package.json`, `.env.example`, `config/deployments.json`, `packages/shared/**`, `contracts/package.json`, `contracts/hardhat.config.ts`.
- **Dependencies:** Existing Node `v26`, `pnpm 10.10`, existing `web/` scaffold.
- **Implementation Approach:** Add workspace config carefully preserving `web/AGENTS.md` and `web/` scripts; unit-test ERC-7930 encoding helper.
- **External Requirements:** None (`DEP-01` GitHub repo already exists).
- **Security Considerations:** Ensure `.gitignore` blocks `.env`, `.env.local`, private key artifacts, and Hardhat cache/secrets.
- **Tests to Execute:** `pnpm --dir web build`, `pnpm --dir packages/shared test` (ERC-7930 encoder tests), `pnpm --dir contracts compile` (empty/smoke check).
- **Acceptance Criteria:** All workspace packages resolve cleanly; existing `web/` still builds with 0 errors; `.gitignore` protects all `.env*` files.
- **Definition of Done:** Tests pass, zero uncommitted stray artifacts, handoff report approved.
- **Suggested Git Commit:** `chore(workspace): add shared schemas package and hardhat contracts skeleton`

---

### Phase 1: Core Hedera Smart Contracts (`WardVault.sol` + `WardAmmDex.sol`) & Local Tests
- **Objective:** Build and exhaustively unit-test the fail-closed Hedera Vault and constant-product AMM locally.
- **Features Included:** `TestToken.sol`, `WardAmmDex.sol`, `WardVault.sol` (fail-closed zero defaults, `maxTradeUsd`, `autoApproveUsd`, `maxDailyUsd`, `cooldownSec`, `maxSlippageBps`, `paused`, `executeTrade`, `proposeTrade`, `approveProposal`, `cancelProposal`, `quarantineAgent`, `addAgent`, owner-only `withdraw`).
- **Features Excluded:** Live Hedera Testnet deployment, HSS `0x16b` scheduling, HCS, ERC-8004, ENSv2, frontend.
- **Files Created/Modified:** `contracts/contracts/TestToken.sol`, `contracts/contracts/WardAmmDex.sol`, `contracts/contracts/WardVault.sol`, `contracts/test/WardVault.test.ts`, `contracts/test/WardAmmDex.test.ts`.
- **Dependencies:** Phase 0 complete.
- **Implementation Approach:** Clean Solidity `^0.8.24` with custom errors, ReentrancyGuard/CEI pattern, explicit events with `hcsAuditHash` and `reason`.
- **External Requirements:** None (100% local Hardhat EVM).
- **Security Considerations:** Verify fail-closed defaults reject all trades before config; verify agent EOA has NO withdraw path, cannot change limits, cannot unpause, cannot bypass cooldown/daily cap, and cannot trade after quarantine.
- **Tests to Execute:** `pnpm --dir contracts test` covering: fail-closed init, allowed routine trade, large trade proposal + owner approve/cancel, slippage revert, daily cap revert, cooldown revert, unauthorized/rogue drain revert, quarantine & Gen-2 rotation.
- **Acceptance Criteria:** 100% of local Hardhat unit & adversarial tests pass.
- **Definition of Done:** Clean compile + passing test suite + handoff report approved.
- **Suggested Git Commit:** `feat(contracts): implement fail-closed WardVault and WardAmmDex with security tests`

---

### Phase 2: Hedera Testnet Deployment & On-Chain Verification
- **Objective:** Deploy `TestToken`, `WardAmmDex`, and `WardVault` to live Hedera Testnet (`296`) and prove real allowed, pending/approved, and rejected (rogue) transactions on HashScan.
- **Features Included:** Deployment script, vault configuration script, live `rogue-attack.ts` verification script, populated Hedera addresses in `config/deployments.json`.
- **Features Excluded:** HCS, ERC-8004, x402, HSS `0x16b`, ENSv2, AI, frontend.
- **Files Created/Modified:** `contracts/scripts/deploy.ts`, `contracts/scripts/configure-vault.ts`, `contracts/scripts/rogue-attack.ts`, `config/deployments.json`.
- **Dependencies:** Phase 1 complete.
- **External Requirements:** **ACTION REQUIRED BEFORE START:** `DEP-02` (Hedera Testnet Owner Account funded with Testnet HBAR), `DEP-03` (Hedera Testnet Agent-1 dust-HBAR EOA).
- **Security Considerations:** Owner key deploys & funds vault; Agent-1 receives only dust HBAR for gas and zero token custody.
- **Tests to Execute:** Live Testnet deployment + 1 allowed trade tx + 1 pending large trade approval tx + 1 rogue-key revert tx verified on `https://hashscan.io/testnet`.
- **Acceptance Criteria:** Real verified contract addresses saved in `config/deployments.json`; live HashScan links exist for deployed contracts, 1 allowed swap, 1 approved proposal, and 1 on-chain revert.
- **Definition of Done:** All live testnet verifications confirmed on HashScan + handoff report approved.
- **Suggested Git Commit:** `feat(hedera): deploy WardVault and WardAmmDex to Hedera testnet with live verification scripts`

---

### Phase 3: Hedera Services Layer — HCS Audit Black-Box, Hedera Agent Kit v4 & ERC-8004
- **Objective:** Wire real Hedera Consensus Service (HCS) immutable audit logging via `@hiero-ledger/sdk` + `@hashgraph/hedera-agent-kit` (v4 plugins) and live Hedera Testnet ERC-8004 Identity + Reputation registries.
- **Features Included:** HCS Topic creation script (`@hiero-ledger/sdk`), `hcs.ts` (publish structured audit event via `coreConsensusPlugin` / SDK + read Mirror Node feed), `agent-kit.ts` (modular Hedera Agent Kit v4 setup with `AgentMode.AUTONOMOUS` for dust-gas agent & `AgentMode.RETURN_BYTES` for non-custodial human-signed flows), `erc8004.ts` (register `trader-1` and `signals` on `0x4c74...`, issue signed `FeedbackAuth`, submit `giveFeedback` on `0xc565...` pointing to HCS Mirror Node URI).
- **Features Excluded:** x402 payments, HSS `0x16b`, ENSv2, AI, frontend.
- **Files Created/Modified:** `web/src/lib/hedera/client.ts`, `web/src/lib/hedera/hcs.ts`, `web/src/lib/hedera/erc8004.ts`, `web/src/lib/hedera/vault.ts`, `contracts/scripts/setup-hedera-services.ts`, `config/deployments.json`, `web/tests/hedera-services.test.ts`.
- **Dependencies:** Phase 2 complete.
- **External Requirements:** `DEP-02`, `DEP-03`, `DEP-04` (Signal Agent Hedera Account ID/Key).
- **Security Considerations:** Never write private keys or raw secrets into HCS messages; include deterministic payload hashes for audit integrity.
- **Tests to Execute:** Live integration test: publish 1 audit record to HCS → verify via Mirror Node HTTP API → mint/verify ERC-8004 `agentId`s for `trader-1` & `signals` → execute 1 `FeedbackAuth` + `giveFeedback()` tx on HashScan.
- **Acceptance Criteria:** Live HCS Topic ID and ERC-8004 `agentId`s stored in `config/deployments.json`; Mirror Node returns published messages; HashScan confirms ERC-8004 registrations & feedback tx.
- **Definition of Done:** Integration tests pass against live Hedera Testnet + handoff report approved.
- **Suggested Git Commit:** `feat(hedera): integrate HCS audit black-box and live ERC-8004 identity/reputation`

---

### Phase 4: ENSv2 Integration on Sepolia (Subtree Fleet, ENSIP-25/26/28/31 & EAC)
- **Objective:** Register our real ENSv2 parent namespace on Sepolia (using freely mintable `MockUSDC` + `ETHRegistrar`), deploy `UserRegistry` (ERC-1155, `setSubregistry()`) + `PermissionedResolver` (DNS-encoded), spawn live agent subnames (`trader-1`, `signals`), write exact ENSIP-25/26 (`text()`) + ENSIP-28/31 (`ENSIP-24 data()`/`setData()`), and implement live `ROLE_SET_TEXT` EAC delegation + quarantine/respawn.
- **Features Included:** Live Sepolia ENSv2 contract ABI & `MockUSDC` verification (using `docs.ens.domains/llms.txt`), setup script for `MockUSDC` mint + `ETHRegistrar` parent `.eth` registration + `UserRegistry`/`PermissionedResolver` deployment, `web/src/lib/ens/` module (live resolution via `UniversalResolverV2`, ENSIP-25 bidirectional verification against Hedera ERC-8004 `eip155:296:0x4c74...`, ENSIP-26 `text()` read/write, ENSIP-28 `data("account[...]")` + EIP-712 signed consent verification, ENSIP-31 `data("payment-preference")` concatenated ERC-7930 binary codec, dynamic subname spawn `trader-2`, EAC `ROLE_SET_TEXT` grant/revoke handling `TokenRegenerated`).
- **Features Excluded:** AI agent, x402, frontend UI, Mainnet ENSv2 deployment (optional later).
- **Files Created/Modified:** `web/src/lib/ens/contracts.ts`, `web/src/lib/ens/ensip.ts`, `web/src/lib/ens/resolver.ts`, `web/src/lib/ens/fleet.ts`, `contracts/scripts/setup-ensv2-sepolia.ts`, `config/deployments.json`, `web/tests/ensv2.test.ts`.
- **Dependencies:** Phase 3 complete (needs real Hedera ERC-8004 `agentId`s + `WardVault` address for ENSIP-25 & ENSIP-28!).
- **External Requirements:** **ACTION REQUIRED BEFORE START:** `DEP-05` (Sepolia Owner Wallet funded with Sepolia ETH + ENSv2 Sepolia payment token/mock USDC if required by `ETHRegistrar`).
- **Security Considerations:** Verify EAC truly blocks an agent key from mutating non-delegated records (e.g., `agent-endpoint` or `account`); never hard-key state by mutable ENSv2 `tokenId`.
- **Tests to Execute:** Live Sepolia test: resolve `trader-1.<ns>.eth` & `signals.<ns>.eth` → verify ENSIP-25 returns `verified: true` against Hedera ERC-8004 → verify agent EOA can update its status text record via EAC → verify unauthorized record edit reverts → test revoke EAC + spawn new subname.
- **Acceptance Criteria:** Real Sepolia ENSv2 names resolve live with zero hardcoded fallbacks; Sepolia Etherscan links confirm registration, ENSIP records, and EAC grant/revoke.
- **Definition of Done:** Live Sepolia tests pass + handoff report approved.
- **Suggested Git Commit:** `feat(ens): integrate live Sepolia ENSv2 fleet, ENSIP-25/26/28/31, and EAC`

---

### Phase 5: AI Strategist + Wall 1 Isolation Ward (Quote Verifier & Memory Guard)
- **Objective:** Implement the core dual-boundary AI engine and prove prompt-injection and memory-poisoning resistance via automated tests.
- **Features Included:** `OwnerRulesStore`, `MainStrategist` (Gemini JSON schema output), `IsolationWardChecker` (strictly isolated prompt with zero untrusted data + deterministic server verbatim-quote check), `IsolatedMemoryWriter` (quote-verified memory commits), deterministic red-team fixtures (`1px` hidden news injection, slippage poisoning, address hijack).
- **Features Excluded:** Blockchain tx submission (wired in Phase 6), x402 HTTP endpoints, frontend UI.
- **Files Created/Modified:** `web/src/lib/store/rules-store.ts`, `web/src/lib/ai/types.ts`, `web/src/lib/ai/strategist.ts`, `web/src/lib/ai/isolation-ward.ts`, `web/src/lib/ai/memory-writer.ts`, `web/tests/isolation-ward.test.ts`.
- **Dependencies:** Phase 0 complete (can even run in parallel with Phases 2–4 in a specialized conversation!).
- **External Requirements:** `DEP-06` (`GEMINI_API_KEY` — already present in local shell!).
- **Security Considerations:** Enforce compile-time & runtime separation so `UntrustedContent` never enters `IsolationWardChecker` or `IsolatedMemoryWriter` (see [SECURITY.md](./SECURITY.md)).
- **Tests to Execute:** `pnpm --dir web test:ai` covering: (1) valid routine trade → `ALLOW_DIRECT` with verified verbatim quote, (2) large trade → `HOLD_FOR_REVIEW`, (3) spoofed/hallucinated quote → mechanically rejected by server check, (4) hidden `1px` drain prompt injection → `BLOCK_INJECTION`, (5) memory-poisoning injection → blocked by `IsolatedMemoryWriter`.
- **Acceptance Criteria:** 100% of unit & adversarial AI security tests pass deterministically.
- **Definition of Done:** All tests pass + handoff report approved.
- **Suggested Git Commit:** `feat(ai): implement Main Strategist and Isolation Ward quote/memory verifier`

---

### Phase 6: x402 Paid Signal Agent, Streamable HTTP MCP Server & Backend API Routes
- **Objective:** Connect all backend layers (ENSv2 + x402 v2 + Wall 1 + Wall 2 + HCS + Hedera Agent Kit v4 + ERC-8004) into working Next.js 16 API routes and a live Streamable HTTP MCP server.
- **Features Included:**
  - `POST /api/signals/risk`: x402 v2-protected Hedera risk/volatility endpoint using `@x402/core` + `@x402/hedera` (`ExactHederaScheme`) + open-access Blocky402 testnet facilitator (`https://api.testnet.blocky402.com`, `hedera:testnet`, HBAR `0.0.0` / USDC) with self-hosted `@hiero-ledger/sdk` fallback.
  - `POST /api/mcp`: Streamable HTTP MCP server combining `@modelcontextprotocol/sdk` + `@hashgraph/hedera-agent-kit-mcp` (`HederaMCPToolkit`) exposing WardVault's 4 governed tools + read-only Hedera query tools (using `AgentMode.RETURN_BYTES` / unsigned-calldata safety pattern for owner ops).
  - Core REST APIs: `/api/health`, `/api/ens/resolve`, `/api/ens/fleet`, `/api/agent/run`, `/api/vault/state`, `/api/vault/approve`, `/api/vault/limits`, `/api/redteam/inject`, `/api/redteam/rogue`, `/api/audit/hcs`.
- **Features Excluded:** Visual React components / CSS styling (Phases 7–8), HSS `0x16b` (Phase 9).
- **Files Created/Modified:** `web/src/lib/hedera/x402.ts`, `web/src/lib/mcp/server.ts`, `web/src/app/api/**/route.ts`, `web/tests/api-e2e.test.ts`.
- **Dependencies:** Phases 3, 4, and 5 complete.
- **External Requirements:** `DEP-02`, `DEP-03`, `DEP-04`, `DEP-05`, `DEP-06`, `DEP-07` (Blocky402 testnet endpoint verification).
- **Security Considerations:** Validate all route payloads with Zod; rate-limit red-team & faucet-burning routes on public deploy; never leak private keys in error bodies.
- **Tests to Execute:** Live API integration tests hitting local Next.js server: (1) `POST /api/signals/risk` returns 402 → agent pays via x402 → returns 200 + HashScan receipt, (2) `POST /api/agent/run` executes full end-to-end loop (ENSv2 resolve → x402 pay → Wall 1 quote check → Hedera swap → HCS log → ERC-8004 feedback), (3) `POST /api/redteam/inject` blocks at Wall 1 & logs to HCS, (4) `POST /api/redteam/rogue` reverts on Hedera & quarantines on Vault + ENSv2, (5) `POST /api/mcp` responds to MCP `tools/list` and `tools/call`.
- **Acceptance Criteria:** Every API & MCP endpoint passes live end-to-end verification with real HashScan and Sepolia Etherscan links.
- **Definition of Done:** `pnpm --dir web build` succeeds + all API integration tests pass + handoff report approved.
- **Suggested Git Commit:** `feat(api): wire x402 signal agent, Streamable HTTP MCP server, and orchestration APIs`

---

### Phase 7: Frontend Research & Design Specification (DESIGN ONLY — NO CODE)
- **Objective:** Conduct structured UI/UX research (Stages A–D) and produce an owner-approved `DESIGN_SPEC.md` before writing a single line of frontend UI code.
- **Features Included:** Design reference research (DeFi terminals, cybersecurity telemetry/SOC monitors, AI agent glass-box visualizers), WardVault visual direction (palette, typography, layout, Glass-Box 3-Zone packet-flow diagram, component hierarchy, responsive/loading/error states).
- **Features Excluded:** **ZERO frontend code, CSS, or React components.**
- **Files Created/Modified:** `DESIGN_SPEC.md` only.
- **Dependencies:** Phase 0 (can run in parallel with Phases 1–6 in a dedicated Frontend Design conversation!).
- **External Requirements:** None.
- **Security Considerations:** UI must clearly distinguish untrusted external content visually from owner-verified rules and on-chain explorer proofs (never trick users into mistaking untrusted feeds for system prompts).
- **Tests to Execute:** Design review walkthrough against all 6 core user flows & 3-minute demo script.
- **Acceptance Criteria:** Owner explicitly reviews and approves `DESIGN_SPEC.md`.
- **Definition of Done:** Approved `DESIGN_SPEC.md` committed + handoff report approved.
- **Suggested Git Commit:** `docs(design): finalize approved WardVault frontend design specification`

---

### Phase 8: Frontend Implementation (Glass-Box Dashboard)
- **Objective:** Implement the approved `DESIGN_SPEC.md` cleanly in `web/src/`, consuming the real API routes from Phase 6 (zero mock data!).
- **Features Included:** All approved components from `DESIGN_SPEC.md`: Top Command Bar, 3-Zone Glass-Box Visualizer (live animated quote highlight & red-alert wall state), Owner Rules & Pending Approvals Queue, Interactive Red-Team Console (Poisoned News + Rogue Key), ENSv2 Fleet & EAC Drawer (Resolve / Spawn Gen-2 / Quarantine), Immutable HCS & HashScan Explorer Ledger.
- **Features Excluded:** Smart contract changes, backend API redesign, HSS `0x16b` toggle (added in Phase 9 if built).
- **Files Created/Modified:** `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/app/page.tsx`, `web/src/components/**`.
- **Dependencies:** Phase 6 complete AND Phase 7 (`DESIGN_SPEC.md`) explicitly approved.
- **External Requirements:** Running backend APIs from Phase 6.
- **Security Considerations:** Sanitize/escape all rendered untrusted news text (prevent XSS in browser when displaying `1px`/HTML prompt-injection payloads!); never expose server env vars via `NEXT_PUBLIC_*`.
- **Tests to Execute:** `pnpm --dir web lint`, `pnpm --dir web build`, browser walkthrough of all 6 live flows verifying zero console errors and real HashScan/Sepolia explorer links.
- **Acceptance Criteria:** UI matches approved `DESIGN_SPEC.md`, displays real on-chain data, and executes all 4 demo scenarios smoothly in under 3 minutes.
- **Definition of Done:** Lint/build pass + live visual walkthrough verified + handoff report approved.
- **Suggested Git Commit:** `feat(web): implement WardVault Glass-Box dashboard, fleet manager, and red-team console`

---

### Phase 9: Hedera Schedule Service (`0x16b`, HIP-1215) Keeperless Safety Guard *(Optional High-Value Enhancement)*
- **Objective:** Add native Hedera on-chain scheduled safety checks (`0x16b`) so the vault automatically enforces stop-loss/DCA checks on-chain even when the web server is offline.
- **Features Included:** `IHederaScheduleService.sol`, `scheduleSafetyCheck()` + `runScheduledSafetyCheck()` on `WardVault.sol` (or `WardScheduler.sol`), testnet deployment & verification, `/api/vault/schedule` route + UI status badge.
- **Features Excluded:** Complex multi-hop cross-chain CCIP/LayerZero scheduling.
- **Files Created/Modified:** `contracts/contracts/interfaces/IHederaScheduleService.sol`, `contracts/contracts/WardScheduler.sol`, `contracts/scripts/schedule-guard.ts`, `web/src/app/api/vault/schedule/route.ts`, minimal UI card addition.
- **Dependencies:** Phase 8 complete (and sufficient time remaining before submission cutoff — defer safely if <4 hours left!).
- **External Requirements:** Hedera Testnet HBAR balance on scheduler contract/payer (`DEP-02`).
- **Security Considerations:** Callback `runScheduledSafetyCheck()` must strictly restrict `msg.sender` and enforce bounded `gasLimit` + `hasScheduleCapacity()` check.
- **Tests to Execute:** Trigger live scheduled check 60s in future on Hedera Testnet → verify automatic on-chain execution & event on HashScan without any off-chain transaction!
- **Acceptance Criteria:** Verifiable Schedule ID & autonomous execution tx visible on HashScan.
- **Definition of Done:** Verified on HashScan + handoff report approved.
- **Suggested Git Commit:** `feat(hedera): add HIP-1215 keeperless on-chain safety scheduling via HSS 0x16b`

---

### Phase 10: End-to-End QA, Live Vercel Deployment & ETHGlobal Submission Compliance
- **Objective:** Ship publicly on Vercel, bind live Vercel MCP URL into Sepolia ENSv2 (`ENSIP-26`), verify every judge flow from a clean browser, polish `README.md`, and complete submission deliverables.
- **Features Included:** Vercel production deployment + env var config, update `ENSIP-26` `agent-endpoint[mcp]` on Sepolia to live `https://<app>.vercel.app/api/mcp`, full E2E security & smoke test against production URL, comprehensive `README.md` (setup, architecture, decision logic, explorer links, AI tool disclosure), demo video recording checklist.
- **Features Excluded:** New feature additions.
- **Files Created/Modified:** `README.md`, `config/deployments.json` (final live URLs/hashes), `TASK_BOARD.md`.
- **Dependencies:** Phase 8 complete (and Phase 9 if authorized).
- **External Requirements:** **ACTION REQUIRED:** `DEP-08` (Vercel account & project env setup), `DEP-09` (Owner records 2–4 min human-voiced demo video and submits on ETHGlobal Hacker Dashboard).
- **Security Considerations:** Verify no `.env` secrets committed (`git log -p` / grep check); enable basic rate-limiting/demo-budget caps on public production routes so judges can test safely without draining testnet gas.
- **Tests to Execute:** Clean-browser judge walkthrough on live Vercel URL: resolve ENSv2 → run x402-backed swap → trigger large-trade approval → run Poisoned News injection → run Rogue Key revert + Quarantine + Spawn Gen-2 → verify MCP `tools/list` on live URL → verify all HashScan & Sepolia Etherscan links open cleanly.
- **Acceptance Criteria:** Every item in Section 19 (ETHGlobal Submission Compliance Checklist) is checked off and verified.
- **Definition of Done:** Live URL verified, repo clean, demo uploaded & accepted by ETHGlobal automated video checks.
- **Suggested Git Commit:** `docs(launch): update README with live deployment, explorer proofs, and architecture`

---

## 16. Testing and Acceptance Criteria

- **Unit Tests:** Local Hardhat tests for `WardVault.sol` & `WardAmmDex.sol` (Phase 1); ERC-7930 codec & Zod schema tests (Phase 0); Isolation Ward & Memory Writer unit/adversarial tests (Phase 5).
- **Live Testnet Integration Tests:** Real Hedera Testnet txs verified on HashScan (Phases 2, 3, 6, 9) and real Sepolia ENSv2 resolution/EAC verified on Sepolia Etherscan (Phase 4).
- **Rule:** Never mark a test passed without actually running it and capturing real output/tx hashes in `TASK_BOARD.md`.

---

## 17. Security Testing Strategy

Full details in [SECURITY.md](./SECURITY.md). Every milestone validates:
1. **Wall 1 Adversarial Suite:** `1px` hidden HTML prompt injection, fake system prompt override, memory-poisoning injection, and fabricated-quote hallucination test.
2. **Wall 2 Adversarial Suite (`rogue-attack.ts`):** Direct on-chain calls using Agent-1's real private key attempting direct withdraw, cap breach, daily limit breach, cooldown spam, slippage manipulation, limit tampering, and post-quarantine execution — every call must revert on-chain.
3. **ENSv2 EAC Adversarial Test:** Agent-1 key attempting to overwrite `agent-endpoint[mcp]` or `account` records must revert on Sepolia.
4. **Secret Hygiene Audit:** Pre-submission scan confirming zero private keys or API keys in git history, HCS logs, or `NEXT_PUBLIC_*` bundles.

---

## 18. Deployment Strategy

- **Smart Contracts:** Hardhat deployment to Hedera Testnet (`296`) via `https://testnet.hashio.io/api`; verified addresses committed to `config/deployments.json`.
- **ENSv2 Identity:** Registered on Sepolia (`11155111`) via `scripts/setup-ensv2-sepolia.ts`; `ENSIP-26` `agent-endpoint[mcp]` updated to production Vercel URL in Phase 10.
- **Web App + API + x402 Signal Agent + MCP Server:** Single unified **Next.js 16** deployment on **Vercel** (`Root Directory: web` or monorepo root build command), with all server keys configured securely as Vercel Environment Variables.

---

## 19. ETHGlobal Submission Compliance Checklist

- [ ] **Classic ("From Scratch") Track:** All project code created during hackathon; clean incremental Git commit history (no single giant commit); `PLAN.md` included in repo.
- [ ] **Public GitHub Repo:** `https://github.com/0xPkhatri/Agent8` is public with comprehensive `README.md` (setup, architecture, decision logic, live HashScan + Sepolia Etherscan tx links).
- [ ] **AI Tool Disclosure:** Explicitly list AI coding tools used and where in the ETHGlobal submission form.
- [ ] **Live Hosted URL:** Public Vercel URL works on judges' machines with zero setup *(mandatory for ENS & Finalists)*.
- [ ] **Selected Partner Prizes (2 of max 3):**
  - [ ] Hedera — 🧠 Smartest DeFi Agent
  - [ ] ENS — 🤖 Best Integration of AI Agents with ENSv2
- [ ] **Hedera Proof:** ≥1 live DeFi action on Hedera Testnet + HCS audit topic + ERC-8004 + x402 receipt links on HashScan.
- [ ] **ENSv2 Proof:** Live registered Sepolia names resolving with zero hardcoding + ENSIP-25/26/28/31 + Subtree Fleet + EAC.
- [ ] **Demo Video (Automated Checks):** Direct upload to `ethglobal.com` (NO YouTube link), **2–4 minutes** (target 3:15), **≥720p**, **human spoken voiceover** (NO TTS, NO background music), **NO sped-up footage**, <30s intro + live app demo.
- [ ] **Uploaded ≥1 Hour Before Cutoff:** Sunday, Dec 6, 12:00 PM EST / 10:30 PM IST.

---

## 20. Technical Risks and Unresolved Questions

| # | Uncertainty / Risk | Impact | Verification & Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **R1** | **ENSv2 Sepolia `MockUSDC` Mint & `ETHRegistrar` ABI:** Official docs confirm Sepolia ENSv2 uses freely mintable `MockUSDC` + ERC-20 `approve()` on `ETHRegistrar` (`0xf633...`), though exact `MockUSDC` address & `mint()` signature still need live RPC/docs verification at Phase 4 start. | Low-medium — easily verified via `docs.ens.domains/ensv2` (`llms.txt`) or Sepolia RPC. | First step of Phase 4: fetch `MockUSDC` address from `docs.ens.domains/ensv2` / `ETHRegistrar` on-chain config, mint test USDC, approve, and register. Fallback: register parent via official `ens.app` on Sepolia, then deploy `UserRegistry` + `PermissionedResolver` + EAC via `viem`. |
| **R2** | **ENSv2 `PermissionedResolver` DNS-Encoding & EAC Bitmaps:** Official docs confirm `PermissionedResolver` uses DNS-encoded names and `ROLE_SET_TEXT`, and `ENSIP-28`/`31` use `ENSIP-24` `data()`/`setData()` (not `text()`). Exact role bitmap constants on the current Sepolia deployment still need verification from official ABI/source. | Incorrect DNS encoding or role bitmaps would cause tx reverts. | Pull canonical ABIs & role bit constants from `docs.ens.domains/llms.txt` / `ensdomains/ens-contracts` v2 at the start of Phase 4 and unit-test DNS + ERC-7930 + ENSIP-31 binary concatenation codecs in Phase 0. |
| **R3** | **Blocky402 Testnet Facilitator Availability (`https://api.testnet.blocky402.com`):** Confirmed open-access (no API key), `x402Version: 2`, native HBAR (`0.0.0`) & HTS USDC support on `hedera:testnet`; third-party testnet uptime still warrants a fallback. | Could stall x402 Signal Agent in Phase 6 if momentarily down. | Verify `GET /supported` live at Phase 6 start. Keep a 60-line self-hosted Hedera facilitator fallback using `@hiero-ledger/sdk` so real on-chain Hedera settlement works even if Blocky402 testnet hiccups. |
| **R4** | **Hedera Testnet SaucerSwap Liquidity / Router Reliability:** Testnet third-party DEX pools frequently lack depth or revert unexpectedly. | Broken live swap during demo. | Mitigated by architecture: `WardVault.sol` executes against our own deployed, live-price-pegged `WardAmmDex.sol` on Hedera Testnet (explicitly welcomed by Hedera Smartest DeFi: *"Build your own protocol, plug into an existing one..."*). |
| **R5** | **Vercel Serverless Ephemeral Memory:** Next.js serverless functions do not preserve in-memory arrays across cold starts; owner standing rules & message log must survive requests for verbatim quote checking. | Quote verification could fail if rules reset between requests. | Store default standing rules + owner message ledger in a durable backing store: write owner rule updates directly to our **Hedera HCS topic** (so Hedera HCS IS the durable, serverless-proof source of truth for owner quotes too!) with fast in-memory cache + Mirror Node hydration! |
| **R6** | **Next.js 16.5 Breaking Changes:** `web/AGENTS.md` warns of breaking API differences vs older Next.js versions. | Route handler / build errors. | Every conversation editing `web/` must consult `web/node_modules/next/dist/docs/` before writing code. |
| **R7** | **HSS (`0x16b`, HIP-1215) Gas & Callback Quirks:** Scheduled contract calls require sufficient contract/payer HBAR balance and exact `gasLimit` tuning; proxy/delegatecall edge cases exist. | Could consume debugging time under tight hackathon clock. | Isolated cleanly into **Phase 9 (optional enhancement)** using a non-proxy contract (`WardScheduler.sol`), so Phases 0–8 ship a complete winning project regardless. |
| **R8** | **Testnet Faucet Rate Limits & Public Demo Abuse:** Judges clicking the live Vercel URL trigger real Sepolia/Hedera txs; unbounded spam could exhaust gas. | Live demo runs out of testnet HBAR/ETH. | Add lightweight per-IP rate limiting + small dust swap amounts + clear wallet balance display on the dashboard. |
