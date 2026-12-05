import { z } from "zod";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import {
  coreAccountQueryPlugin,
  coreConsensusQueryPlugin,
  coreEVMQueryPlugin,
} from "@hashgraph/hedera-agent-kit/plugins";
import { HederaMCPToolkit } from "@hashgraph/hedera-agent-kit-mcp";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { encodeFunctionData, parseUnits } from "viem";
import {
  createHieroSdkClient,
  loadDeployments,
  readHcsAuditEntries,
  readVaultStateSnapshot,
  WARD_VAULT_ABI,
} from "../hedera";
import { resolveAgentEnsProfile } from "../ens";
import { evaluateTradeInIsolationWard, sanitizeTradeForWall1 } from "../ai";
import { ownerRulesStore } from "../store/rules-store";

/**
 * Create a stateless Streamable HTTP MCP server instance combining:
 * 1. Official `@hashgraph/hedera-agent-kit-mcp` (`HederaMCPToolkit`) read-only Hedera query tools
 *    in `AgentMode.RETURN_BYTES` mode, AND
 * 2. WardVault's 4 governed MCP tools (`resolve_agent`, `get_vault_status`,
 *    `propose_governed_trade`, `read_audit_trail`).
 *
 * Security alignment (SECURITY.md §2.13):
 * - External MCP callers NEVER get direct signing access to Owner keys.
 * - `propose_governed_trade` evaluates every request through Wall 1 Isolation Ward first
 *   and returns unsigned calldata `{ to, data, value }` for non-custodial execution.
 */
export function createWardVaultMcpServer() {
  const { client, accountId } = createHieroSdkClient("agent");

  const server = new HederaMCPToolkit({
    client,
    configuration: {
      plugins: [coreAccountQueryPlugin, coreConsensusQueryPlugin, coreEVMQueryPlugin],
      context: {
        mode: AgentMode.RETURN_BYTES,
        accountId,
      },
    },
  });

  // 1. resolve_agent — Live Sepolia ENSv2 + Hedera ERC-8004 bidirectional profile
  server.registerTool(
    "resolve_agent",
    {
      description:
        "Resolve an AI agent's live Sepolia ENSv2 identity (ENSIP-25/26/28/31) and verify bidirectional binding against Hedera Testnet ERC-8004.",
      inputSchema: {
        name: z.string().min(4).describe("ENSv2 agent name, e.g. trader-1.wardvault.eth"),
      },
    },
    async ({ name }) => {
      const profile = await resolveAgentEnsProfile(name);
      return {
        content: [{ type: "text", text: JSON.stringify(profile, null, 2) }],
      };
    },
  );

  // 2. get_vault_status — Live WardVault.sol on-chain balances, caps, agents, and pending proposals
  server.registerTool(
    "get_vault_status",
    {
      description:
        "Read live on-chain WardVault balances, guardrails (maxTradeUsd, autoApproveUsd, maxDailyUsd, cooldown, slippage), active agents, and pending approvals on Hedera Testnet.",
      inputSchema: {},
    },
    async () => {
      const [vault, rules] = await Promise.all([
        readVaultStateSnapshot(),
        ownerRulesStore.hydrateFromHcs(),
      ]);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { vault, ownerRules: rules, verifiedMemory: ownerRulesStore.getVerifiedMemory() },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // 3. propose_governed_trade — Air-gapped Wall 1 Isolation Ward evaluation + unsigned calldata
  server.registerTool(
    "propose_governed_trade",
    {
      description:
        "Submit a structured trade intent through WardVault's air-gapped Wall 1 Isolation Ward (verbatim Owner quote verification). Returns the Wall 1 verdict and unsigned WardVault.sol calldata if allowed/held.",
      inputSchema: {
        buyBase: z.boolean().describe("true = swap wUSDC -> wHBAR, false = swap wHBAR -> wUSDC"),
        amountUsd: z.number().positive().max(1000).describe("Trade size in USD"),
        maxSlippageBps: z.number().int().min(1).max(5000).default(100),
      },
    },
    async ({ buyBase, amountUsd, maxSlippageBps }) => {
      const [vault, rules] = await Promise.all([
        readVaultStateSnapshot(),
        ownerRulesStore.hydrateFromHcs(),
      ]);
      const intent = sanitizeTradeForWall1({
        action: "SWAP",
        buyBase,
        amountUsd,
        maxSlippageBps,
        reason: "MCP structured trade proposal",
      });

      const wardResult = await evaluateTradeInIsolationWard({
        ownerRules: rules,
        intent,
        vaultLimits: {
          maxTradeUsd: vault.limits.maxTradeUsd,
          autoApproveUsd: vault.limits.autoApproveUsd,
          maxSlippageBps: vault.limits.maxSlippageBps,
        },
      });

      let unsignedTransaction: { to: string; data: string; value: string; chainId: number } | null =
        null;

      if (wardResult.verdict !== "BLOCK_INJECTION") {
        const deployments = loadDeployments();
        const vaultAddr = deployments.hederaTestnet.wardVault.vaultAddress!;
        const amountIn = parseUnits(amountUsd.toFixed(6), 6);
        const fnName = wardResult.verdict === "ALLOW_DIRECT" ? "executeTrade" : "proposeTrade";
        const calldata = encodeFunctionData({
          abi: WARD_VAULT_ABI,
          functionName: fnName,
          args: [
            buyBase,
            amountIn,
            1n,
            "0x0000000000000000000000000000000000000000000000000000000000000000",
            "MCP governed trade proposal",
          ],
        });
        unsignedTransaction = {
          to: vaultAddr,
          data: calldata,
          value: "0",
          chainId: 296,
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ wardResult, unsignedTransaction }, null, 2),
          },
        ],
      };
    },
  );

  // 4. read_audit_trail — Immutable Hedera HCS Audit Black-Box feed from Mirror Node
  server.registerTool(
    "read_audit_trail",
    {
      description:
        "Read immutable WardVault audit entries (OWNER_RULE, WARD_ALLOW, WARD_BLOCK_INJECTION, X402_PAYMENT, ROGUE_REVERT) directly from Hedera Consensus Service Mirror Node.",
      inputSchema: {
        limit: z.number().int().min(1).max(50).default(15),
      },
    },
    async ({ limit }) => {
      const feed = await readHcsAuditEntries(limit);
      return {
        content: [{ type: "text", text: JSON.stringify(feed, null, 2) }],
      };
    },
  );

  return {
    server,
    close: async () => {
      await server.close().catch(() => undefined);
      client.close();
    },
  };
}

/** Handle a Web Standard Request over stateless Streamable HTTP MCP (Next.js App Router). */
export async function handleMcpHttpRequest(req: Request): Promise<Response> {
  const { server, close } = createWardVaultMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } finally {
    await transport.close().catch(() => undefined);
    await close();
  }
}
