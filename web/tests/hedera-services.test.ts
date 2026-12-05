import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import {
  createWardHederaAgentKit,
  loadDeployments,
  readErc8004Agent,
  readErc8004Reputation,
  readHcsAuditEntries,
  readVaultStateSnapshot,
} from "../src/lib/hedera";

// Load local gitignored .env.local for integration tests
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

test("WardVault live Hedera Testnet state snapshot reads cleanly", async () => {
  const snap = await readVaultStateSnapshot();
  assert.equal(snap.vaultAddress.toLowerCase(), "0xa54ec6ff020a7682642d0f1456f392d6398150da");
  assert.equal(snap.limits.maxTradeUsd, 50);
  assert.equal(snap.limits.autoApproveUsd, 25);
  assert.equal(snap.limits.paused, false);
  assert.ok(snap.agents.length >= 1, "Expected Agent-1 registered on WardVault");
  assert.equal(snap.agents[0].status, "ACTIVE");
});

test("Hedera Agent Kit v4 initializes modular plugins in RETURN_BYTES mode and queries live Mirror Node", async () => {
  const kit = createWardHederaAgentKit({
    role: "agent",
    mode: AgentMode.RETURN_BYTES,
    includeWriteConsensus: true,
  });
  try {
    const methods = kit.listTools().map((t) => t.method);
    assert.ok(methods.includes("get_hbar_balance_query_tool"));
    assert.ok(methods.includes("get_topic_messages_query_tool"));
    assert.ok(methods.includes("submit_topic_message_tool"));

    const raw = await kit.runTool("get_hbar_balance_query_tool", {
      accountId: process.env.HEDERA_OWNER_ACCOUNT_ID,
    });
    const parsed = JSON.parse(raw);
    assert.ok(parsed, "Expected Mirror Node HBAR balance response from Hedera Agent Kit");
  } finally {
    kit.close();
  }
});

test("Hedera Testnet ERC-8004 Identity & Reputation registries return live registered agents", async () => {
  const deployments = loadDeployments();
  const traderId = deployments.hederaTestnet.wardVault.trader1AgentId;
  const signalsId = deployments.hederaTestnet.wardVault.signalsAgentId;
  assert.ok(traderId, "Expected trader1AgentId in config/deployments.json");
  assert.ok(signalsId, "Expected signalsAgentId in config/deployments.json");

  const trader = await readErc8004Agent(BigInt(traderId));
  const signals = await readErc8004Agent(BigInt(signalsId));

  assert.equal(trader.owner.toLowerCase(), "0x014f9ca762a9ccee63bdcc58226d047b3700d797");
  assert.equal(signals.owner.toLowerCase(), "0x24993c60abbdbe9734f10d0f52b45440994e08f8");
  assert.ok(trader.tokenUri.startsWith("data:application/json;base64,"));

  const rep = await readErc8004Reputation(BigInt(signalsId));
  assert.ok(rep.count >= 1, "Expected >=1 live ERC-8004 feedback entry for signals agent");
  assert.ok(rep.averageScore >= 90, `Expected high score, got ${rep.averageScore}`);
});

test("HCS Mirror Node reader queries Hedera Testnet Mirror Node cleanly", async () => {
  const deployments = loadDeployments();
  const topicId = deployments.hederaTestnet.wardVault.hcsAuditTopicId || "0.0.7130683";
  const res = await readHcsAuditEntries(5, topicId);
  assert.equal(res.topicId, topicId);
  assert.ok(res.mirrorBaseUrl.includes("testnet.mirrornode.hedera.com"));
  assert.ok(Array.isArray(res.entries));
});
