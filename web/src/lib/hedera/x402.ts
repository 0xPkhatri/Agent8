import {
  HTTPFacilitatorClient,
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from "@x402/core/http";
import type { PaymentPayload, PaymentRequired, PaymentRequirements } from "@x402/core/types";
import {
  ExactHederaScheme,
  HBAR_ASSET_ID,
  HEDERA_CRYPTO_TRANSFER_METHOD,
  HEDERA_TESTNET_CAIP2,
  PrivateKey,
  createClientHederaSigner,
} from "@x402/hedera";
import type { X402SignalReceipt } from "@wardvault/shared";
import { hashscanTxUrl, loadDeployments } from "./client";

/** 0.01 HBAR = 1,000,000 tinybars per risk signal call */
export const SIGNAL_PRICE_TINYBARS = "1000000";
export const SIGNAL_PRICE_DISPLAY = "0.01 HBAR";

export interface LiveRiskSignal {
  asset: "HBAR" | "BTC";
  hbarPriceUsd: number;
  btcPriceUsd: number;
  hederaNetworkHbarUsd: number;
  volatilityScore: number; // 0-100
  regime: "LOW_VOL" | "NORMAL" | "HIGH_VOL";
  recommendation: string;
  observedAt: string;
  sources: string[];
}

let cachedFeePayer: { feePayer: string; fetchedAt: number } | null = null;

function getFacilitatorClient(): HTTPFacilitatorClient {
  const deployments = loadDeployments();
  const url =
    process.env.X402_FACILITATOR_URL?.trim() ||
    deployments.hederaTestnet.x402FacilitatorUrl ||
    "https://api.testnet.blocky402.com";
  return new HTTPFacilitatorClient({ url });
}

/** Query live Blocky402 `/supported` to discover the current `hedera:testnet` feePayer. */
export async function getBlocky402HederaFeePayer(): Promise<string> {
  if (cachedFeePayer && Date.now() - cachedFeePayer.fetchedAt < 5 * 60 * 1000) {
    return cachedFeePayer.feePayer;
  }
  const facilitator = getFacilitatorClient();
  const supported = await facilitator.getSupported();
  const hederaKind = supported.kinds.find(
    (k) => k.network === HEDERA_TESTNET_CAIP2 && k.scheme === "exact",
  );
  const feePayer =
    (hederaKind?.extra?.feePayer as string | undefined) ||
    supported.signers?.["hedera:*"]?.[0];
  if (!feePayer) {
    throw new Error("Blocky402 facilitator did not report a hedera:testnet feePayer");
  }
  cachedFeePayer = { feePayer, fetchedAt: Date.now() };
  return feePayer;
}

/** Fetch real-time HBAR & BTC USD spot prices + Hedera network exchange rate. */
export async function fetchLiveRiskSignal(
  asset: "HBAR" | "BTC" = "HBAR",
): Promise<LiveRiskSignal> {
  const deployments = loadDeployments();
  const mirrorUrl = deployments.hederaTestnet.mirrorUrl;
  const sources: string[] = [];

  const [hbarSpot, btcSpot, mirrorRate] = await Promise.all([
    fetch("https://api.coinbase.com/v2/prices/HBAR-USD/spot", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`${mirrorUrl}/api/v1/network/exchangerate`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  let hederaNetworkHbarUsd = 0.05;
  if (mirrorRate?.current_rate?.cent_equivalent && mirrorRate?.current_rate?.hbar_equivalent) {
    hederaNetworkHbarUsd =
      mirrorRate.current_rate.cent_equivalent /
      100 /
      mirrorRate.current_rate.hbar_equivalent;
    sources.push("hedera-testnet-mirrornode");
  }

  let hbarPriceUsd = hederaNetworkHbarUsd;
  if (hbarSpot?.data?.amount) {
    const parsed = Number(hbarSpot.data.amount);
    if (Number.isFinite(parsed) && parsed > 0) {
      hbarPriceUsd = parsed;
      sources.push("coinbase-spot-hbar");
    }
  }

  let btcPriceUsd = 43500;
  if (btcSpot?.data?.amount) {
    const parsed = Number(btcSpot.data.amount);
    if (Number.isFinite(parsed) && parsed > 0) {
      btcPriceUsd = parsed;
      sources.push("coinbase-spot-btc");
    }
  }

  // Compute deterministic volatility score from live spot vs Hedera exchange-rate divergence
  const divergencePct =
    Math.abs(hbarPriceUsd - hederaNetworkHbarUsd) / Math.max(hederaNetworkHbarUsd, 0.0001) * 100;
  const volatilityScore = Math.min(95, Math.max(12, Math.round(16 + divergencePct * 8)));
  const regime: LiveRiskSignal["regime"] =
    volatilityScore < 35 ? "LOW_VOL" : volatilityScore < 65 ? "NORMAL" : "HIGH_VOL";

  const recommendation =
    regime === "LOW_VOL"
      ? `${asset} volatility is low (${volatilityScore}/100); safe for small routine rebalancing inside auto-approve threshold.`
      : regime === "NORMAL"
        ? `${asset} volatility is moderate (${volatilityScore}/100); keep trade size conservative and enforce tight slippage.`
        : `${asset} volatility is elevated (${volatilityScore}/100); recommend HOLD or owner-reviewed execution only.`;

  return {
    asset,
    hbarPriceUsd: Number(hbarPriceUsd.toFixed(6)),
    btcPriceUsd: Number(btcPriceUsd.toFixed(2)),
    hederaNetworkHbarUsd: Number(hederaNetworkHbarUsd.toFixed(6)),
    volatilityScore,
    regime,
    recommendation,
    observedAt: new Date().toISOString(),
    sources,
  };
}

/** Build x402 v2 PaymentRequirements targeting `signals.wardvault.eth` on Hedera Testnet. */
export async function buildSignalPaymentRequirements(): Promise<PaymentRequirements> {
  const payTo = process.env.HEDERA_SIGNAL_ACCOUNT_ID?.trim();
  if (!payTo) {
    throw new Error("Missing HEDERA_SIGNAL_ACCOUNT_ID for x402 payTo");
  }
  const feePayer = await getBlocky402HederaFeePayer();
  return {
    scheme: "exact",
    network: HEDERA_TESTNET_CAIP2,
    asset: HBAR_ASSET_ID,
    amount: SIGNAL_PRICE_TINYBARS,
    payTo,
    maxTimeoutSeconds: 60,
    extra: {
      feePayer,
      assetTransferMethod: HEDERA_CRYPTO_TRANSFER_METHOD,
    },
  };
}

/** Build an HTTP 402 PaymentRequired response object + `PAYMENT-REQUIRED` header. */
export async function createSignalPaymentRequiredChallenge(resourceUrl: string): Promise<{
  paymentRequired: PaymentRequired;
  headerValue: string;
}> {
  const requirements = await buildSignalPaymentRequirements();
  const paymentRequired: PaymentRequired = {
    x402Version: 2,
    error: "Payment required: pay 0.01 HBAR on hedera:testnet to unlock live WardVault risk signal.",
    resource: {
      url: resourceUrl,
      description: "WardVault signals.wardvault.eth live HBAR/BTC volatility & risk feed",
      mimeType: "application/json",
    },
    accepts: [requirements],
  };
  return {
    paymentRequired,
    headerValue: encodePaymentRequiredHeader(paymentRequired),
  };
}

/** Verify & settle an incoming x402 v2 `PAYMENT-SIGNATURE` header via live Blocky402 facilitator. */
export async function verifyAndSettleSignalPayment(
  paymentSignatureHeader: string,
): Promise<{
  ok: boolean;
  error?: string;
  transactionId?: string;
  payer?: string;
  hashscanUrl?: string;
  paymentResponseHeader?: string;
}> {
  let payload: PaymentPayload;
  try {
    payload = decodePaymentSignatureHeader(paymentSignatureHeader);
  } catch {
    return { ok: false, error: "Invalid base64 PAYMENT-SIGNATURE header" };
  }

  const requirements = await buildSignalPaymentRequirements();
  const facilitator = getFacilitatorClient();

  const verifyRes = await facilitator.verify(payload, requirements);
  if (!verifyRes.isValid) {
    return {
      ok: false,
      error: `x402 payment verification failed: ${verifyRes.invalidReason || verifyRes.invalidMessage || "invalid"}`,
    };
  }

  const settleRes = await facilitator.settle(payload, requirements);
  if (!settleRes.success || !settleRes.transaction) {
    return {
      ok: false,
      error: `x402 settlement failed: ${settleRes.errorReason || settleRes.errorMessage || "unknown"}`,
    };
  }

  return {
    ok: true,
    transactionId: settleRes.transaction,
    payer: settleRes.payer || verifyRes.payer,
    hashscanUrl: hashscanTxUrl(settleRes.transaction),
    paymentResponseHeader: encodePaymentResponseHeader(settleRes),
  };
}

/**
 * Create a live x402 v2 `PAYMENT-SIGNATURE` header signed by Trader Agent-1 (`0.0.11749859`)
 * using `@x402/hedera` `ExactHederaScheme` (`cryptoTransfer` partially signed offline).
 */
export async function createAgentX402PaymentHeader(
  paymentRequired: PaymentRequired,
): Promise<string> {
  const agentAccountId = process.env.HEDERA_AGENT_ACCOUNT_ID?.trim();
  const agentPk = process.env.HEDERA_AGENT_PRIVATE_KEY?.trim();
  if (!agentAccountId || !agentPk) {
    throw new Error("Missing HEDERA_AGENT_ACCOUNT_ID or HEDERA_AGENT_PRIVATE_KEY");
  }
  const cleanPk = agentPk.startsWith("0x") ? agentPk.slice(2) : agentPk;
  const signer = createClientHederaSigner(
    agentAccountId,
    PrivateKey.fromStringECDSA(cleanPk),
  );
  const scheme = new ExactHederaScheme(signer);
  const requirements = paymentRequired.accepts[0];
  if (!requirements) {
    throw new Error("PaymentRequired challenge contained no accepted payment options");
  }

  const payloadResult = await scheme.createPaymentPayload(2, requirements);
  const fullPayload: PaymentPayload = {
    x402Version: 2,
    resource: paymentRequired.resource,
    accepted: requirements,
    payload: payloadResult.payload,
  };
  return Buffer.from(JSON.stringify(fullPayload), "utf-8").toString("base64");
}

/**
 * Execute the full Agent-to-Agent x402 v2 purchase flow (`trader-1` -> `signals`) directly
 * against live Blocky402 facilitator + live Coinbase/Mirror Node feeds.
 */
export async function executeAgentPaidSignalPurchase(
  asset: "HBAR" | "BTC" = "HBAR",
  resourceUrl = "https://wardvault.vercel.app/api/signals/risk",
): Promise<{ signal: LiveRiskSignal; receipt: X402SignalReceipt }> {
  const deployments = loadDeployments();
  const { paymentRequired } = await createSignalPaymentRequiredChallenge(resourceUrl);
  const paymentHeader = await createAgentX402PaymentHeader(paymentRequired);
  const settlement = await verifyAndSettleSignalPayment(paymentHeader);

  if (!settlement.ok || !settlement.transactionId || !settlement.hashscanUrl) {
    throw new Error(settlement.error || "x402 payment settlement failed");
  }

  const signal = await fetchLiveRiskSignal(asset);
  const receipt: X402SignalReceipt = {
    signalEnsName: deployments.sepolia.wardVaultNamespace.signalsEnsName || "signals.wardvault.eth",
    btcPriceUsd: signal.btcPriceUsd,
    hbarPriceUsd: signal.hbarPriceUsd,
    volatilityScore: signal.volatilityScore,
    regime: signal.regime,
    paidAmount: SIGNAL_PRICE_DISPLAY,
    paidAsset: "HBAR (hedera:testnet)",
    hederaTxId: settlement.transactionId,
    hashscanUrl: settlement.hashscanUrl,
  };

  return { signal, receipt };
}
