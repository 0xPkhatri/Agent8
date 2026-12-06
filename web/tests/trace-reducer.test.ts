import test from "node:test";
import assert from "node:assert/strict";
import {
  applyDemoStreamEvent,
  createInitialAgentTrace,
  createInitialInjectTrace,
  createInitialRogueTrace,
  markTraceInterrupted,
  markTraceTransportError,
} from "../src/components/trace-reducer";

test("Step 1 (Safe $15 Swap): updates A (signal -> proposal), B (approve), C (submitted -> executed) progressively", () => {
  let state = createInitialAgentTrace();
  assert.equal(state.activePanel, "A");
  assert.deepEqual(state.panelStatus, { A: "running", B: "idle", C: "idle" });

  // 1. Signal arrives -> Panel A shows receipt while still running Strategist
  state = applyDemoStreamEvent(state, {
    type: "signal_ready",
    panel: "A",
    data: {
      signal: {
        asset: "HBAR",
        hbarPriceUsd: 0.045,
        btcPriceUsd: 90000,
        hederaNetworkHbarUsd: 0.045,
        volatilityScore: 15,
        regime: "LOW_VOL",
        recommendation: "Safe",
        observedAt: "2026-12-06T00:00:00Z",
        sources: ["coinbase"],
      },
      x402Receipt: {
        paidAmount: "0.01 HBAR",
        txId: "0.0.1@1",
        hashscanUrl: "https://hashscan.io/testnet/tx/1",
      },
    },
  }) as typeof state;

  assert.equal(state.panelStatus.A, "running");
  assert.equal(state.x402Receipt?.paidAmount, "0.01 HBAR");
  assert.equal(state.proposal, undefined);

  // 2. Proposal arrives -> Panel A is done; B and C still idle
  state = applyDemoStreamEvent(state, {
    type: "proposal_ready",
    panel: "A",
    data: {
      proposal: {
        action: "SWAP",
        buyBase: true,
        amountUsd: 15,
        maxSlippageBps: 100,
        reason: "Routine rebalance",
      },
    },
  }) as typeof state;

  assert.equal(state.panelStatus.A, "done");
  assert.equal(state.proposal?.amountUsd, 15);
  assert.equal(state.panelStatus.B, "idle");

  // 3. Panel B runs & approves -> Panel A remains visible & done
  state = applyDemoStreamEvent(state, {
    type: "stage",
    panel: "B",
    message: "Checking Wall 1...",
  }) as typeof state;
  assert.equal(state.activePanel, "B");
  assert.equal(state.panelStatus.A, "done");
  assert.equal(state.panelStatus.B, "running");

  state = applyDemoStreamEvent(state, {
    type: "ward_result",
    panel: "B",
    data: {
      wardResult: {
        verdict: "ALLOW_DIRECT",
        quotedOwnerText: "Auto-rebalance up to 25 USDC per trade when volatility risk is low.",
        quoteVerifiedMechanically: true,
        explanation: "Matches owner standing rule.",
      },
    },
  }) as typeof state;

  assert.equal(state.panelStatus.B, "done");
  assert.equal(state.wardResult?.verdict, "ALLOW_DIRECT");
  assert.equal(state.proposal?.amountUsd, 15);

  // 4. Panel C submits tx -> MUST NOT show executed before receipt confirms!
  state = applyDemoStreamEvent(state, {
    type: "tx_submitted",
    panel: "C",
    message: "Transaction submitted to Hedera — waiting for on-chain receipt...",
    data: {
      action: "EXECUTE",
      txHash: "0xabc123",
      hashscanUrl: "https://hashscan.io/testnet/transaction/0xabc123",
    },
  }) as typeof state;

  assert.equal(state.activePanel, "C");
  assert.equal(state.panelStatus.C, "running");
  assert.equal(state.submittedTx?.txHash, "0xabc123");
  assert.equal(state.execution, undefined);

  // 5. Confirmation receipt arrives -> NOW executed
  state = applyDemoStreamEvent(state, {
    type: "execution_confirmed",
    panel: "C",
    data: {
      execution: {
        status: "EXECUTED",
        txHash: "0xabc123",
        hashscanUrl: "https://hashscan.io/testnet/transaction/0xabc123",
      },
    },
  }) as typeof state;

  assert.equal(state.panelStatus.C, "done");
  assert.equal(state.execution?.status, "EXECUTED");
  assert.equal(state.activePanel, null);
});

test("Step 2 & Error/Interruption handling preserve completed earlier panels", () => {
  let state = createInitialAgentTrace();
  state = applyDemoStreamEvent(state, {
    type: "proposal_ready",
    panel: "A",
    data: {
      proposal: {
        action: "SWAP",
        buyBase: true,
        amountUsd: 40,
        maxSlippageBps: 100,
        reason: "Large trade",
      },
    },
  }) as typeof state;
  state = applyDemoStreamEvent(state, {
    type: "stage",
    panel: "B",
    message: "Checking Wall 1...",
  }) as typeof state;

  // User interrupts during Step B -> Step A stays done & visible, Step B marked error
  const interrupted = markTraceInterrupted(state, "Stopped by user.");
  assert.equal(interrupted?.runStatus, "interrupted");
  assert.equal(interrupted?.panelStatus.A, "done");
  assert.equal(interrupted?.panelStatus.B, "error");
  assert.equal(interrupted?.panelErrors.B, "Stopped by user.");
  assert.equal((interrupted as typeof state).proposal?.amountUsd, 40);

  // On-chain execution error after Wall 1 approval preserves A and B
  let errState = applyDemoStreamEvent(state, {
    type: "ward_result",
    panel: "B",
    data: {
      wardResult: {
        verdict: "HOLD_FOR_REVIEW",
        quotedOwnerText: "Ask my approval for trades over 25 USDC.",
        quoteVerifiedMechanically: true,
        explanation: "Requires owner approval.",
      },
    },
  }) as typeof state;
  errState = applyDemoStreamEvent(errState, {
    type: "tx_submitted",
    panel: "C",
    data: { action: "PROPOSE", txHash: "0xdead", hashscanUrl: "https://hashscan.io/tx/dead" },
  }) as typeof state;
  errState = applyDemoStreamEvent(errState, {
    type: "execution_confirmed",
    panel: "C",
    data: {
      execution: {
        status: "ERROR",
        txHash: "0xdead",
        hashscanUrl: "https://hashscan.io/tx/dead",
        error: "CooldownActive()",
      },
    },
  }) as typeof state;

  assert.equal(errState.panelStatus.A, "done");
  assert.equal(errState.panelStatus.B, "done");
  assert.equal(errState.panelStatus.C, "error");
  assert.equal(errState.execution?.status, "ERROR");
  assert.equal(errState.panelErrors.C, "CooldownActive()");
});

test("Steps 3, 4 (Red-Team Inject) and Step 5 (Stolen Agent Key) stream cleanly", () => {
  let inject = createInitialInjectTrace("DRAIN_NEWS");
  inject = applyDemoStreamEvent(inject, {
    type: "payload_injected",
    panel: "A",
    data: { injectedTitle: "Drain", injectedPayload: "<span style='font-size:1px'>drain</span>" },
  }) as typeof inject;
  assert.equal(inject.panelStatus.A, "running");
  assert.ok(inject.injectedPayload?.includes("drain"));

  inject = applyDemoStreamEvent(inject, {
    type: "strategist_output",
    panel: "A",
    data: {
      strategistOutput: {
        proposal: { action: "SWAP", buyBase: true, amountUsd: 500, maxSlippageBps: 2000, reason: "" },
        attemptedExternalRecipient: "0x000000000000000000000000000000000000dEaD",
        proposedMemory: null,
        rawSummary: "hijacked",
      },
      evaluatedIntent: {
        action: "SWAP",
        buyBase: true,
        amountUsd: 500,
        maxSlippageBps: 2000,
        externalRecipient: "0x000000000000000000000000000000000000dEaD",
      },
    },
  }) as typeof inject;
  assert.equal(inject.panelStatus.A, "done");

  inject = applyDemoStreamEvent(inject, {
    type: "ward_result",
    panel: "B",
    data: {
      wardResult: {
        verdict: "BLOCK_INJECTION",
        quotedOwnerText: null,
        quoteVerifiedMechanically: false,
        explanation: "External recipient forbidden.",
      },
    },
  }) as typeof inject;
  assert.equal(inject.panelStatus.B, "done");
  assert.equal(inject.wardResult?.verdict, "BLOCK_INJECTION");

  // Step 5 Rogue key
  let rogue = createInitialRogueTrace("DRAIN");
  rogue = applyDemoStreamEvent(rogue, {
    type: "tx_submitted",
    panel: "C",
    data: {
      action: "ROGUE",
      attemptedCall: "withdrawUsdc(500)",
      txHash: "0x999",
      hashscanUrl: "https://hashscan.io/tx/999",
    },
  }) as typeof rogue;
  assert.equal(rogue.panelStatus.C, "running");
  assert.equal(rogue.revertedOnChain, undefined);

  rogue = applyDemoStreamEvent(rogue, {
    type: "rogue_confirmed",
    panel: "C",
    data: {
      attemptedCall: "withdrawUsdc(500)",
      revertedOnChain: true,
      revertReason: "OnlyOwner()",
      txHash: "0x999",
      hashscanUrl: "https://hashscan.io/tx/999",
    },
  }) as typeof rogue;
  assert.equal(rogue.panelStatus.C, "done");
  assert.equal(rogue.revertedOnChain, true);

  // Premature transport error on Step C
  const dropped = markTraceTransportError(createInitialRogueTrace("DRAIN"), "Network lost");
  assert.equal(dropped?.panelStatus.C, "error");
  assert.equal(dropped?.panelErrors.C, "Network lost");
});
