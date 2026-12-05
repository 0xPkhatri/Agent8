import {
  HederaAgentAPI,
  AgentMode,
  ToolDiscovery,
  type Configuration,
} from "@hashgraph/hedera-agent-kit";
import {
  coreAccountQueryPlugin,
  coreConsensusPlugin,
  coreConsensusQueryPlugin,
  coreEVMQueryPlugin,
} from "@hashgraph/hedera-agent-kit/plugins";
import { createHieroSdkClient } from "./client";

/**
 * WardVault Hedera Agent Kit v4 runtime factory.
 *
 * Security alignment (SECURITY.md):
 * - `mode: AgentMode.AUTONOMOUS` uses ONLY the dust-gas Agent account or scoped consensus submission.
 * - `mode: AgentMode.RETURN_BYTES` returns unsigned frozen Hedera transaction bytes for non-custodial
 *   human/owner signing over MCP and sensitive operations.
 */
export function createWardHederaAgentKit(options?: {
  role?: "owner" | "agent" | "signal";
  mode?: AgentMode;
  includeWriteConsensus?: boolean;
}) {
  const role = options?.role ?? "agent";
  const mode = options?.mode ?? AgentMode.RETURN_BYTES;
  const { client, accountId } = createHieroSdkClient(role);

  const plugins = [
    coreAccountQueryPlugin,
    coreConsensusQueryPlugin,
    coreEVMQueryPlugin,
    ...(options?.includeWriteConsensus ? [coreConsensusPlugin] : []),
  ];

  const configuration: Configuration = {
    plugins,
    context: {
      mode,
      accountId,
    },
  };

  let tools: ReturnType<ToolDiscovery["getAllTools"]>;
  let api: HederaAgentAPI;
  try {
    const discovery = ToolDiscovery.createFromConfiguration(configuration);
    tools = discovery.getAllTools(configuration.context ?? {}, configuration);
    api = new HederaAgentAPI(client, configuration.context, tools);
  } catch (err) {
    client.close();
    throw err;
  }

  return {
    api,
    client,
    accountId,
    mode,
    tools,
    listTools: () => tools,
    runTool: (method: string, args: unknown) => api.run(method, args),
    close: () => client.close(),
  };
}
