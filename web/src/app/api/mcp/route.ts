import { handleMcpHttpRequest } from "@/lib/mcp/server";
import { loadDeployments } from "@/lib/hedera";

export const dynamic = "force-dynamic";

export async function GET() {
  const deployments = loadDeployments();
  return Response.json({
    name: "WardVault Streamable HTTP MCP Server",
    protocol: "MCP (Streamable HTTP JSON-RPC 2.0)",
    ensNamespace: deployments.sepolia.wardVaultNamespace.parentName,
    vaultAddress: deployments.hederaTestnet.wardVault.vaultAddress,
    hcsAuditTopicId: deployments.hederaTestnet.wardVault.hcsAuditTopicId,
    wardVaultTools: [
      "resolve_agent",
      "get_vault_status",
      "propose_governed_trade",
      "read_audit_trail",
    ],
    hederaAgentKitPlugins: [
      "coreAccountQueryPlugin",
      "coreConsensusQueryPlugin",
      "coreEVMQueryPlugin",
    ],
    usage: "POST JSON-RPC 2.0 MCP messages with Accept: application/json, text/event-stream",
  });
}

export async function POST(request: Request) {
  return handleMcpHttpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpHttpRequest(request);
}
