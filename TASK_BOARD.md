# WardVault — Development Task Board (`TASK_BOARD.md`)

> **Governance Rule:** Creating a plan does NOT authorize implementation. No phase may move to `IN PROGRESS` until explicitly authorized by the project owner. Do NOT mark any item `DONE` until real tests/verifications have executed and results are logged below.

---

## 1. Current Status Snapshot

| Field | Value |
| :--- | :--- |
| **Current Authorized Phase** | **NONE — Phase 2 Complete & Live on Hedera Testnet, Awaiting Phase 3 Authorization** |
| **Active Conversation** | Master Architecture & Hedera Deployment (Phase 2) |
| **Last Updated** | 2026-12-05 |
| **Git HEAD** | `9524b3f` (`feat(contracts): implement fail-closed WardVault and WardAmmDex with security tests` on `origin/main`) |
| **Live Deployment URL** | Not yet deployed (Phase 10) |

---

## 2. Phase Tracker

| Phase | Name | Specialized Conversation | Status | Required External Deps | Commit SHA |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Plan** | Master Architecture & Planning Docs | Planning Lead | `DONE` | None | `d03b743`, `4c0022e` |
| **Phase 0** | Workspace Wiring, Shared Types & Hardhat Skeleton | Repo / Architecture | `DONE` | `DEP-01` (Verified) | `3a30ffc` |
| **Phase 1** | Core Hedera Contracts (`WardVault`, `WardAmmDex`) & Local Tests | Smart Contracts | `DONE` | None | `9524b3f` |
| **Phase 2** | Hedera Testnet Deployment & On-Chain Verification | Smart Contracts / Hedera | `DONE` | `DEP-02`, `DEP-03` (Verified) | *(committed in Phase 2)* |
| **Phase 3** | Hedera Services — HCS Audit Black-Box & ERC-8004 | Hedera Integrations | `PENDING` | `DEP-02`, `DEP-03`, `DEP-04` | — |
| **Phase 4** | ENSv2 on Sepolia (Subtree Fleet, ENSIP-25/26/28/31 & EAC) | ENSv2 Integrations | `PENDING` | `DEP-05` | — |
| **Phase 5** | AI Strategist + Wall 1 Isolation Ward & Memory Guard | AI & Security | `PENDING` | `DEP-06` (Ready) | — |
| **Phase 6** | x402 Paid Signal Agent, Streamable HTTP MCP & Core APIs | Backend / x402 / MCP | `PENDING` | `DEP-02..07` | — |
| **Phase 7** | Frontend Research & Design Spec Approval *(NO CODE)* | Frontend Research & Design | `PENDING` | None | — |
| **Phase 8** | Frontend Implementation (Glass-Box Dashboard) | Frontend Implementation | `PENDING` | Phase 6 + Phase 7 Approval | — |
| **Phase 9** | *(Optional)* Hedera Schedule Service (`0x16b`) Keeperless Guard | Hedera / Contracts | `PENDING (OPTIONAL)` | `DEP-02` | — |
| **Phase 10** | E2E QA, Live Vercel Deploy & ETHGlobal Submission | Final Integration & QA | `PENDING` | `DEP-08`, `DEP-09` | — |

> **Parallelization Note (Only If Explicitly Authorized):** Once **Phase 0** is approved and complete, **Phase 1 (Contracts)**, **Phase 5 (AI Isolation Ward)**, and **Phase 7 (Frontend Research & Design — No Code)** have zero code overlap and can be authorized in separate specialized conversations if desired.

---

## 3. Blocked Tasks

*None currently — awaiting owner review of planning documents and authorization of Phase 0.*

---

## 4. External Dependencies Summary

Full setup instructions & secret-handling rules live in [EXTERNAL_DEPENDENCIES.md](./EXTERNAL_DEPENDENCIES.md).

| ID | Dependency | Required By | Current Status |
| :--- | :--- | :--- | :--- |
| `DEP-01` | Public GitHub Repository (`0xPkhatri/Agent8`) | Phase 0 | `VERIFIED` |
| `DEP-02` | Hedera Testnet Owner Account (`0.0.11749377`, ECDSA) | Phase 2 | `VERIFIED` |
| `DEP-03` | Hedera Testnet Trader Agent-1 (`0.0.11749859`, 30 HBAR dust gas) | Phase 2 | `VERIFIED` |
| `DEP-04` | Hedera Testnet Signal Agent (`0.0.11749860`, 15 HBAR) | Phase 3 | `VERIFIED` |
| `DEP-05` | Sepolia Owner Wallet (Sepolia ETH + ENSv2 Payment Token/USDC) + Parent Namespace Choice | Phase 4 | `ACTION REQUIRED` |
| `DEP-06` | `GEMINI_API_KEY` (LLM for Strategist & Wall 1 Checker) | Phase 5 | `READY` *(present in shell; verify quota)* |
| `DEP-07` | Blocky402 Testnet Facilitator (`https://api.testnet.blocky402.com`) Open-Access x402 v2 | Phase 6 | `READY` *(verified open-access; ping `/supported` in Phase 6)* |
| `DEP-08` | Vercel Account & Project Connected to GitHub + Env Vars | Phase 10 | `ACTION REQUIRED` |
| `DEP-09` | ETHGlobal Hacker Dashboard Submission + 2–4 Min Human-Voiced Demo Video | Phase 10 | `PENDING` |

---

## 5. Decisions Awaiting Owner Approval

1. **Master Plan Approval (`PLAN.md`):** Confirm the 11-phase roadmap (Phases 0–10) and two-track focus (**Hedera Smartest DeFi Agent + ENSv2**).
2. **ENSv2 Parent Namespace Choice (`DEP-05`):** Choose desired `.eth` label on Sepolia ENSv2 (e.g., `wardvault.eth` or `<your-chosen-label>.eth`) and confirm whether to keep Sepolia-only or optionally add a Mainnet bonus name later.
3. **Commit Planning Docs?** Confirm whether you want the 6 planning markdown files (`PLAN.md`, `PROJECT_CONTEXT.md`, `TASK_BOARD.md`, `EXTERNAL_DEPENDENCIES.md`, `SECURITY.md`, `DESIGN_SPEC.md`) + `wardvault_research.md` committed cleanly to `main` (recommended for ETHGlobal Round 1 git history auditing!).
4. **Authorize First Milestone:** Explicitly authorize **Phase 0** (and optionally let us know if you'd like to start preparing `DEP-02` Hedera Portal + `DEP-05` Sepolia Faucet in parallel).

---

## 6. Test Results & On-Chain Verification Ledger

*(Updated strictly after running real tests — never pre-filled.)*

| Phase | Check / Test Executed | Result | Evidence (Log / HashScan / Etherscan Link) |
| :--- | :--- | :--- | :--- |
| Pre-Plan | Existing repo inspection (`git status`, `web/package.json`) | `PASSED` | Clean `main` at `b7a9c43`; Next.js `16.5.0` scaffold intact |
| Phase 0 | `pnpm run typecheck:shared` (`tsc --noEmit`) | `PASSED` | 0 TypeScript errors in `packages/shared` |
| Phase 0 | `pnpm run test:shared` (`tsx --test test/*.test.ts`) | `PASSED` | 6/6 tests passed (ERC-7930, ENSIP-25/28/31, DNS wire name, Zod + `config/deployments.json`) |
| Phase 0 | `pnpm run contracts:compile` (`CI=true hardhat compile`) | `PASSED` | Hardhat `2.22.19` initialized cleanly (`Nothing to compile`, exit 0) |
| Phase 0 | `pnpm run lint` & `pnpm --dir web exec tsc --noEmit` | `PASSED` | 0 ESLint / TypeScript errors in `web/` |
| Phase 0 | `pnpm run build` (`next build` in `web/`) | `BLOCKED BY SANDBOX` | Offline sandbox blocked `fonts.googleapis.com` for untouched starter `Geist` font in `web/src/app/layout.tsx`; zero code errors |
| Phase 1 | `pnpm run contracts:compile` (`solc 0.8.24`, `paris`) | `PASSED` | Compiled 3 Solidity files (`TestToken`, `WardAmmDex`, `WardVault`) + 14 TypeChain typings, 0 errors |
| Phase 1 | `pnpm run contracts:test` (`hardhat test`) | `PASSED` | **10/10 tests passed** (418ms): DEX math, fail-closed zero defaults, routine buy & sell swaps, large-trade review/approve/cancel, all 7 Rogue Key reverts, irreversible quarantine + blocked approval of quarantined proposals + Gen-2 rotation, owner withdraw |
| Phase 2 | `pnpm --dir contracts create-agents` (HIP-583) | `PASSED` | Agent-1 `0.0.11749859` (`0xda28...8c79`) & Signal `0.0.11749860` (`0xe976...d68b`) live on HashScan |
| Phase 2 | `pnpm --dir contracts deploy:testnet` + `configure:testnet` | `PASSED` | `WardVault` `0xa54ec6Ff020A7682642D0f1456f392D6398150Da`, `WardAmmDex` `0x96D5c57999027AcE4B80c06E3CD6bc2118175B0e`, `setLimits` (`0x7963...a97e`), `addAgent` (`0xadb5...c499`) |
| Phase 2 | `pnpm --dir contracts verify:testnet` (Live Swaps & Approval) | `PASSED` | Routine $15 swap (`0xc3e5...6121`), $40 propose (`0x54c4...6919`), Owner approve (`0x453b...2b4b`) |
| Phase 2 | `pnpm --dir contracts rogue:testnet` (Live On-Chain Reverts) | `PASSED` | Rogue drain `OnlyOwner` revert (`0x1f66...1f4a`), Over-cap `ExceedsAutoApprove` revert (`0x79e0...a18f`), static checks for `setLimits` & `minOut=0` blocked |
| Phase 2 | `pnpm run test:shared` (updated `config/deployments.json`) | `PASSED` | **6/6 tests passed** validating populated Hedera addresses |

---

## 7. Mandatory Handoff Report Template (For Every Specialized Conversation)

Every specialized Antigravity conversation MUST conclude its authorized phase with this exact report format, update `TASK_BOARD.md`, and **STOP** without starting the next phase:

```markdown
## Phase [N] Handoff Report — [Phase Name]

- **Authorized Scope:** [Brief restatement of approved phase]
- **Files Changed:**
  - `path/to/file` — [what changed]
- **Functionality Completed:**
  - [Concrete verified behavior 1]
  - [Concrete verified behavior 2]
- **Tests Performed:**
  - `[exact command run]`
- **Actual Test Results:**
  - [Exact pass/fail counts, real tx hashes, HashScan/Etherscan links]
- **Acceptance Criteria Status:**
  - [x] Criterion 1 — PASSED
  - [ ] Criterion 2 — FAILED / PENDING (explain why)
- **Known Limitations / Technical Notes:**
  - [Any real limitation, caveat, or discovered API quirk]
- **External Actions Required from Owner:**
  - [Exact DEP-IDs needed before next phase, or "None"]
- **Suggested Git Commit Message:**
  - `<type>(<scope>): <concise summary>`
- **Suggested Next Phase:**
  - Phase [N+1] — [Name] *(Awaiting your explicit authorization)*
```
