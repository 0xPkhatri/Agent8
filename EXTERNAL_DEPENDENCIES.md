# WardVault — External Dependencies & Human Actions (`EXTERNAL_DEPENDENCIES.md`)

> **STRICT SECURITY & INTEGRITY PROTOCOL:**
> - **NEVER** paste private keys, seed phrases, or live API keys into chat. Place secrets **only** in local `.env.local` / `contracts/.env` (both gitignored) and Vercel Environment Variables.
> - **NEVER** invent or fake addresses, account IDs, API keys, or transaction hashes.
> - **Status Definitions:**
>   - `PENDING` — Needed in a later phase; no immediate action required yet.
>   - `ACTION REQUIRED` — Human action needed soon so upcoming phases are not blocked.
>   - `READY` — Created/configured by owner, awaiting agent verification.
>   - `VERIFIED` — Confirmed live via RPC / CLI / API check.
>   - `BLOCKED` — Missing or failing dependency preventing an authorized phase from progressing.

---

## Summary Table

| ID | Dependency | Required Phase | Status | Action Needed From You |
| :--- | :--- | :--- | :--- | :--- |
| `DEP-01` | Public GitHub Repo (`0xPkhatri/Agent8`) | Phase 0 | `VERIFIED` | Confirm repo visibility is **Public** on GitHub |
| `DEP-02` | Hedera Testnet Owner Account (`0.0.11749377`, ECDSA) | Phase 2 | `VERIFIED` | Live on HashScan (`0xEE52...5136`), deployed WardVault & funded agents |
| `DEP-03` | Hedera Testnet Trader Agent-1 (`0.0.11749859`, 30 HBAR dust gas) | Phase 2 | `VERIFIED` | Created via HIP-583 (`0x014F...D797`), registered on `WardVault` |
| `DEP-04` | Hedera Testnet Signal Agent (`0.0.11749860`, 15 HBAR) | Phase 3 | `VERIFIED` | Created via HIP-583 (`0x2499...08f8`), ready for ERC-8004 & x402 `payTo` |
| `DEP-05` | Sepolia Wallet (`0xA4A1...20d5`) + Live ENSv2 `wardvault.eth` | Phase 4 | `VERIFIED` | Live on Sepolia (`wardvault.eth`, `trader-1`, `signals`, EAC verified) |
| `DEP-06` | `GEMINI_API_KEY` (`@google/genai` `gemini-3.5-flash-lite`) | Phase 5 | `VERIFIED` | Live inference & Wall 1 structured outputs verified (6/6 tests passing) |
| `DEP-07` | Blocky402 Testnet Facilitator (`api.testnet.blocky402.com`) | Phase 6 | `VERIFIED` | Live x402 v2 HBAR settlement on Hedera Testnet (`0.0.7162784@...`) + Coinbase/Mirror Node feeds verified |
| `DEP-08` | Vercel Account & Project Env Setup | Phase 10 | `ACTION REQUIRED` | Connect `0xPkhatri/Agent8` on Vercel & add server env vars |
| `DEP-09` | ETHGlobal Hacker Pack, Dashboard & Demo Video | Phase 10 | `PENDING` | Claim Hacker Pack now (2x faucet!); record 2–4 min video & submit before cutoff |

---

## Detailed Dependency Specifications

### `DEP-01` — Public GitHub Repository
- **Status:** `VERIFIED` *(remote `https://github.com/0xPkhatri/Agent8.git` confirmed via `git remote -v`)*
- **What is needed:** Public GitHub repository for clean incremental commits and ETHGlobal submission.
- **Why it is needed:** Required by ETHGlobal Round 1 git history audit, Hedera, and ENS.
- **Which phase requires it:** Phase 0 (ongoing through Phase 10).
- **Where to verify:** `https://github.com/0xPkhatri/Agent8` → Settings → Danger Zone → ensure visibility is **Public**.
- **Information to provide:** Confirm repo is public (or will be made public before submission).
- **Must remain secret:** Never commit `.env`, `.env.local`, or private key JSON files.
- **How we will verify it:** `git remote -v` + `gh repo view` visibility check.

---

### `DEP-02` — Hedera Testnet Owner Account (ECDSA + Testnet HBAR)
- **Status:** `VERIFIED` *(Account `0.0.11749377` / EVM `0xEE52EBf158ca114eE800e5BE54dCe6d0135d5136` verified live via Mirror Node & deployed WardVault on chain `296`)*
- **What is needed:** One Hedera Testnet ECDSA Account ID (`0.0.xxxxxx`), corresponding EVM `0x` address, and ECDSA hex private key funded with Testnet HBAR (~1,000 HBAR free from portal).
- **Why it is needed:** Deploys `WardVault.sol` and `WardAmmDex.sol`, sets guardrails, approves large pending trades, creates the HCS Audit Topic, and funds dust gas for Agent-1 and Signal Agent.
- **Which phase requires it:** Phase 2 (and Phases 3, 6, 9, 10).
- **Where to obtain it:** [https://portal.hedera.com](https://portal.hedera.com)
- **Exact instructions:**
  1. Sign up / log in at `https://portal.hedera.com`.
  2. Select **Testnet** and create/view an **ECDSA** account (not ED25519 — ECDSA is required for EVM JSON-RPC `https://testnet.hashio.io/api`).
  3. Claim free Testnet HBAR (portal grants 1,000 HBAR every 24 hours).
  4. Once Phase 0 creates `.env.example`, copy your credentials directly into your local `.env.local` and `contracts/.env`:
     - `HEDERA_OWNER_ACCOUNT_ID=0.0.xxxxxx`
     - `HEDERA_OWNER_PRIVATE_KEY=0x...`
- **Information to provide in chat:** Confirm *"DEP-02 set in local `.env`"* and optionally share ONLY the **public** Account ID (`0.0.xxxxxx`) / public `0x` address.
- **Must remain secret:** `HEDERA_OWNER_PRIVATE_KEY` (NEVER paste into chat or commit to git).
- **How we will verify it:** Run read-only balance check against `https://testnet.mirrornode.hedera.com/api/v1/accounts/<accountId>` & `https://testnet.hashio.io/api` confirming non-zero HBAR balance.

---

### `DEP-03` — Hedera Testnet Trader Agent-1 Account (Dust Gas Key)
- **Status:** `VERIFIED` *(Created via HIP-583: Account `0.0.11749859` / EVM `0x014F9ca762a9cCee63bDCC58226D047b3700D797`, funded 30 HBAR, registered on `WardVault`)*
- **What is needed:** A **separate** ECDSA private key & Hedera Testnet Account ID (`0.0.yyyyyy`) dedicated to `trader-1.<ns>.eth` (and optionally a fresh key for Gen-2 `trader-2.<ns>.eth`).
- **Why it is needed:** Enforces real least-privilege key separation — Owner owns the Vault, while Agent-1 only holds dust HBAR for gas and zero withdrawal capability (critical for proving Rogue Key reverts!).
- **Which phase requires it:** Phase 2 (and Phases 3, 6, 10).
- **Where to obtain it:** Generated locally via script in Phase 2 (`contracts/scripts/create-agent-accounts.ts`) using `@hiero-ledger/sdk` `AccountCreateTransaction` funded with ~20–50 Testnet HBAR from `DEP-02` (auto-writes to gitignored `.env.local` or prints instructions without logging keys to git).
- **Information to provide in chat:** Only the resulting **public** Account ID / `0x` address.
- **Must remain secret:** `HEDERA_AGENT_PRIVATE_KEY`, `HEDERA_AGENT2_PRIVATE_KEY`.
- **How we will verify it:** Verify account exists on Hedera Mirror Node, holds dust HBAR, and is distinct from `HEDERA_OWNER_ACCOUNT_ID`.

---

### `DEP-04` — Hedera Testnet Signal Agent Account (`signals.<ns>.eth`)
- **Status:** `VERIFIED` *(Created via HIP-583: Account `0.0.11749860` / EVM `0x24993C60AbbdBE9734F10D0f52b45440994E08f8`, funded 15 HBAR, synced to local `.env`)*
- **What is needed:** A separate Hedera Testnet ECDSA Account ID (`0.0.zzzzzz`) to act as the `payTo` recipient for x402 Signal Agent payments and hold its own ERC-8004 Identity NFT.
- **Why it is needed:** Demonstrates genuine multi-agent coordination & x402 micropayments between two distinct on-chain agent accounts (`trader-1` → `signals`) on HashScan.
- **Which phase requires it:** Phase 3 (ERC-8004 registration) & Phase 6 (x402 `payTo`).
- **Where to obtain it:** Created via `@hiero-ledger/sdk` from `DEP-02` with ~10 Testnet HBAR.
- **Information to provide in chat:** Only the resulting **public** Account ID / `0x` address.
- **Must remain secret:** `HEDERA_SIGNAL_PRIVATE_KEY`.
- **How we will verify it:** Mirror Node balance check + ERC-8004 NFT ownership check on `0x4c74ebd72921d537159ed2053f46c12a7d8e5923`.

---

### `DEP-05` — Sepolia Wallet, Sepolia ETH, ENSv2 `MockUSDC` & Parent Namespace
- **Status:** `VERIFIED` *(Sepolia owner `0xA4A103c574a9bF22Bc49a7Ce3f089508300320d5` registered `wardvault.eth` via ENSv2 `ETHRegistrar` + `MockUSDC`, deployed `UserRegistry` `0x37A6...3456` & `PermissionedResolver` `0x9B03...634b`, and spawned `trader-1.wardvault.eth` & `signals.wardvault.eth`)*
- **What is needed:**
  1. Dedicated Sepolia dev EOA funded with **≥0.1 Sepolia ETH** (for ENSv2 registration, `VerifiableFactory` `UserRegistry`/`PermissionedResolver` deployment, subname spawns, and EAC `ROLE_SET_TEXT` updates).
  2. Choice of parent `.eth` label (e.g., `wardvault.eth` or `wardvault-app.eth` if taken on Sepolia).
  3. **Verified ENSv2 Sepolia Payment Nuance:** ENSv2 `ETHRegistrar` (`0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`) pays in ERC-20 stablecoin — on Sepolia, ENS provides a **freely mintable `MockUSDC`** token! In Phase 4 our setup script will mint `MockUSDC` directly on Sepolia and call `approve()` before registration (zero separate USDC faucet hunting needed; fallback is `ens.app` on Sepolia).
- **Why it is needed:** Mandatory ENS track qualification requires real registered & resolving ENSv2 names on Sepolia (or Mainnet) with zero hardcoding.
- **Which phase requires it:** Phase 4 (and Phases 6, 10).
- **Where to obtain it:**
  - Claim **Hacker Pack** on your [ETHGlobal Dashboard](https://ethglobal.com/events/agenticmarkets/home) first to unlock **2x Faucet limits (`0.1 Sepolia ETH/day` + Testnet USDC)**.
  - Drip Sepolia ETH at [https://ethglobal.com/faucet](https://ethglobal.com/faucet) (or Alchemy/Google Cloud Sepolia faucet as backup).
  - Add `SEPOLIA_RPC_URL` (e.g., public Sepolia RPC or free Alchemy/Infura Sepolia URL) and `SEPOLIA_OWNER_PRIVATE_KEY` to local `.env.local` (gitignored).
- **Information to provide in chat:** Desired `.eth` parent label + confirmation that your Sepolia wallet is funded (public `0x` address only).
- **Must remain secret:** `SEPOLIA_OWNER_PRIVATE_KEY`, `SEPOLIA_AGENT_PRIVATE_KEY`, private RPC API keys.
- **How we will verify it:** `viem` RPC balance check on Sepolia (`11155111`) + name availability check on `ETHRegistrar`.

---

### `DEP-06` — `GEMINI_API_KEY` (LLM API Key)
- **Status:** `VERIFIED` *(Verified live via `@google/genai@3.7.0` Interactions API on `gemini-3.5-flash-lite`; all 6 Wall 1 AI & adversarial tests passing)*
- **What is needed:** Working Gemini API key for `MainStrategist`, `IsolationWardChecker`, and `IsolatedMemoryWriter` via `@google/genai`.
- **Why it is needed:** Powers live autonomous trade reasoning and air-gapped Isolation Ward quote verification.
- **Which phase requires it:** Phase 5 (and Phases 6, 8, 10).
- **Where to obtain it:** Already present in environment (or [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)). Also must be added to Vercel Environment Variables in Phase 10.
- **Information to provide in chat:** None needed locally; confirm when added to Vercel in Phase 10.
- **Must remain secret:** `GEMINI_API_KEY` (never expose via `NEXT_PUBLIC_*` or commit to git).
- **How we will verify it:** Phase 5 automated test suite calling `@google/genai`.

---

### `DEP-07` — Blocky402 Testnet Facilitator & Live Price Feed
- **Status:** `VERIFIED` *(Verified live via `/supported`, `/verify`, and `/settle` with real Hedera Testnet settlement `0.0.7162784@1796501605.063445034`, plus live Coinbase public spot + Hedera Mirror Node exchange rate feeds)*
- **What is needed:** Open-access Blocky402 testnet facilitator (`https://api.testnet.blocky402.com` — **no API key or account required**, `x402Version: 2`, supports `hedera:testnet` native HBAR `0.0.0` in tinybars & HTS USDC) and free public spot price API (e.g., Pyth Hermes `https://hermes.pyth.network` — no API key required).
- **Why it is needed:** Settles x402 v2 HTTP 402 payments on Hedera Testnet (sponsoring network gas as fee payer) and feeds live real-world HBAR/BTC prices into the Signal Agent.
- **Which phase requires it:** Phase 6.
- **Where to obtain it:** Public endpoints (no signup needed). If Blocky402 testnet experiences downtime, Phase 6 falls back cleanly to a self-hosted Hedera facilitator route using `@hiero-ledger/sdk` and `DEP-02` as fee payer.
- **Information to provide in chat:** None.
- **Must remain secret:** N/A (public endpoints).
- **How we will verify it:** Live HTTP check against `https://api.testnet.blocky402.com/supported` and `https://hermes.pyth.network` in Phase 6.

---

### `DEP-08` — Vercel Hosting & Production Environment Variables
- **Status:** `ACTION REQUIRED` *(Needed before Phase 10)*
- **What is needed:** Free Vercel account connected to `https://github.com/0xPkhatri/Agent8`, with all server-side env vars configured (`HEDERA_*`, `SEPOLIA_*`, `ENS_*`, `GEMINI_API_KEY`).
- **Why it is needed:** Both **ENS** and **ETHGlobal Finalist** judging strictly require a **working public live hosted URL** (video alone disqualifies ENS!).
- **Which phase requires it:** Phase 10.
- **Where to obtain it:** [https://vercel.com](https://vercel.com) → Import Git Repository (`0xPkhatri/Agent8`) → Set Root Directory to `web` (or configure monorepo build command from root `pnpm build`) → Add Environment Variables from `.env.example`.
- **Information to provide in chat:** The live public production URL (`https://<your-app>.vercel.app`) once deployed so we can bind it into ENSv2 `ENSIP-26` (`agent-endpoint[mcp]`) and run final QA!
- **Must remain secret:** All Vercel secret environment variables.
- **How we will verify it:** Live HTTP check on `https://<your-app>.vercel.app/api/health`, `/api/mcp`, and live ENSv2 resolution check.

---

### `DEP-09` — ETHGlobal Hacker Dashboard, Hacker Pack & Demo Video Submission
- **Status:** `PENDING` *(Claim Hacker Pack early for 2x faucet; submit video in Phase 10)*
- **What is needed:**
  1. Claim **Hacker Pack** on dashboard (unlocks 2x Sepolia faucet limit).
  2. Record a **2–4 minute** (≥720p, human spoken voiceover, NO TTS, NO background music, NO sped-up footage) `.mp4` demo video.
  3. Direct-upload video + repo link + live Vercel URL + AI tool disclosure + select 2 Partner Prizes (**Hedera — Smartest DeFi Agent** & **ENS — Best Integration of AI Agents with ENSv2**) before **Sunday, Dec 6, 12:00 PM EST / 10:30 PM IST**.
- **Which phase requires it:** Faucet perk helpful before Phase 4; final submission in Phase 10.
- **Where to obtain it:** [https://ethglobal.com/events/agenticmarkets/project](https://ethglobal.com/events/agenticmarkets/project)
- **How we will verify it:** ETHGlobal upload portal passes all automated video checks (duration, resolution, audio) with ≥1 hour margin before cutoff.

---

## Complete Environment Variable Map (Reference for `.env.example`)

*(Created in Phase 0 — no real values ever committed)*

```bash
# Hedera Testnet (Chain ID 296)
HEDERA_NETWORK=testnet
HEDERA_RPC_URL=https://testnet.hashio.io/api
HEDERA_MIRROR_URL=https://testnet.mirrornode.hedera.com
HEDERA_OWNER_ACCOUNT_ID=
HEDERA_OWNER_PRIVATE_KEY=
HEDERA_AGENT_ACCOUNT_ID=
HEDERA_AGENT_PRIVATE_KEY=
HEDERA_SIGNAL_ACCOUNT_ID=
HEDERA_SIGNAL_PRIVATE_KEY=

# x402 Facilitator
X402_FACILITATOR_URL=https://api.testnet.blocky402.com

# Ethereum Sepolia & ENSv2 (Chain ID 11155111)
SEPOLIA_RPC_URL=
SEPOLIA_OWNER_PRIVATE_KEY=
SEPOLIA_AGENT_PRIVATE_KEY=
ENS_PARENT_NAMESPACE=

# AI / LLM
GEMINI_API_KEY=

# App Public Base URL (set to Vercel URL in Phase 10)
NEXT_PUBLIC_APP_URL=http://localhost:3000
```
