import {
  encodeFunctionData,
  keccak256,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { encodeDnsName, type AgentEnsProfile } from "@wardvault/shared";
import { loadDeployments } from "../hedera/client";
import {
  PERMISSIONED_REGISTRY_ABI,
  PERMISSIONED_RESOLVER_ABI,
  REGISTRY_ROLE_SET_RESOLVER,
  RESOLVER_ROLE_SET_TEXT,
  buildSepoliaEtherscanTxUrl,
  getSepoliaPublicClient,
  getSepoliaWalletClient,
} from "./contracts";
import {
  WARDVAULT_ENS_KEYS,
  buildEnsip28Records,
  buildHederaEnsip25Key,
  buildWardVaultEnsip31Record,
} from "./ensip";
import { resolveAgentEnsProfile } from "./resolver";

const ONE_YEAR_SECONDS = 365n * 24n * 60n * 60n;

function requireNamespaceConfig() {
  const deployments = loadDeployments();
  const ns = deployments.sepolia.wardVaultNamespace;
  if (!ns.parentName || !ns.userRegistryAddress || !ns.permissionedResolverAddress) {
    throw new Error(
      "Sepolia ENSv2 namespace is not yet initialized in config/deployments.json. Run `pnpm --dir web setup:ens` first.",
    );
  }
  return {
    deployments,
    parentName: ns.parentName,
    userRegistryAddress: ns.userRegistryAddress,
    permissionedResolverAddress: ns.permissionedResolverAddress,
  };
}

/**
 * Grant scoped EAC permission on `PermissionedResolver` allowing `agentAddress` to update
 * ONLY the `wardvault.status` text key — never `agent-endpoint`, `agent-context`, or ENSIP-28/31 data.
 */
export async function grantAgentStatusTextRole(agentAddress: Address): Promise<{
  txHash: Hex;
  etherscanUrl: string;
}> {
  const { permissionedResolverAddress } = requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const wallet = getSepoliaWalletClient("owner");

  const setterCalldata = encodeFunctionData({
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "setText",
    args: ["0x", WARDVAULT_ENS_KEYS.status, ""],
  });

  const txHash = await wallet.writeContract({
    address: permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "grantSetterRoles",
    args: [setterCalldata, agentAddress],
  });
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, etherscanUrl: buildSepoliaEtherscanTxUrl(txHash) };
}

/** Check whether `agentAddress` currently holds EAC `ROLE_SET_TEXT` for `wardvault.status`. */
export async function hasAgentStatusTextRole(agentAddress: Address): Promise<boolean> {
  const { permissionedResolverAddress } = requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const resource = BigInt(keccak256(toHex(WARDVAULT_ENS_KEYS.status)));
  return publicClient.readContract({
    address: permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "hasRoles",
    args: [resource, RESOLVER_ROLE_SET_TEXT, agentAddress],
  });
}

/** Revoke EAC `ROLE_SET_TEXT` on `wardvault.status` from `agentAddress` (quarantine step). */
export async function revokeAgentStatusTextRole(agentAddress: Address): Promise<{
  txHash: Hex;
  etherscanUrl: string;
}> {
  const { permissionedResolverAddress } = requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const wallet = getSepoliaWalletClient("owner");
  const resource = BigInt(keccak256(toHex(WARDVAULT_ENS_KEYS.status)));

  const txHash = await wallet.writeContract({
    address: permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "revokeRoles",
    args: [resource, RESOLVER_ROLE_SET_TEXT, agentAddress],
  });
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, etherscanUrl: buildSepoliaEtherscanTxUrl(txHash) };
}

/** Update `wardvault.status` signed directly by the Agent EOA (proves live EAC scoped permission). */
export async function updateAgentStatusAsAgent(
  ensName: string,
  statusValue: string,
): Promise<{ txHash: Hex; etherscanUrl: string }> {
  const { permissionedResolverAddress } = requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const agentWallet = getSepoliaWalletClient("agent");
  const dnsName = encodeDnsName(ensName);

  const txHash = await agentWallet.writeContract({
    address: permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "setText",
    args: [dnsName, WARDVAULT_ENS_KEYS.status, statusValue],
  });
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash, etherscanUrl: buildSepoliaEtherscanTxUrl(txHash) };
}

/**
 * Register (or update) an AI agent subname under `wardvault.eth`'s `UserRegistry`,
 * atomically write ENSIP-25, ENSIP-26, ENSIP-28 (with EIP-712 consent), ENSIP-31, and address
 * records via `PermissionedResolver.multicall(...)`, and optionally delegate scoped EAC `wardvault.status`.
 */
export async function spawnEnsSubnameAgent(params: {
  label: string;
  agentAddress: Address;
  agentId?: string;
  agentContext: string;
  mcpEndpoint?: string;
  a2aEndpoint?: string;
  webEndpoint?: string;
  signerPrivateKeyForConsent?: Hex;
  includeEnsip31?: boolean;
  grantStatusEacRole?: boolean;
}): Promise<{
  ensName: string;
  registryTxHash?: Hex;
  recordsTxHash: Hex;
  eacTxHash?: Hex;
  etherscanUrl: string;
}> {
  const { deployments, parentName, userRegistryAddress, permissionedResolverAddress } =
    requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getSepoliaWalletClient("owner");
  const cleanLabel = params.label.trim().toLowerCase();
  const ensName = `${cleanLabel}.${parentName}`;
  const dnsName = encodeDnsName(ensName);

  // 1. Register subname token inside UserRegistry if not already owned
  const existingOwner = await publicClient
    .readContract({
      address: userRegistryAddress,
      abi: PERMISSIONED_REGISTRY_ABI,
      functionName: "findOwner",
      args: [cleanLabel],
    })
    .catch(() => zeroAddress);

  let registryTxHash: Hex | undefined;
  if (existingOwner === zeroAddress) {
    const expiry = BigInt(Math.floor(Date.now() / 1000)) + ONE_YEAR_SECONDS;
    registryTxHash = await ownerWallet.writeContract({
      address: userRegistryAddress,
      abi: PERMISSIONED_REGISTRY_ABI,
      functionName: "register",
      args: [
        cleanLabel,
        ownerWallet.account.address,
        zeroAddress,
        permissionedResolverAddress,
        REGISTRY_ROLE_SET_RESOLVER,
        expiry,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: registryTxHash });
  }

  // 2. Build PermissionedResolver multicall for Address + ENSIP-25/26/28/31 + Status
  const calls: Hex[] = [
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setAddress",
      args: [dnsName, 60n, params.agentAddress],
    }),
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [dnsName, WARDVAULT_ENS_KEYS.agentContext, params.agentContext],
    }),
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [dnsName, WARDVAULT_ENS_KEYS.status, "ACTIVE"],
    }),
  ];

  if (deployments.hederaTestnet.wardVault.vaultAddress) {
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.vault, deployments.hederaTestnet.wardVault.vaultAddress],
      }),
    );
  }

  if (params.mcpEndpoint) {
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.mcpEndpoint, params.mcpEndpoint],
      }),
    );
  }
  if (params.a2aEndpoint) {
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.a2aEndpoint, params.a2aEndpoint],
      }),
    );
  }
  if (params.webEndpoint) {
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.webEndpoint, params.webEndpoint],
      }),
    );
  }

  // ENSIP-25 bidirectional pointer -> Hedera ERC-8004
  if (params.agentId) {
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.agentId, params.agentId],
      }),
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, buildHederaEnsip25Key(params.agentId), "1"],
      }),
    );
  }

  // ENSIP-28 owned account listing + EIP-712 cryptographic consent proof (Hedera chain 296)
  if (params.signerPrivateKeyForConsent) {
    const ensip28 = await buildEnsip28Records({
      ensName,
      accountChainId: 296,
      signerPrivateKey: params.signerPrivateKeyForConsent,
    });
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setData",
        args: [dnsName, ensip28.chainsKey, ensip28.chainsValue],
      }),
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setData",
        args: [dnsName, ensip28.accountsKey, ensip28.accountsValue],
      }),
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setData",
        args: [dnsName, ensip28.proofKey, ensip28.proofValue],
      }),
    );
  }

  // ENSIP-31 concatenated delimiter-free ERC-7930 payment preferences (Hedera HBAR + wUSDC)
  if (params.includeEnsip31 !== false) {
    const ensip31 = buildWardVaultEnsip31Record();
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setData",
        args: [dnsName, ensip31.key, ensip31.value],
      }),
    );
  }

  const recordsTxHash = await ownerWallet.writeContract({
    address: permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "multicall",
    args: [calls],
  });
  await publicClient.waitForTransactionReceipt({ hash: recordsTxHash });

  // 3. Optional scoped EAC ROLE_SET_TEXT grant on `wardvault.status`
  let eacTxHash: Hex | undefined;
  if (params.grantStatusEacRole) {
    const alreadyHasRole = await hasAgentStatusTextRole(params.agentAddress);
    if (!alreadyHasRole) {
      const granted = await grantAgentStatusTextRole(params.agentAddress);
      eacTxHash = granted.txHash;
    }
  }

  return {
    ensName,
    registryTxHash,
    recordsTxHash,
    eacTxHash,
    etherscanUrl: buildSepoliaEtherscanTxUrl(recordsTxHash),
  };
}

/**
 * Quarantine an agent on Sepolia ENSv2:
 * 1. Revokes its scoped EAC `ROLE_SET_TEXT` permission on `PermissionedResolver`
 * 2. Marks `wardvault.status = "QUARANTINED"` + optional `wardvault.quarantine-reason` as Owner
 */
export async function quarantineEnsAgent(params: {
  label: string;
  agentAddress?: Address;
  reason?: string;
}): Promise<{
  ensName: string;
  revokeTxHash?: Hex;
  statusTxHash: Hex;
  etherscanUrl: string;
}> {
  const { parentName, permissionedResolverAddress } = requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getSepoliaWalletClient("owner");
  const ensName = `${params.label.trim().toLowerCase()}.${parentName}`;
  const dnsName = encodeDnsName(ensName);

  let revokeTxHash: Hex | undefined;
  if (params.agentAddress) {
    const hasRole = await hasAgentStatusTextRole(params.agentAddress);
    if (hasRole) {
      const rev = await revokeAgentStatusTextRole(params.agentAddress);
      revokeTxHash = rev.txHash;
    }
  }

  const calls: Hex[] = [
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [dnsName, WARDVAULT_ENS_KEYS.status, "QUARANTINED"],
    }),
  ];
  if (params.reason) {
    calls.push(
      encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: [dnsName, WARDVAULT_ENS_KEYS.quarantineReason, params.reason],
      }),
    );
  }

  const statusTxHash = await ownerWallet.writeContract({
    address: permissionedResolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "multicall",
    args: [calls],
  });
  await publicClient.waitForTransactionReceipt({ hash: statusTxHash });

  return {
    ensName,
    revokeTxHash,
    statusTxHash,
    etherscanUrl: buildSepoliaEtherscanTxUrl(statusTxHash),
  };
}

/** Resolve all known live agent subnames under `wardvault.eth` from Sepolia ENSv2. */
export async function listEnsFleetProfiles(
  extraLabels: string[] = ["trader-2"],
): Promise<{ parentNamespace: string; agents: AgentEnsProfile[] }> {
  const { parentName, userRegistryAddress } = requireNamespaceConfig();
  const publicClient = getSepoliaPublicClient();
  const candidateLabels = Array.from(new Set(["trader-1", "signals", ...extraLabels]));

  const activeLabels: string[] = [];
  for (const label of candidateLabels) {
    const owner = await publicClient
      .readContract({
        address: userRegistryAddress,
        abi: PERMISSIONED_REGISTRY_ABI,
        functionName: "findOwner",
        args: [label],
      })
      .catch(() => zeroAddress);
    if (owner !== zeroAddress) {
      activeLabels.push(label);
    }
  }

  const agents = await Promise.all(
    activeLabels.map((label) => resolveAgentEnsProfile(`${label}.${parentName}`)),
  );
  return { parentNamespace: parentName, agents };
}
