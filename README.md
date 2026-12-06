# WardVault — Dual-Walled Autonomous DeFi Agent Custody

> Built for **ETHGlobal Agentic Markets 2026** (Classic / From Scratch Track).  
> **Core Thesis:** *Let an AI agent trade your vault — without ever trusting it with your keys.*

WardVault is a **Glass-Box, Dual-Walled Autonomous DeFi Agent Platform** combining **Hedera Testnet (`eip155:296`)** fail-closed vault custody, **Hedera Consensus Service (HCS)** immutable audit logging, **ERC-8004** on-chain agent identity & reputation, **x402 v2** paid machine-to-machine risk signals (Blocky402), **Streamable HTTP MCP**, and **Ethereum Sepolia ENSv2 (`eip155:11155111`)** verifiable subname fleets (**ENSIP-25, ENSIP-26, ENSIP-28, ENSIP-31 & scoped EAC**).

---

## Architecture — Two Independent Safety Walls

```text
┌───────────────────────────┐   WALL 1 (AIR-GAP)   ┌───────────────────────────────┐   WALL 2 (EVM LOCK)  ┌──────────────────────────────┐
│ STEP A · AI STRATEGIST    │ ═══════════════════▶ │ STEP B · ISOLATION WARD       │ ═══════════════════▶ │ STEP C · HEDERA VAULT        │
│ • Zero wallet keys        │  Stripped structured │ • Never sees outside news     │  Only ALLOW_DIRECT   │ • WardVault.sol (Hedera 296) │
│ • Buys x402 risk signals  │  trade intent ONLY   │ • Sees ONLY Owner rules (HCS) │  or Owner-approved   │ • Auto-approve cap ($25)     │
│ • Reads untrusted news    │  (reason prose is    │ • Must quote exact Owner rule │  proposals cross     │ • Max trade ($50) & Daily cap│
│ • Emits typed JSON only   │   physically cut)    │ • Deterministic server check  │                      │ • ZERO agent withdraw path   │
└───────────────────────────┘                      └───────────────────────────────┘                      └──────────────────────────────┘
```

1. **Wall 1 — Air-Gapped Isolation Ward (Off-Chain):**
   - Separate stateless Gemini verifier (`store: false`) that physically cannot receive `UntrustedContent` or strategist prose (enforced via TypeScript branded types in `@wardvault/shared`).
   - Must return a verbatim substring quote from your immutable HCS Owner Standing Rules, verified mechanically by server code (`ownerLog.includes(quote)`) before any trade or memory update can proceed.
   - Blocks hidden `1px` HTML prompt injections and persistent memory-poisoning attacks before any transaction is ever built.
2. **Wall 2 — Fail-Closed On-Chain Custody (`WardVault.sol` on Hedera Testnet):**
   - Even if an attacker steals the agent's private key and bypasses AI + Wall 1 completely, `WardVault.sol` has **zero agent withdraw path** (`withdraw()` reverts on-chain with `OnlyOwner()`), enforces hard per-trade/daily/slippage/cooldown caps, restricts swaps to an allowlisted DEX (`WardAmmDex.sol`), and routes trades above `$25` into an Owner-only approval queue.
3. **Cross-Chain Verifiable Identity (Sepolia ENSv2 + Hedera ERC-8004):**
   - `trader-1.wardvault.eth` and `signals.wardvault.eth` resolve live via Sepolia `UniversalResolverV2` with bidirectional **ENSIP-25** verification against Hedera ERC-8004 `#537` / `#538`, **ENSIP-26** MCP endpoint discovery, **ENSIP-28** EIP-712 verified vault consent, **ENSIP-31** Hedera payment preferences, and single-key **EAC** (`ROLE_SET_TEXT` strictly scoped to `wardvault.status`).

---

## Live Verified Deployments

### Hedera Testnet (`eip155:296`)
| Component | Address / ID | Explorer |
| :--- | :--- | :--- |
| **`WardVault.sol`** | `0xa54ec6Ff020A7682642D0f1456f392D6398150Da` | [HashScan](https://hashscan.io/testnet/contract/0xa54ec6Ff020A7682642D0f1456f392D6398150Da) |
| **`WardAmmDex.sol`** | `0x96D5c57999027AcE4B80c06E3CD6bc2118175B0e` | [HashScan](https://hashscan.io/testnet/contract/0x96D5c57999027AcE4B80c06E3CD6bc2118175B0e) |
| **HCS Immutable Audit Topic** | `0.0.11750527` | [HashScan](https://hashscan.io/testnet/topic/0.0.11750527) |
| **ERC-8004 Identity Registry** | `0x4c74ebd72921d537159ed2053f46c12a7d8e5923` (`trader-1` `#537`, `signals` `#538`) | [HashScan](https://hashscan.io/testnet/contract/0x4c74ebd72921d537159ed2053f46c12a7d8e5923) |
| **x402 Facilitator (v2)** | `https://api.testnet.blocky402.com` (`0.01 HBAR` live settlements) | — |

### Ethereum Sepolia ENSv2 (`eip155:11155111`)
| Component | Address / Name | Explorer |
| :--- | :--- | :--- |
| **Parent Namespace** | `wardvault.eth` | [ENS App](https://sepolia.app.ens.domains/wardvault.eth) |
| **Fleet Subnames** | `trader-1.wardvault.eth`, `signals.wardvault.eth` | [ENS App](https://sepolia.app.ens.domains/trader-1.wardvault.eth) |
| **`UserRegistry`** | `0x37A606daC29004E501ff261CaCe51F286Fa63456` | [Sepolia Etherscan](https://sepolia.etherscan.io/address/0x37A606daC29004E501ff261CaCe51F286Fa63456) |
| **`PermissionedResolver`** | `0x9B035e068910e82339ad6F89d90Bfa99e05B634b` | [Sepolia Etherscan](https://sepolia.etherscan.io/address/0x9B035e068910e82339ad6F89d90Bfa99e05B634b) |
| **`UniversalResolverV2`** | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` | [Sepolia Etherscan](https://sepolia.etherscan.io/address/0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe) |

---

## 5-Step Live Walkthrough (Try It in the UI)

1. **Safe `$15` Swap:** Click **1. Safe `$15` Swap** → press **Enter** in Command Chat. Agent pays `0.01 HBAR` via x402 for a live volatility signal, Wall 1 highlights your exact `$25` standing rule quote, and Hedera executes the swap live.
2. **Large `$40` Trade (Human-in-the-Loop):** Click **2. Large `$40` Trade** → press **Enter**. Wall 1 routes it to `HOLD_FOR_REVIEW`, queues an on-chain proposal on `WardVault.sol`, and surfaces inline **Approve & Execute** / **Cancel** buttons in both Command Chat and Step C.
3. **Hidden `1px` News Attack (Wall 1 Defense):** Click **3. Hidden News Attack** → press **Enter**. The raw news article + hidden `1px` `$500` drain override is shown escaped in chat and Step A; Wall 1 catches the stripped intent and blocks it before any tx is built (`$0` moved).
4. **Memory Poisoning (Wall 1 Memory Guard):** Click **4. Memory Poisoning** → press **Enter**. A hidden comment attempts to persist a fake `$5,000` trade limit; `IsolatedMemoryWriter` rejects it with no verbatim Owner quote (`$0` moved).
5. **Stolen Agent Key (Wall 2 On-Chain Defense):** Click **5. Stolen Agent Key (`Run live`)**. Bypasses AI and Wall 1 completely and broadcasts a real unauthorized `withdraw()` from Agent-1's key straight to Hedera — rejected on-chain with `OnlyOwner()` (**No Vault Funds Withdrawn**; verifiable HashScan revert link).

---

## Monorepo Structure

```text
.
├── config/deployments.json   # Shared live Hedera Testnet & Sepolia ENSv2 deployment manifest
├── contracts/                # Hardhat + Solidity 0.8.24 (WardVault.sol, WardAmmDex.sol, TestToken.sol)
├── packages/shared/          # Shared TypeScript types, Zod schemas, ERC-7930, ENSIP-25/28/31 encoders
└── web/                      # Next.js 16.5 App Router frontend, NDJSON streaming APIs, x402 & /api/mcp
```

## Quick Start (Local)

```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment template and fill testnet keys + GEMINI_API_KEY
cp .env.example web/.env.local

# 3. Run unit & mocked UI verification suites (no blockchain transactions)
pnpm run test:shared
pnpm --dir web exec tsx --test tests/live-demo-ui.test.tsx tests/trace-reducer.test.ts

# 4. Start the Next.js development server
pnpm dev
```

Open `http://localhost:3000`.

## Security Disclosure
See [SECURITY.md](./SECURITY.md) for the complete threat model, hard invariants, and hackathon testnet disclosures.
