# WardVault — Shared Project Context (`PROJECT_CONTEXT.md`)

> **MANDATORY READING:** Every specialized Antigravity conversation working on WardVault **MUST** read `PROJECT_CONTEXT.md`, `PLAN.md`, `TASK_BOARD.md`, and its authorized phase section before inspecting or modifying code.  
> **GOVERNANCE RULE:** No specialized conversation may independently redesign the architecture, expand scope, modify unrelated modules, or start an unauthorized phase without explicit owner approval.

---

## 1. Product Vision

**WardVault** is a **Glass-Box, Dual-Walled Autonomous DeFi Agent Platform** built for **ETHGlobal Agentic Markets 2026** (Classic / "From Scratch" Track).

- **Core Problem:** Giving an AI DeFi agent an unrestricted wallet key means a single prompt injection, memory poisoning payload, or leaked key can drain user funds.
- **Core Solution:** Combine two independent security walls with verifiable cross-chain agent identity:
  1. **Wall 1 — The Isolation Ward (Off-Chain):** Air-gapped Intent Checker & Memory Writer that never sees untrusted external content and enforces deterministic **verbatim owner-quote verification** (`ownerLog.includes(quotedText)`).
  2. **Wall 2 — The Hedera On-Chain Vault (`WardVault.sol`):** Fail-closed Solidity guardrails (`maxTradeUsd`, `autoApproveUsd`, `maxDailyUsd`, `cooldown`, `maxSlippageBps`, human pending-approval queue, zero agent withdraw path), immutable **HCS** decision audit black-box, **x402** paid risk signals, **ERC-8004** identity/reputation, and optional **HSS (`0x16b`)** keeperless scheduling.
  3. **Identity & Fleet Plane (ENSv2 on Sepolia):** Live ENSv2 subnames (`trader-1.<ns>.eth`, `signals.<ns>.eth`), **ENSIP-25/26/28/31**, **EAC** scoped permissions, and one-click **Auto-Quarantine & Gen-2 Respawn**.

---

## 2. Agreed Architecture (High-Level)

See [PLAN.md §3](./PLAN.md#3-complete-system-architecture) for the full diagram and [SECURITY.md](./SECURITY.md) for strict threat boundaries.

- **Two-Chain Responsibility Split (Do Not Blur):**
  - **Hedera Testnet (`chainId: 296`, `hedera:testnet`):** DeFi Vault (`WardVault.sol`), AMM (`WardAmmDex.sol`), HCS Audit Topic (also durable source of truth for owner standing rules!), ERC-8004 Identity (`0x4c74...`) & Reputation (`0xc565...`), x402 paid Signal Agent settlement, and Phase 9 HSS (`0x16b`).
  - **Ethereum Sepolia (`chainId: 11155111`):** ENSv2 parent namespace, `UserRegistry` subtree fleet, `Resolver`, `ENSIP-25/26/28/31` records, and `EAC` role delegation/revocation.
- **Single Runtime Host:** Everything off-chain (Glass-Box UI, REST APIs, Isolation Ward, x402 Signal Agent, Streamable HTTP MCP Server) runs inside the existing **`web/` Next.js 16.5 App Router** package deployed on **Vercel**. No Docker or external Postgres server is required.

---

## 3. Technology Choices (Locked)

| Layer | Choice | Notes / Rules |
| :--- | :--- | :--- |
| Monorepo | `pnpm@10.10.0` workspaces (`web/`, `contracts/`, `packages/shared/`) | Preserve existing `web/` scaffold & `web/AGENTS.md`. |
| Frontend & API | Next.js `16.5.0`, React `19.3.1`, Tailwind CSS `4.3.3`, TypeScript `^5` | **MUST** read `web/node_modules/next/dist/docs/` before writing Next.js 16 APIs. |
| Smart Contracts | Hardhat + Solidity `^0.8.24` *(aligned with Scaffold HBAR)* | Deployed to Hedera Testnet RPC `https://testnet.hashio.io/api`. |
| Hedera SDKs | `@hiero-ledger/sdk`, `@hashgraph/hedera-agent-kit` (v4), `@hashgraph/hedera-agent-kit-mcp`, `viem`, `@x402/core`, `@x402/hedera` | Use `config/deployments.json` — never hardcode deployed addresses. Prefer `AgentMode.RETURN_BYTES` for human-signed ops & `AUTONOMOUS` only for dust-gas agent ops. |
| ENSv2 SDK | `viem` (Sepolia `11155111`) | Live RPC resolution only — `text()` for ENSIP-25/26, **ENSIP-24 `data()`/`setData()`** for ENSIP-28 (`account[chainId][idx]`) & ENSIP-31 (`payment-preference` concatenated ERC-7930 bytes), DNS-encoded names on `PermissionedResolver`. |
| AI / LLM | `@google/genai` (`GEMINI_API_KEY`) | Structured JSON output; strict isolation between Strategist and Wall 1 Checker. |
| MCP | `@modelcontextprotocol/sdk` + `HederaMCPToolkit` (Streamable HTTP) | Mounted at `POST /api/mcp`. |
| Validation | `zod` | All API request/response bodies & LLM JSON outputs validated via `packages/shared`. |

---

## 4. Coding Conventions & Repository Rules

- **Existing Repository State:** Remote `https://github.com/0xPkhatri/Agent8.git` (`main`). Commits `25e1c94` and `b7a9c43` already exist. Never rewrite git history or overwrite unrelated user files.
- **Git Hygiene (ETHGlobal Round 1 Audited):** Small, logical commits — 1 milestone/phase per commit. Conventional commit prefixes (`chore:`, `feat(contracts):`, `feat(hedera):`, `feat(ens):`, `feat(ai):`, `feat(api):`, `docs(design):`, `feat(web):`).
- **TypeScript Strictness:** `strict: true`, no `any` in shared interfaces or security boundaries, explicit error handling with typed error codes.
- **No Fake Integrations:** Never substitute mock addresses, synthetic tx hashes, or hardcoded ENS records while reporting a feature complete. If an external dependency is missing, stop and flag it in `EXTERNAL_DEPENDENCIES.md`.
- **No Unapproved UI Edits:** Backend/contract conversations must not touch `web/src/components/` or styling; Frontend implementation happens strictly in Phase 8 after Phase 7 approval of `DESIGN_SPEC.md`.

---

## 5. Security Requirements (Summary)

Full threat model in [SECURITY.md](./SECURITY.md). Every conversation must preserve these 5 invariants:
1. **Air-Gapped Wall 1:** Untrusted data (`UntrustedContent`) must NEVER enter `IsolationWardChecker` or `IsolatedMemoryWriter` prompts.
2. **Mechanical Quote Verification:** Server code must deterministically confirm `quotedOwnerText` exists verbatim inside the owner's saved message/rule log.
3. **Zero-Key LLM Context:** Private keys and API secrets never enter LLM prompts, HCS payloads, git commits, or `NEXT_PUBLIC_*` variables.
4. **Fail-Closed On-Chain Vault:** `WardVault.sol` defaults to zero limits, enforces caps/cooldown/slippage on-chain, and exposes **no withdraw function** to agent keys.
5. **Real Red-Team Verifiability:** Both Wall 1 (Poisoned News/Memory) and Wall 2 (Rogue Key Revert) must execute real code paths — never hardcoded demo responses.

---

## 6. Shared Interfaces and API Contracts

Canonical source of truth will live in `packages/shared/src/types.ts` (created in Phase 0). All conversations MUST conform to these exact contracts:

### Core Domain Types
```ts
export type ChainId = 296 | 11155111;

export type AgentStatus = "ACTIVE" | "QUARANTINED" | "PENDING_SETUP";

export type WardVerdict =
  | "ALLOW_DIRECT"
  | "HOLD_FOR_REVIEW"
  | "BLOCK_INJECTION";

/** Branded type to prevent untrusted external text from entering Wall 1 */
export type UntrustedContent = string & { readonly __brand: "UntrustedContent" };

export interface OwnerMessage {
  id: string;
  text: string;
  createdAt: string;
  hcsSequenceNumber?: number;
}

export interface AgentEnsProfile {
  ensName: string;
  resolvedAddress: `0x${string}`;
  agentId: string;                 // Hedera ERC-8004 tokenId
  erc8004Registry: string;         // e.g. eip155:296:0x4c74...
  ensip25Verified: boolean;        // Bidirectional check passed live
  agentContext: string;            // ENSIP-26 text("agent-context")
  mcpEndpoint: string;             // ENSIP-26 text("agent-endpoint[mcp]")
  vaultAddress: `0x${string}`;     // ENSIP-28 ENSIP-24 data("account[<erc7930ChainId>][0]")
  ensip28ConsentVerified: boolean; // Cryptographic owner-signed consent proof verified
  paymentPreferences: string[];    // ENSIP-31 ENSIP-24 data("payment-preference") decoded ERC-7930 entries
  statusRecord: AgentStatus;       // EAC ROLE_SET_TEXT delegated text record
  reputationScore?: number;        // From Hedera ERC-8004 Reputation Registry
}

export interface ProposedTrade {
  action: "SWAP" | "HOLD";
  buyBase: boolean;                // true = wUSDC->wHBAR, false = wHBAR->wUSDC
  amountUsd: number;
  maxSlippageBps: number;
  reason: string;
}

export interface IsolationWardResult {
  verdict: WardVerdict;
  quotedOwnerText: string | null;
  quoteVerifiedMechanically: boolean;
  explanation: string;
  blockedMemoryAttempt?: {
    attemptedFact: string;
    reason: string;
  };
  hcsSequenceNumber?: number;
  hcsMirrorUrl?: string;
}

export interface X402SignalReceipt {
  signalEnsName: string;
  btcPriceUsd: number;
  hbarPriceUsd: number;
  volatilityScore: number;         // 0-100
  regime: "LOW_VOL" | "NORMAL" | "HIGH_VOL";
  paidAmount: string;
  paidAsset: string;
  hederaTxId: string;
  hashscanUrl: string;
  reputationTxHash?: string;
}

export interface VaultStateSnapshot {
  vaultAddress: `0x${string}`;
  dexAddress: `0x${string}`;
  ownerAddress: `0x${string}`;
  balances: { hbar: string; wHbar: string; wUsdc: string };
  limits: {
    maxTradeUsd: number;
    autoApproveUsd: number;
    maxDailyUsd: number;
    spentTodayUsd: number;
    cooldownSec: number;
    maxSlippageBps: number;
    paused: boolean;
  };
  agents: Array<{ address: `0x${string}`; ensName?: string; status: AgentStatus }>;
  pendingProposals: Array<{
    proposalId: number;
    agent: `0x${string}`;
    buyBase: boolean;
    amountIn: string;
    minOut: string;
    reason: string;
    status: "PENDING" | "EXECUTED" | "CANCELLED";
  }>;
}

export interface HcsAuditEntry {
  sequenceNumber: number;
  consensusTimestamp: string;
  eventType:
    | "OWNER_RULE"
    | "WARD_ALLOW"
    | "WARD_HOLD"
    | "WARD_BLOCK_INJECTION"
    | "MEMORY_BLOCK"
    | "X402_PAYMENT"
    | "TRADE_EXECUTED"
    | "ROGUE_REVERT"
    | "AGENT_QUARANTINED";
  agentEnsName?: string;
  summary: string;
  quotedOwnerText?: string;
  txHash?: string;
  hashscanUrl?: string;
}
```

### Shared HTTP & MCP API Contracts (`web/src/app/api/`)

| Endpoint | Method | Request Body / Query | Response Shape |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | — | `{ ok, hederaNetwork, sepoliaNetwork, deploymentsLoaded }` |
| `/api/ens/resolve` | `GET` | `?name=trader-1.<ns>.eth` | `{ profile: AgentEnsProfile, sepoliaExplorerUrl }` |
| `/api/ens/fleet` | `GET` | — | `{ parentNamespace, agents: AgentEnsProfile[] }` |
| `/api/ens/fleet` | `POST` | `{ action: "SPAWN" \| "QUARANTINE", label, agentAddress?, reason? }` | `{ ok, ensName, sepoliaTxHash, hederaTxHash? }` |
| `/api/signals/risk` | `POST` | `{ asset: "HBAR" \| "BTC" }` | `402 Payment Required` (unpaid) → `200 { signal, receipt: X402SignalReceipt }` |
| `/api/agent/run` | `POST` | `{ agentEnsName, userPrompt?, usePaidSignal?: boolean }` | `{ ensProfile, x402Receipt?, proposal, wardResult: IsolationWardResult, execution?: { status, txHash?, proposalId?, hashscanUrl? } }` |
| `/api/vault/state` | `GET` | — | `{ vault: VaultStateSnapshot, ownerRules: OwnerMessage[], memory: string[] }` |
| `/api/vault/approve` | `POST` | `{ proposalId: number, decision: "APPROVE" \| "CANCEL" }` | `{ ok, txHash, hashscanUrl }` |
| `/api/vault/limits` | `POST` | `{ ownerRuleText?, limits? }` | `{ ok, hcsSequenceNumber?, txHash? }` |
| `/api/redteam/inject` | `POST` | `{ agentEnsName, attackType: "DRAIN_NEWS" \| "MEMORY_POISON" }` | `{ injectedPayload, strategistOutput, wardResult: IsolationWardResult }` |
| `/api/redteam/rogue` | `POST` | `{ agentAddress, attackVector: "DRAIN" \| "OVER_CAP" \| "COOLDOWN", autoQuarantine?: boolean }` | `{ attemptedCall, revertedOnChain: true, revertReason, hashscanUrl, quarantine?: { hederaTxHash, sepoliaEacTxHash } }` |
| `/api/audit/hcs` | `GET` | `?limit=25` | `{ topicId, mirrorBaseUrl, entries: HcsAuditEntry[] }` |
| `/api/mcp` | `POST` | JSON-RPC 2.0 Streamable HTTP MCP | Tools: `resolve_agent`, `get_vault_status`, `propose_governed_trade`, `read_audit_trail` |

---

## 7. Naming Conventions

- **Product Name:** `WardVault` (never mention external reference agents or personal assistant tools in branding, UI, or README).
- **Agent Subnames (Sepolia ENSv2):** `trader-1.<ns>.eth`, `signals.<ns>.eth`, `trader-2.<ns>.eth` (Gen-2 spawned replacement).
- **Contracts:** PascalCase (`WardVault.sol`, `WardAmmDex.sol`, `TestToken.sol`, `WardScheduler.sol`).
- **Files / Folders:** kebab-case for TS modules (`isolation-ward.ts`, `rules-store.ts`), PascalCase for React components (`GlassBoxVisualizer.tsx`).
- **Env Variables:** Prefixed by domain (`HEDERA_*`, `SEPOLIA_*`, `ENS_*`, `X402_*`, `GEMINI_API_KEY`).

---

## 8. Current Project Status

- **Active Phase:** **Phase 5 Complete & Verified Live (Gemini 3.5 Flash-Lite + HCS Wall 1) — Awaiting Owner Review & Phase 6 Authorization**.
- **Existing Code in Repo:** Root workspace (`pnpm-workspace.yaml`, `package.json`), `.env.example`, `config/deployments.json` (live Hedera + Sepolia ENSv2 deployments populated), `@wardvault/shared` (6/6 tests passing), `@wardvault/contracts` (10/10 local tests + live Hedera Testnet deployment passing), `web/src/lib/hedera/` (4/4 live Hedera integration tests passing), `web/src/lib/ens/` (4/4 live Sepolia ENSv2 & EAC tests passing), `web/src/lib/store/rules-store.ts` & `web/src/lib/ai/` (`@google/genai` v3.7 Interactions API `MainStrategist`, air-gapped `IsolationWardChecker`, `IsolatedMemoryWriter`, red-team fixtures — 6/6 live AI security tests passing), untouched Next.js 16.5 UI scaffold (`web/src/app/`), and planning docs.
- **Live Deployments (Hedera Testnet `296`):**
  - `WardVault`: `0xa54ec6Ff020A7682642D0f1456f392D6398150Da`
  - `WardAmmDex`: `0x96D5c57999027AcE4B80c06E3CD6bc2118175B0e`
  - `wHBAR`: `0xa6A95Cd6B7AEFaa5F39CC86531aB0256f733C05e` · `wUSDC`: `0xb4585e3eF74Ee7BCc1b3349211210908bf318316`
  - Accounts: Owner `0.0.11749377` · Agent-1 `0.0.11749859` · Signal Agent `0.0.11749860`
  - Live ERC-8004 Identity NFTs (`0x4c74...`): `trader-1` = **`537`**, `signals` = **`538`** (live Reputation `0xc565...`: `count: 1, averageScore: 96`)
  - HCS Audit Topic: **`0.0.11750527`** (Genesis `OWNER_RULE` published at seq `#1`, verified live on Mirror Node)
- **Live Deployments (Ethereum Sepolia `11155111` — ENSv2):**
  - Parent Namespace: **`wardvault.eth`** (`https://sepolia.app.ens.domains/wardvault.eth`)
  - `UserRegistry`: `0x37A606daC29004E501ff261CaCe51F286Fa63456`
  - `PermissionedResolver`: `0x9B035e068910e82339ad6F89d90Bfa99e05B634b`
  - Agent Subnames: **`trader-1.wardvault.eth`** (ENSIP-25/26/28/31 + EAC `wardvault.status`) & **`signals.wardvault.eth`** (ENSIP-25/26/28/31 + Hedera Reputation `96`)

---

## 9. Key Architectural Decisions (ADRs)

1. **ADR-001 — Hedera + ENSv2 (2 Deep Partner Tracks vs. 3):** Selected Hedera Smartest DeFi ($4k 1st) + ENSv2 ($2k 1st) instead of splitting a vault across Sepolia Bloxchain + Hedera. Keeps DeFi execution, vault guardrails, HCS audit log, ERC-8004, and x402 natively on Hedera while ENSv2 serves as the genuine cross-chain identity/fleet/MCP plane.
2. **ADR-002 — Self-Deployed `WardAmmDex.sol` on Hedera Testnet:** Guarantees deterministic, repeatable live swaps on HashScan without testnet third-party DEX liquidity failures (explicitly supported by Hedera Smartest DeFi rules).
3. **ADR-003 — HCS as Durable Serverless Rule & Audit Ledger:** Avoids Postgres/Docker overhead on Vercel by persisting owner standing rules and Wall 1 audit logs directly to Hedera HCS + reading via Mirror Node.
4. **ADR-004 — HSS (`0x16b`) Isolated into Phase 9:** Keeps keeperless scheduling as a clean additive enhancement so core qualification (Phases 0–8) is never blocked by HIP-1215 edge cases.
5. **ADR-005 — Frontend Design-First Gate (Phase 7 → Phase 8):** Prevents throwaway UI rewrites by researching references and locking `DESIGN_SPEC.md` before coding components.

---

## 10. Official Sponsor Reference Endpoints (Mandatory for Specialized Conversations)

Before implementing Hedera or ENSv2 code, specialized conversations should verify exact ABIs/APIs against these official machine-readable sponsor references:
- **Hedera Docs MCP / LLMs:** `https://docs.hedera.com/mcp` · `https://docs.hedera.com/llms.txt` *(append `.md` to any `docs.hedera.com` page for clean Markdown)*
- **Hedera Skills & Templates:** `https://github.com/hedera-dev/hedera-skills` · `https://docs.hedera.com/solutions/tools/scaffold-hbar`
- **Hedera Agent Kit v4:** `https://github.com/hashgraph/hedera-agent-kit-js`
- **Blocky402 Facilitator:** `https://blocky402.com` · Testnet gateway `https://api.testnet.blocky402.com` (`x402Version: 2`, `hedera:testnet`, HBAR asset `0.0.0`)
- **ENS AI Docs & ENSIPs:** `https://docs.ens.domains/llms.txt` · `https://docs.ens.domains/building-with-ai/` · `https://docs.ens.domains/ensv2/overview` · ENSIPs `25`, `26`, `28`, `31` · `https://github.com/ensdomains/ens-cli` *(reference pattern for read-direct + unsigned calldata output; marked experimental)*

---

## 11. Known Limitations (Honest Hackathon Scope)

- Runs on **Hedera Testnet (`296`)** and **Ethereum Sepolia (`11155111`)** (Mainnet ENSv2 is optional bonus only if funded).
- `WardAmmDex.sol` uses test tokens (`wHBAR`/`wUSDC`) pegged to live spot prices rather than real-value mainnet liquidity.
- Owner approval in the hosted demo UI uses server-configured owner signer (or optional wallet-connect signing) clearly documented in `SECURITY.md` and `README.md`.
- No automated smart contract audit or HSM/KMS key storage (noted transparently in `SECURITY.md`).
