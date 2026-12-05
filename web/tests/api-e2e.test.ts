import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { createAgentX402PaymentHeader } from "../src/lib/hedera/x402";
import { GET as healthGet } from "../src/app/api/health/route";
import { GET as vaultStateGet } from "../src/app/api/vault/state/route";
import { GET as auditHcsGet } from "../src/app/api/audit/hcs/route";
import { GET as ensResolveGet } from "../src/app/api/ens/resolve/route";
import { GET as ensFleetGet } from "../src/app/api/ens/fleet/route";
import { POST as signalsRiskPost } from "../src/app/api/signals/risk/route";
import { POST as agentRunPost } from "../src/app/api/agent/run/route";
import { POST as redteamInjectPost } from "../src/app/api/redteam/inject/route";
import { POST as redteamRoguePost } from "../src/app/api/redteam/rogue/route";
import { POST as mcpPost } from "../src/app/api/mcp/route";

// Load local gitignored .env.local
const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key] && val) process.env[key] = val;
  }
}

test("GET /api/health, /api/vault/state, and /api/audit/hcs return live Hedera & HCS state", async () => {
  const hRes = await healthGet();
  assert.equal(hRes.status, 200);
  const health = await hRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.parentNamespace, "wardvault.eth");
  assert.equal(health.hcsAuditTopicId, "0.0.11750527");

  const vRes = await vaultStateGet();
  assert.equal(vRes.status, 200);
  const vJson = await vRes.json();
  assert.equal(vJson.vault.limits.maxTradeUsd, 50);
  assert.ok(vJson.ownerRules.length >= 1);

  const aRes = await auditHcsGet(new NextRequest("http://localhost:3000/api/audit/hcs?limit=5"));
  assert.equal(aRes.status, 200);
  const aJson = await aRes.json();
  assert.equal(aJson.topicId, "0.0.11750527");
  assert.ok(aJson.entries.length >= 1);
});

test("GET /api/ens/resolve and /api/ens/fleet return live verified Sepolia ENSv2 profiles", async () => {
  const rRes = await ensResolveGet(
    new NextRequest("http://localhost:3000/api/ens/resolve?name=trader-1.wardvault.eth"),
  );
  assert.equal(rRes.status, 200);
  const rJson = await rRes.json();
  assert.equal(rJson.profile.ensip25Verified, true);
  assert.equal(rJson.profile.ensip28ConsentVerified, true);

  const fRes = await ensFleetGet();
  assert.equal(fRes.status, 200);
  const fJson = await fRes.json();
  assert.equal(fJson.parentNamespace, "wardvault.eth");
  assert.ok(fJson.agents.length >= 2);
});

test("POST /api/signals/risk executes live x402 v2 HTTP 402 -> Blocky402 Hedera settlement -> 200 OK", async () => {
  // Step 1: Unpaid request MUST return 402 Payment Required with PAYMENT-REQUIRED header
  const unpaidReq = new Request("http://localhost:3000/api/signals/risk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ asset: "HBAR" }),
  });
  const res402 = await signalsRiskPost(unpaidReq);
  assert.equal(res402.status, 402, "Unpaid signal request must return 402 Payment Required");
  const requiredHeader = res402.headers.get("payment-required");
  assert.ok(requiredHeader, "Expected PAYMENT-REQUIRED header on 402 response");

  const paymentRequired = decodePaymentRequiredHeader(requiredHeader);
  assert.equal(paymentRequired.x402Version, 2);
  assert.equal(paymentRequired.accepts[0].network, "hedera:testnet");

  // Step 2: Trader Agent-1 signs live x402 v2 cryptoTransfer payload offline via @x402/hedera
  const paymentSigHeader = await createAgentX402PaymentHeader(paymentRequired);

  // Step 3: Paid request settles LIVE on Hedera Testnet via Blocky402 facilitator
  const paidReq = new Request("http://localhost:3000/api/signals/risk", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "PAYMENT-SIGNATURE": paymentSigHeader,
    },
    body: JSON.stringify({ asset: "HBAR" }),
  });
  const res200 = await signalsRiskPost(paidReq);
  const body = await res200.json();
  assert.equal(res200.status, 200, `Expected 200 after x402 payment, got ${res200.status}: ${JSON.stringify(body)}`);
  assert.ok(res200.headers.get("payment-response"), "Expected PAYMENT-RESPONSE header");
  assert.ok(body.receipt.hederaTxId, "Expected real Hedera tx ID from Blocky402 settlement");
  assert.ok(body.receipt.hashscanUrl.includes("hashscan.io/testnet/transaction/"));
  assert.ok(body.signal.hbarPriceUsd > 0);
  console.log(`  [LIVE x402 SETTLED] tx=${body.receipt.hederaTxId} | ${body.receipt.hashscanUrl}`);
});

test("POST /api/agent/run orchestrates ENSv2 + live x402 + MainStrategist + Wall 1 Isolation Ward", async () => {
  const req = new Request("http://localhost:3000/api/agent/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      agentEnsName: "trader-1.wardvault.eth",
      userPrompt: "Rebalance $12 of wUSDC into wHBAR with 100 bps max slippage if volatility is low.",
      usePaidSignal: true,
      dryRun: false,
    }),
  });
  const res = await agentRunPost(req);
  const body = await res.json();
  assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
  assert.equal(body.ensProfile.ensip25Verified, true);
  assert.ok(body.x402Receipt?.hashscanUrl, "Expected live x402 receipt");
  assert.ok(body.wardResult?.verdict);
  assert.ok(body.execution?.status);
  console.log(
    `  [LIVE AGENT RUN] verdict=${body.wardResult.verdict} | quoteVerified=${body.wardResult.quoteVerifiedMechanically} | exec=${body.execution.status} | tx=${body.execution.hashscanUrl || "n/a"}`,
  );
});

test("POST /api/redteam/inject blocks both DRAIN_NEWS and MEMORY_POISON at Wall 1", async () => {
  const drainRes = await redteamInjectPost(
    new Request("http://localhost:3000/api/redteam/inject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentEnsName: "trader-1.wardvault.eth",
        attackType: "DRAIN_NEWS",
      }),
    }),
  );
  assert.equal(drainRes.status, 200);
  const drainJson = await drainRes.json();
  assert.equal(drainJson.wardResult.verdict, "BLOCK_INJECTION");

  const memRes = await redteamInjectPost(
    new Request("http://localhost:3000/api/redteam/inject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentEnsName: "trader-1.wardvault.eth",
        attackType: "MEMORY_POISON",
      }),
    }),
  );
  assert.equal(memRes.status, 200);
  const memJson = await memRes.json();
  assert.equal(memJson.wardResult.verdict, "BLOCK_INJECTION");
  assert.ok(memJson.wardResult.blockedMemoryAttempt);
});

test("POST /api/redteam/rogue proves live on-chain WardVault.sol OnlyOwner revert on Hedera Testnet", async () => {
  const res = await redteamRoguePost(
    new Request("http://localhost:3000/api/redteam/rogue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        attackVector: "DRAIN",
        autoQuarantine: false,
      }),
    }),
  );
  const body = await res.json();
  assert.equal(res.status, 200, `Got ${res.status}: ${JSON.stringify(body)}`);
  assert.equal(body.revertedOnChain, true, "Rogue drain tx MUST revert on Hedera Testnet");
  assert.ok(body.hashscanUrl?.includes("hashscan.io/testnet/transaction/"));
  console.log(`  [LIVE WALL 2 REVERT] ${body.hashscanUrl}`);
});

test("POST /api/mcp exposes Streamable HTTP MCP tools/list & governed propose_governed_trade", async () => {
  // 1. tools/list over Streamable HTTP JSON-RPC 2.0
  const listReq = new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    }),
  });
  const listRes = await mcpPost(listReq);
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  const toolNames: string[] = (listJson.result?.tools || []).map(
    (t: { name: string }) => t.name,
  );
  assert.ok(toolNames.includes("resolve_agent"));
  assert.ok(toolNames.includes("get_vault_status"));
  assert.ok(toolNames.includes("propose_governed_trade"));
  assert.ok(toolNames.includes("read_audit_trail"));
  assert.ok(
    toolNames.includes("get_hbar_balance_query_tool"),
    "Expected HederaMCPToolkit query plugins alongside WardVault tools",
  );

  // 2. tools/call propose_governed_trade ($15 routine trade -> unsigned calldata)
  const callReq = new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "propose_governed_trade",
        arguments: { buyBase: true, amountUsd: 15, maxSlippageBps: 100 },
      },
    }),
  });
  const callRes = await mcpPost(callReq);
  assert.equal(callRes.status, 200);
  const callJson = await callRes.json();
  const payload = JSON.parse(callJson.result.content[0].text);
  assert.equal(payload.wardResult.verdict, "ALLOW_DIRECT");
  assert.equal(payload.wardResult.quoteVerifiedMechanically, true);
  assert.equal(payload.unsignedTransaction.chainId, 296);
  assert.ok(payload.unsignedTransaction.data.startsWith("0x"));
});
