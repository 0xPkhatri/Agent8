import { z } from "zod";
import type { X402SignalReceipt } from "@wardvault/shared";
import {
  SIGNAL_PRICE_DISPLAY,
  createSignalPaymentRequiredChallenge,
  fetchLiveRiskSignal,
  loadDeployments,
  tryPublishHcsAuditEvent,
  verifyAndSettleSignalPayment,
} from "@/lib/hedera";
import { checkRateLimit } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  asset: z.enum(["HBAR", "BTC"]).default("HBAR"),
});

/**
 * x402 v2 Protected Risk Signal Agent (`signals.wardvault.eth`).
 *
 * - Without `PAYMENT-SIGNATURE` header: returns `402 Payment Required` with standard
 *   x402 v2 `PAYMENT-REQUIRED` header specifying `0.01 HBAR` on `hedera:testnet`
 *   payable to `signals.wardvault.eth` via Blocky402 (`https://api.testnet.blocky402.com`).
 * - With `PAYMENT-SIGNATURE` header: verifies & settles live on Hedera Testnet via Blocky402,
 *   then returns `200 { signal, receipt }` with `PAYMENT-RESPONSE` header and HashScan proof.
 */
export async function POST(request: Request) {
  const rl = checkRateLimit(request, "signals-risk", 30, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "Rate limit exceeded", retryAfterSec: rl.retryAfterSec },
      { status: 429 },
    );
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid signal request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const paymentSignature =
    request.headers.get("payment-signature") ||
    request.headers.get("x-payment") ||
    "";

  if (!paymentSignature) {
    try {
      const { paymentRequired, headerValue } =
        await createSignalPaymentRequiredChallenge(request.url);
      return Response.json(paymentRequired, {
        status: 402,
        headers: {
          "PAYMENT-REQUIRED": headerValue,
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to construct x402 challenge" },
        { status: 500 },
      );
    }
  }

  try {
    const settlement = await verifyAndSettleSignalPayment(paymentSignature);
    if (!settlement.ok || !settlement.transactionId || !settlement.hashscanUrl) {
      const { paymentRequired, headerValue } =
        await createSignalPaymentRequiredChallenge(request.url);
      return Response.json(
        { error: settlement.error || "x402 payment rejected", paymentRequired },
        {
          status: 402,
          headers: { "PAYMENT-REQUIRED": headerValue },
        },
      );
    }

    const signal = await fetchLiveRiskSignal(parsed.data.asset);
    const deployments = loadDeployments();
    const receipt: X402SignalReceipt = {
      signalEnsName:
        deployments.sepolia.wardVaultNamespace.signalsEnsName || "signals.wardvault.eth",
      btcPriceUsd: signal.btcPriceUsd,
      hbarPriceUsd: signal.hbarPriceUsd,
      volatilityScore: signal.volatilityScore,
      regime: signal.regime,
      paidAmount: SIGNAL_PRICE_DISPLAY,
      paidAsset: "HBAR (hedera:testnet)",
      hederaTxId: settlement.transactionId,
      hashscanUrl: settlement.hashscanUrl,
    };

    await tryPublishHcsAuditEvent({
      eventType: "X402_PAYMENT",
      agentEnsName: receipt.signalEnsName,
      summary: `x402 v2 settled ${receipt.paidAmount} on Hedera Testnet for ${signal.asset} risk signal (regime=${signal.regime}, vol=${signal.volatilityScore})`,
      txHash: receipt.hederaTxId,
      hashscanUrl: receipt.hashscanUrl,
    });

    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    if (settlement.paymentResponseHeader) {
      headers["PAYMENT-RESPONSE"] = settlement.paymentResponseHeader;
    }

    return Response.json({ signal, receipt }, { status: 200, headers });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "x402 signal processing failed" },
      { status: 500 },
    );
  }
}
