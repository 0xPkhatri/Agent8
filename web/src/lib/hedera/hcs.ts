import { TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { keccak256, stringToBytes, type Hex } from "viem";
import type { HcsAuditEntry, HcsAuditEventType } from "@wardvault/shared";
import { createHieroSdkClient, loadDeployments } from "./client";

export interface HcsAuditPayload {
  schema: "wardvault.audit.v1";
  eventType: HcsAuditEventType;
  agentEnsName?: string;
  summary: string;
  quotedOwnerText?: string;
  txHash?: string;
  hashscanUrl?: string;
  createdAt: string;
}

/** Deterministic keccak256 audit hash anchored inside WardVault.sol events. */
export function computeAuditPayloadHash(payload: HcsAuditPayload): Hex {
  return keccak256(stringToBytes(JSON.stringify(payload)));
}

export function buildMirrorMessageUrl(topicId: string, sequenceNumber: number): string {
  const mirrorBase =
    process.env.HEDERA_MIRROR_URL || "https://testnet.mirrornode.hedera.com";
  return `${mirrorBase}/api/v1/topics/${topicId}/messages/${sequenceNumber}`;
}

/** Creates a brand-new Hedera Consensus Service topic for WardVault's immutable audit black-box. */
export async function createAuditTopic(
  memo = "WardVault Isolation Ward & DeFi Audit Black-Box (ETHGlobal Agentic Markets)",
): Promise<{ topicId: string; transactionId: string }> {
  const { client } = createHieroSdkClient("owner");
  try {
    const tx = await new TopicCreateTransaction().setTopicMemo(memo).execute(client);
    const receipt = await tx.getReceipt(client);
    const topicId = receipt.topicId?.toString();
    if (!topicId) {
      throw new Error("TopicCreateTransaction succeeded without returning topicId");
    }
    return { topicId, transactionId: tx.transactionId.toString() };
  } finally {
    client.close();
  }
}

/** Publishes a structured WardVault audit event immutably to HCS. */
export async function publishHcsAuditEvent(
  input: Omit<HcsAuditPayload, "schema" | "createdAt">,
  explicitTopicId?: string,
): Promise<{
  payload: HcsAuditPayload;
  payloadHash: Hex;
  topicId: string;
  sequenceNumber: number;
  mirrorUrl: string;
  transactionId: string;
}> {
  const deployments = loadDeployments();
  const topicId = explicitTopicId || deployments.hederaTestnet.wardVault.hcsAuditTopicId;
  if (!topicId) {
    throw new Error("HCS audit topic ID is not yet configured in config/deployments.json");
  }

  const payload: HcsAuditPayload = {
    schema: "wardvault.audit.v1",
    ...input,
    createdAt: new Date().toISOString(),
  };
  const payloadHash = computeAuditPayloadHash(payload);
  const serialized = JSON.stringify(payload);

  const { client } = createHieroSdkClient("owner");
  client.setMaxAttempts(2);
  client.setRequestTimeout(5000);
  try {
    const tx = await new TopicMessageSubmitTransaction()
      .setTopicId(topicId)
      .setMessage(serialized)
      .execute(client);
    const receipt = await tx.getReceipt(client);
    const sequenceNumber = Number(receipt.topicSequenceNumber ?? 0);
    return {
      payload,
      payloadHash,
      topicId,
      sequenceNumber,
      mirrorUrl: buildMirrorMessageUrl(topicId, sequenceNumber),
      transactionId: tx.transactionId.toString(),
    };
  } finally {
    client.close();
  }
}

interface MirrorTopicMessage {
  consensus_timestamp: string;
  sequence_number: number;
  message: string;
}

/** Reads immutable WardVault audit records directly from the Hedera Mirror Node REST API. */
export async function readHcsAuditEntries(
  limit = 25,
  explicitTopicId?: string,
): Promise<{ topicId: string | null; mirrorBaseUrl: string; entries: HcsAuditEntry[] }> {
  const deployments = loadDeployments();
  const topicId = explicitTopicId || deployments.hederaTestnet.wardVault.hcsAuditTopicId;
  const mirrorBaseUrl =
    process.env.HEDERA_MIRROR_URL || "https://testnet.mirrornode.hedera.com";

  if (!topicId) {
    return { topicId: null, mirrorBaseUrl, entries: [] };
  }

  const url = `${mirrorBaseUrl}/api/v1/topics/${topicId}/messages?limit=${Math.min(Math.max(limit, 1), 100)}&order=desc`;
  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`Mirror Node HCS query failed (${resp.status}) for topic ${topicId}`);
  }

  const json = (await resp.json()) as { messages?: MirrorTopicMessage[] };
  const entries: HcsAuditEntry[] = [];

  for (const msg of json.messages ?? []) {
    try {
      const decoded = Buffer.from(msg.message, "base64").toString("utf-8");
      const parsed = JSON.parse(decoded) as Partial<HcsAuditPayload>;
      if (parsed.eventType && parsed.summary) {
        entries.push({
          sequenceNumber: msg.sequence_number,
          consensusTimestamp: msg.consensus_timestamp,
          eventType: parsed.eventType,
          agentEnsName: parsed.agentEnsName,
          summary: parsed.summary,
          quotedOwnerText: parsed.quotedOwnerText,
          txHash: parsed.txHash,
          hashscanUrl: parsed.hashscanUrl,
        });
      }
    } catch {
      // Skip non-JSON topic messages gracefully
    }
  }

  return { topicId, mirrorBaseUrl, entries };
}

/**
 * Best-effort bounded-timeout HCS publisher for serverless/API routes.
 * Publishes immutably when Hedera gRPC port 50211 is reachable (Mac terminal / Vercel),
 * and returns `{ published: false, payloadHash }` without hanging if behind a gRPC-blocking proxy.
 */
export async function tryPublishHcsAuditEvent(
  input: Omit<HcsAuditPayload, "schema" | "createdAt">,
  timeoutMs = 5000,
): Promise<{
  published: boolean;
  payloadHash: Hex;
  sequenceNumber?: number;
  mirrorUrl?: string;
  skippedReason?: string;
}> {
  const payload: HcsAuditPayload = {
    schema: "wardvault.audit.v1",
    ...input,
    createdAt: new Date().toISOString(),
  };
  const payloadHash = computeAuditPayloadHash(payload);

  try {
    const res = await Promise.race([
      publishHcsAuditEvent(input),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("HCS gRPC timeout")), timeoutMs),
      ),
    ]);
    return {
      published: true,
      payloadHash: res.payloadHash,
      sequenceNumber: res.sequenceNumber,
      mirrorUrl: res.mirrorUrl,
    };
  } catch (err) {
    return {
      published: false,
      payloadHash,
      skippedReason: err instanceof Error ? err.message : "HCS unavailable",
    };
  }
}
