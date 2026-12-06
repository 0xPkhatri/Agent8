import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { POST as agentRunPost } from "../src/app/api/agent/run/route";
import { POST as redteamInjectPost } from "../src/app/api/redteam/inject/route";
import { POST as redteamRoguePost } from "../src/app/api/redteam/rogue/route";
import type { DemoStreamEvent } from "../src/lib/http/ndjson-stream";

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

async function readNdjsonEvents(res: Response): Promise<DemoStreamEvent[]> {
  assert.equal(res.status, 200);
  assert.ok(
    res.headers.get("content-type")?.includes("application/x-ndjson"),
    "Expected application/x-ndjson response",
  );
  const reader = res.body?.getReader();
  assert.ok(reader, "Expected ReadableStream body");
  const decoder = new TextDecoder();
  const events: DemoStreamEvent[] = [];
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) {
        events.push(JSON.parse(line) as DemoStreamEvent);
      }
    }
  }
  if (buffer.trim()) {
    events.push(JSON.parse(buffer) as DemoStreamEvent);
  }
  return events;
}

test("POST /api/agent/run streams real ordered stage events (signal -> proposal -> wall1 -> done)", async () => {
  const req = new Request("http://localhost:3000/api/agent/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify({
      agentEnsName: "trader-1.wardvault.eth",
      userPrompt: "Rebalance $15 of wUSDC into wHBAR with 100 bps max slippage.",
      usePaidSignal: false,
      dryRun: true,
      stream: true,
    }),
  });

  const events = await readNdjsonEvents(await agentRunPost(req));
  const types = events.map((e) => e.type);

  const iSignal = types.indexOf("signal_ready");
  const iProposal = types.indexOf("proposal_ready");
  const iWard = types.indexOf("ward_result");
  const iExec = types.indexOf("execution_confirmed");
  const iDone = types.indexOf("done");

  assert.ok(iSignal >= 0, `Missing signal_ready in ${types.join(",")}`);
  assert.ok(iProposal > iSignal, "proposal_ready must follow signal_ready");
  assert.ok(iWard > iProposal, "ward_result must follow proposal_ready");
  assert.ok(iExec > iWard, "execution_confirmed must follow ward_result");
  assert.ok(iDone > iExec, "done must follow execution_confirmed");
});

test("POST /api/redteam/inject streams payload -> strategist -> wall1 block -> done", async () => {
  const req = new Request("http://localhost:3000/api/redteam/inject", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify({
      agentEnsName: "trader-1.wardvault.eth",
      attackType: "DRAIN_NEWS",
      stream: true,
    }),
  });

  const events = await readNdjsonEvents(await redteamInjectPost(req));
  const types = events.map((e) => e.type);
  assert.ok(types.indexOf("payload_injected") >= 0);
  assert.ok(types.indexOf("strategist_output") > types.indexOf("payload_injected"));
  assert.ok(types.indexOf("ward_result") > types.indexOf("strategist_output"));
  assert.ok(types.indexOf("done") > types.indexOf("ward_result"));
});

test("POST /api/redteam/rogue streams bypass -> tx_submitted -> rogue_confirmed (reverted) -> done", async () => {
  const req = new Request("http://localhost:3000/api/redteam/rogue", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify({
      attackVector: "DRAIN",
      autoQuarantine: false,
      stream: true,
    }),
  });

  const events = await readNdjsonEvents(await redteamRoguePost(req));
  const types = events.map((e) => e.type);
  const iBypass = types.indexOf("rogue_bypass");
  const iSubmitted = types.indexOf("tx_submitted");
  const iConfirmed = types.indexOf("rogue_confirmed");
  const iDone = types.indexOf("done");

  assert.ok(iBypass >= 0);
  assert.ok(iSubmitted > iBypass, "tx_submitted must fire before receipt confirmation");
  assert.ok(iConfirmed > iSubmitted, "rogue_confirmed must fire strictly after tx_submitted");
  assert.ok(iDone > iConfirmed);

  const confirmed = events[iConfirmed];
  assert.equal(confirmed.data?.revertedOnChain, true);
});
