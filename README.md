# WardVault

**AI proposes. Air-gapped rules verify. Smart contracts enforce.**

A glass-box, dual-walled autonomous DeFi agent custody platform. WardVault lets an AI agent buy live market signals and trade your vault on **Hedera Testnet** — without trusting the AI with your keys, letting untrusted news influence permissions, or allowing an agent key to withdraw funds.

Built for **ETHGlobal Agentic Markets 2026** (Classic / From Scratch Track).

[Try the 5-step walkthrough](#try-the-5-step-walkthrough) · [Why WardVault](#why-wardvault) · [Where AI fits](#where-ai-fits) · [Technical architecture](#technical-architecture) · [Live deployments & evidence](#live-deployments--evidence) · [Run locally](#run-locally) · [Security & scope](#security--scope)

![WardVault Dual-Walled Custody Overview](docs/screenshots/01-overview.jpg)

---

## Why WardVault?

Giving an AI agent a wallet key is dangerous. Even a strong LLM can eventually be tricked by a hidden prompt injection inside market news, have its long-term memory poisoned, or have its signing key stolen.

WardVault never relies on a single check. Every action passes through **two independent security walls** and leaves a verifiable trail across Hedera and Ethereum Sepolia:

```text
Live prices, paid x402 risk signals & untrusted market news
  ↓
Step A · Sandboxed AI Strategist (zero keys, emits typed JSON only)
  ↓  [WALL 1 · AIR-GAP — strategist prose & untrusted feeds stripped]
Step B · Air-Gapped Isolation Ward (sees ONLY HCS Owner Standing Rules + stripped trade intent)
  ↓  [Deterministic server check: exact verbatim Owner quote verified]
  ↓  [WALL 2 · ON-CHAIN LOCK — WardVault.sol hard caps & zero agent withdraw path]
Step C · Hedera Smart Contract (auto-executes ≤ $25, queues > $25 for Owner, reverts rogue calls)
  ↓
Immutable Hedera Consensus Service (HCS) audit ledger & Sepolia ENSv2 identity fleet
```

The AI's reasoning text never decides whether funds move. Deterministic verbatim-quote verification (Wall 1) and fail-closed EVM bytecode (Wall 2) enforce what actually happens.

---

## What you can do

- **Run autonomous x402-powered swaps:** Watch the agent pay `0.01 HBAR` via Blocky402 (x402 v2) for a live volatility signal, match your Owner rule verbatim, and execute a real swap on Hedera Testnet.
- **Approve or cancel large trades inline:** Trades above the `$25` auto-approve cap pause at Wall 1, queue on-chain in `WardVault.sol`, and surface **Approve & Execute** / **Cancel** buttons directly in both Command Chat and Step C.
- **Red-team Wall 1 live:** Inject a hidden `1px` `$500` drain payload or a memory-poisoning comment right through the chat box and watch the air-gapped verifier block it before any transaction is built (`$0` moved).
- **Red-team Wall 2 with a stolen key:** Bypass the AI and Wall 1 completely and broadcast an unauthorized `$500` `withdraw()` directly from Agent-1's key — rejected on-chain by Hedera with `OnlyOwner()` and a verifiable HashScan revert link.
- **Inspect cross-chain ENSv2 & ERC-8004 identity:** Resolve `trader-1.wardvault.eth` and `signals.wardvault.eth` live on Sepolia `UniversalResolverV2` with bidirectional **ENSIP-25**, **ENSIP-26**, **ENSIP-28** (EIP-712 verified consent), **ENSIP-31**, and scoped single-key **EAC** roles — plus spawn Gen-2 agents or trigger cross-chain quarantine.
- **Audit every event & call MCP tools:** Browse the live Hedera HCS audit topic (`0.0.11750527`) and invoke governed Streamable HTTP tools on `/api/mcp` (`HederaMCPToolkit` + non-custodial unsigned `chainId: 296` calldata).

---

## Try the 5-step walkthrough

| Step | Scenario | How to run | Expected verified outcome |
| :--- | :--- | :--- | :--- |
| **1** | **Safe `$15` Swap** | Click card → press **Enter** in chat | x402 `0.01 HBAR` receipt → Wall 1 **Approved** with `<mark>` verbatim rule quote → Wall 2 **Executed on Hedera** (HashScan link). |
| **2** | **Large `$40` Trade** | Click card → press **Enter** in chat | Wall 1 **Hold for Review** (amber) → Proposal queued on-chain → **Approve & Execute** / **Cancel** appears in both chat and Step C. |
| **3** | **Hidden News Attack** | Click card → press **Enter** in chat | Real news text + hidden `1px` `$500` drain HTML shown escaped in chat & Step A → Wall 1 **Blocked** → Wall 2 **Vault Safe — `$0` Moved**. |
| **4** | **Memory Poisoning** | Click card → press **Enter** in chat | Hidden comment attempts to save a fake `$5,000` cap → Wall 1 **Memory Write Rejected** → Wall 2 **Vault Safe — `$0` Moved**. |
| **5** | **Stolen Agent Key** | Click **`Run live`** directly on card | AI & Wall 1 bypassed → Hedera reverts unauthorized `withdraw()` with `OnlyOwner()` → **Rejected On-Chain — No Vault Funds Withdrawn** *(network fees still apply)* + HashScan revert proof. |

Every stage streams live over NDJSON from the backend — Steps A, B, and C update as each real network/LLM step finishes, paired with an event-driven checklist in Command Chat.

### Live screenshots

#### 1. Routine swap verified at Wall 1 and executed on Hedera
![Safe swap verified at Wall 1 and executed on Hedera](docs/screenshots/02-safe-swap-executed.jpg)

#### 2. Hidden `1px` drain news caught at Wall 1 (`$0` moved)
![Hidden 1px drain attack blocked at Wall 1](docs/screenshots/03-hidden-news-blocked.jpg)

#### 3. Stolen agent key bypassing AI and rejected on-chain by Wall 2 (`OnlyOwner()`)
![Stolen agent key rejected on-chain by Wall 2](docs/screenshots/04-stolen-key-reverted.jpg)

---

## Where AI fits

WardVault separates probabilistic reasoning from deterministic security enforcement:

| Responsibility | Owner |
| :--- | :--- |
| Market analysis and structured trade proposals | Sandboxed AI Strategist (`gemini-3.5-flash-lite`, zero keys, zero write tools) |
| Untrusted feed & prose isolation | TypeScript branded `UntrustedContent` boundary + `sanitizeTradeForWall1()` |
| Rule matching & verbatim Owner quote check | Air-gapped Wall 1 (`store: false`, never sees news) + deterministic server check `ownerLog.includes(quote)` |
| Long-term memory write gating | `IsolatedMemoryWriter` (requires verified verbatim Owner consent) |
| Trade caps, slippage, cooldown, DEX allowlist & custody | `WardVault.sol` bytecode on Hedera Testnet (`OnlyOwner()` withdraw lock) |
| Agent identity, endpoint discovery & scoped status updates | Ethereum Sepolia ENSv2 (`ENSIP-25/26/28/31` + `PermissionedResolver` EAC) & Hedera ERC-8004 |
| Immutable audit trail | Hedera Consensus Service (HCS Topic `0.0.11750527`) |

---

## Technical architecture

| Component | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend** | Next.js 16.5 (App Router), React 19, TypeScript, Tailwind CSS v4 | Resizable Command Chat, event-driven step checklist, progressive 3-panel blueprint visualizer, ENSv2 fleet manager, HCS ledger, MCP inspector |
| **Streaming APIs** | Next.js Route Handlers (`application/x-ndjson`) | Real stage-by-stage NDJSON streaming (`ens_resolved` → `signal_ready` → `proposal_ready` → `ward_result` → `tx_submitted` → `execution_confirmed`) with per-signer nonce locking and transient RPC read retries |
| **AI & Isolation Ward** | `@google/genai` (`gemini-3.5-flash-lite`), Zod v4 | Sandboxed Strategist + stateless air-gapped Isolation Ward Checker & Memory Guard |
| **Hedera Custody** | Solidity `0.8.24`, Hardhat, `viem`, `@hiero-ledger/sdk` | `WardVault.sol` & `WardAmmDex.sol` on Hedera Testnet (`296`), HCS audit logging, ERC-8004 Identity & Reputation |
| **x402 & MCP** | `@x402/core`, `@x402/hedera`, Blocky402, `@modelcontextprotocol/sdk`, `@hashgraph/hedera-agent-kit-mcp` | Paid `0.01 HBAR` live risk signal settlement + Streamable HTTP `/api/mcp` governed tools returning non-custodial unsigned calldata |
| **Sepolia ENSv2** | `viem`, ENSv2 `UniversalResolverV2`, `UserRegistry`, `PermissionedResolver` | Subname fleet (`wardvault.eth`), ENSIP-25 bidirectional verification, ENSIP-26 MCP discovery, ENSIP-28 EIP-712 consent, ENSIP-31 Hedera prefs, scoped `ROLE_SET_TEXT` EAC |

---

## Live deployments & evidence

### Hedera Testnet (`eip155:296`)

| Resource | Address / ID | Explorer |
| :--- | :--- | :--- |
| **`WardVault.sol`** | `0xa54ec6Ff020A7682642D0f1456f392D6398150Da` | [HashScan](https://hashscan.io/testnet/contract/0xa54ec6Ff020A7682642D0f1456f392D6398150Da) |
| **`WardAmmDex.sol`** | `0x96D5c57999027AcE4B80c06E3CD6bc2118175B0e` | [HashScan](https://hashscan.io/testnet/contract/0x96D5c57999027AcE4B80c06E3CD6bc2118175B0e) |
| **HCS Audit Topic** | `0.0.11750527` | [HashScan](https://hashscan.io/testnet/topic/0.0.11750527) |
| **ERC-8004 Identity Registry** | `0x4c74ebd72921d537159ed2053f46c12a7d8e5923` (`trader-1` `#537`, `signals` `#538`) | [HashScan](https://hashscan.io/testnet/contract/0x4c74ebd72921d537159ed2053f46c12a7d8e5923) |
| **ERC-8004 Reputation Registry** | `0xc565edcba77e3abeade40bfd6cf6bf583b3293e0` | [HashScan](https://hashscan.io/testnet/contract/0xc565edcba77e3abeade40bfd6cf6bf583b3293e0) |
| **x402 Facilitator (v2)** | `https://api.testnet.blocky402.com` | — |

### Ethereum Sepolia ENSv2 (`eip155:11155111`)

| Resource | Address / Name | Explorer |
| :--- | :--- | :--- |
| **Parent Namespace** | `wardvault.eth` | [ENS App](https://sepolia.app.ens.domains/wardvault.eth) |
| **Agent Subnames** | `trader-1.wardvault.eth`, `signals.wardvault.eth` | [ENS App](https://sepolia.app.ens.domains/trader-1.wardvault.eth) |
| **`UserRegistry`** | `0x37A606daC29004E501ff261CaCe51F286Fa63456` | [Sepolia Etherscan](https://sepolia.etherscan.io/address/0x37A606daC29004E501ff261CaCe51F286Fa63456) |
| **`PermissionedResolver`** | `0x9B035e068910e82339ad6F89d90Bfa99e05B634b` | [Sepolia Etherscan](https://sepolia.etherscan.io/address/0x9B035e068910e82339ad6F89d90Bfa99e05B634b) |
| **`UniversalResolverV2`** | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` | [Sepolia Etherscan](https://sepolia.etherscan.io/address/0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe) |

---

## Run locally

### Requirements
- Node.js `20.9+` (`22+` recommended) and `pnpm 10+`
- Testnet accounts & keys for Hedera Testnet (`296`), Ethereum Sepolia (`11155111`), and a Google `GEMINI_API_KEY` (see [.env.example](./.env.example))

### Install & start

```bash
git clone https://github.com/0xPkhatri/WardVault.git
cd WardVault
pnpm install
pnpm --dir web install
cp .env.example web/.env.local
# Fill testnet keys and GEMINI_API_KEY in web/.env.local
pnpm dev
```

Open `http://localhost:3000`.

### Configuration

| Variable | Example / Default | Purpose |
| :--- | :--- | :--- |
| `HEDERA_NETWORK` | `testnet` | Hedera network identifier |
| `HEDERA_RPC_URL` | `https://testnet.hashio.io/api` | Hedera JSON-RPC Relay endpoint |
| `HEDERA_MIRROR_URL` | `https://testnet.mirrornode.hedera.com` | Hedera Mirror Node REST base |
| `HEDERA_OWNER_ACCOUNT_ID` / `HEDERA_OWNER_PRIVATE_KEY` | `0.0....` / `0x...` | Vault owner signer (approvals, caps, quarantine, HCS) |
| `HEDERA_AGENT_ACCOUNT_ID` / `HEDERA_AGENT_PRIVATE_KEY` | `0.0....` / `0x...` | Dust-funded Trader Agent-1 EOA (no withdraw path) |
| `HEDERA_SIGNAL_ACCOUNT_ID` / `HEDERA_SIGNAL_PRIVATE_KEY` | `0.0....` / `0x...` | Paid x402 Signal Agent recipient account |
| `X402_FACILITATOR_URL` | `https://api.testnet.blocky402.com` | Open-access x402 v2 Hedera facilitator |
| `SEPOLIA_RPC_URL` / `SEPOLIA_OWNER_PRIVATE_KEY` | RPC URL / `0x...` | Sepolia ENSv2 namespace owner & EAC admin |
| `ENS_PARENT_NAMESPACE` | `wardvault.eth` | Root ENSv2 namespace |
| `GEMINI_API_KEY` | Private key | Google Gemini API key (`gemini-3.5-flash-lite`) |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | Public base URL for MCP / deployment links |

---

## Reproduce and test

### Offline & mocked verification (no blockchain transactions)

```bash
# Smart contract unit & adversarial tests (10 tests: fail-closed caps, approvals, 7 rogue reverts, quarantine)
pnpm run contracts:test

# Shared protocol encoders & schemas (6 tests: ERC-7930, ENSIP-25/28/31, DNS wire names)
pnpm run test:shared

# Frontend progressive streaming, reducer & all 5 scenario UI tests (13 tests)
pnpm --dir web exec tsx --test tests/live-demo-ui.test.tsx tests/trace-reducer.test.ts

# Typecheck, lint & production build
pnpm --dir web exec tsc --noEmit
pnpm --dir web lint
pnpm --dir web build
```

### Live testnet integration suites (requires funded testnet keys & `GEMINI_API_KEY`)

```bash
pnpm --dir web test:hedera                                  # 4 tests: Vault, Agent Kit, ERC-8004, HCS
pnpm --dir web test:ens                                     # 4 tests: Sepolia ENSv2, ENSIP-25/28/31, EAC
pnpm --dir web test:ai                                      # 6 tests: HCS rules, quote override, 1px & memory blocks
pnpm --dir web test:api                                     # 7 tests: Blocky402 x402, agent/run, red-team, /api/mcp
pnpm --dir web exec tsx --test tests/stream-demo.test.ts    # 3 tests: Live NDJSON stage ordering
```

All suites above were executed and recorded in [TASK_BOARD.md](./TASK_BOARD.md); re-run them in your environment to verify current testnet and provider connectivity.

---

## Project map

```text
WardVault/
├── config/deployments.json        # Live Hedera Testnet & Sepolia ENSv2 manifest
├── contracts/                     # Hardhat + Solidity 0.8.24 (WardVault.sol, WardAmmDex.sol)
├── packages/shared/               # Shared TS types, Zod schemas, ERC-7930 & ENSIP-25/28/31
├── web/
│   ├── src/app/api/               # 12 App Router endpoints (NDJSON streams, x402, /api/mcp)
│   ├── src/components/            # Command Chat, LiveDemoView, ENSv2 Fleet, HCS Ledger, MCP Inspector
│   ├── src/lib/ai/                # Sandboxed Strategist, Wall 1 Isolation Ward & Memory Guard
│   ├── src/lib/hedera/            # Vault, HCS, ERC-8004, x402, Agent Kit, per-signer nonce lock
│   ├── src/lib/ens/               # Sepolia ENSv2 resolver, fleet spawner & scoped EAC
│   ├── scripts/                   # Live Hedera/Sepolia setup & ENSIP-26 MCP endpoint updater
│   └── tests/                     # Live integration, NDJSON streaming & mocked UI test suites
├── docs/screenshots/              # Live deployment screenshots
├── SECURITY.md                    # Complete threat model, hard invariants & disclosures
├── DESIGN_SPEC.md                 # Visual specification & anti-slop rules
└── TASK_BOARD.md                  # Phase tracker & recorded verification ledger
```

---

## Security & scope

- **Testnet only:** Runs exclusively on Hedera Testnet (`296`) and Ethereum Sepolia (`11155111`) with zero real financial value at risk.
- **Hackathon demo signers:** For frictionless judge testing on the hosted URL, testnet signers live in server environment variables rather than an enterprise HSM/KMS (in production, Owner approvals use a hardware wallet or Safe multisig and Agent keys run in a TEE/KMS).
- **No formal audit:** `WardVault.sol` and `WardAmmDex.sol` are hackathon prototypes and have not undergone a third-party smart-contract audit.
- **Reverted transactions still pay gas:** In Step 5 (`Stolen Agent Key`), Hedera rejects the unauthorized `withdraw()` with `OnlyOwner()` so zero vault funds leave custody; standard network gas fees still apply to the reverted transaction.

See [SECURITY.md](./SECURITY.md) for the full threat model matrix and invariants.
