import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  keccak256,
  namehash,
  parseEther,
  parseEventLogs,
  stringToHex,
  zeroAddress,
  zeroHash,
  type Hex,
} from "viem";
import { encodeDnsName } from "@wardvault/shared";
import { loadDeployments, saveDeployments } from "../src/lib/hedera/client";
import {
  ENSV2_ALL_ROLES,
  ETH_REGISTRAR_ABI,
  MOCK_USDC_ABI,
  PERMISSIONED_REGISTRY_ABI,
  PERMISSIONED_RESOLVER_ABI,
  VERIFIABLE_FACTORY_ABI,
  buildEnsAppUrl,
  buildSepoliaEtherscanAddressUrl,
  buildSepoliaEtherscanTxUrl,
  getSepoliaAccount,
  getSepoliaPublicClient,
  getSepoliaWalletClient,
  normalizeHexKey,
  resolveAgentEnsProfile,
  spawnEnsSubnameAgent,
} from "../src/lib/ens";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  loadLocalEnv();
  const deployments = loadDeployments();
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getSepoliaWalletClient("owner");
  const ownerAddr = ownerWallet.account.address;
  const agentAcc = getSepoliaAccount("agent");
  const signalAcc = getSepoliaAccount("signal");

  const desiredParent = (process.env.ENS_PARENT_NAMESPACE || "wardvault.eth")
    .trim()
    .toLowerCase();
  const parentLabel = desiredParent.endsWith(".eth")
    ? desiredParent.slice(0, -4)
    : desiredParent;
  const fullParentName = `${parentLabel}.eth`;

  const ensv2 = deployments.sepolia.ensv2;
  const factoryAddr = ensv2.verifiableFactory;
  const resolverImpl = ensv2.permissionedResolverImpl!;
  const registryImpl = ensv2.userRegistryImpl!;
  const mockUsdcAddr = ensv2.mockUsdcAddress!;
  const ethRegistrarAddr = ensv2.ethRegistrar;
  const ethRegistryAddr = ensv2.ethRegistry;

  const ownerBal = await publicClient.getBalance({ address: ownerAddr });
  console.log(`Sepolia Owner: ${ownerAddr} (${formatEther(ownerBal)} ETH)`);
  console.log(`Target Parent Namespace: ${fullParentName}`);

  // 1. Deploy (or reuse) PermissionedResolver proxy via VerifiableFactory
  let resolverAddress = deployments.sepolia.wardVaultNamespace.permissionedResolverAddress;
  if (!resolverAddress) {
    console.log("Deploying ENSv2 PermissionedResolver proxy via VerifiableFactory...");
    const salt = BigInt(
      keccak256(
        encodeAbiParameters(
          [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
          [keccak256(stringToHex("OwnedResolver")), ownerAddr, 0n],
        ),
      ),
    );
    const initData = encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "initialize",
      args: [[{ account: ownerAddr, roleBitmap: ENSV2_ALL_ROLES }], []],
    });
    const txHash = await ownerWallet.writeContract({
      address: factoryAddr,
      abi: VERIFIABLE_FACTORY_ABI,
      functionName: "deployProxy",
      args: [resolverImpl, salt, initData],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    const [log] = parseEventLogs({
      abi: VERIFIABLE_FACTORY_ABI,
      eventName: "ProxyDeployed",
      logs: receipt.logs,
    });
    resolverAddress = log.args.proxyAddress;
    deployments.sepolia.wardVaultNamespace.permissionedResolverAddress = resolverAddress;
    saveDeployments(deployments);
    console.log(
      `  PermissionedResolver deployed: ${resolverAddress} | ${buildSepoliaEtherscanTxUrl(txHash)}`,
    );
  } else {
    console.log(`PermissionedResolver already configured: ${resolverAddress}`);
  }

  // 2. Deploy (or reuse) UserRegistry proxy via VerifiableFactory
  let userRegistryAddress = deployments.sepolia.wardVaultNamespace.userRegistryAddress;
  if (!userRegistryAddress) {
    console.log(`Deploying ENSv2 UserRegistry proxy for ${fullParentName} via VerifiableFactory...`);
    const salt = BigInt(
      keccak256(
        encodeAbiParameters(
          [{ type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }],
          [keccak256(stringToHex("UserRegistry")), namehash(fullParentName), 0n],
        ),
      ),
    );
    const initData = encodeFunctionData({
      abi: PERMISSIONED_REGISTRY_ABI,
      functionName: "initialize",
      args: [[{ account: ownerAddr, roleBitmap: ENSV2_ALL_ROLES }]],
    });
    const txHash = await ownerWallet.writeContract({
      address: factoryAddr,
      abi: VERIFIABLE_FACTORY_ABI,
      functionName: "deployProxy",
      args: [registryImpl, salt, initData],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    const [log] = parseEventLogs({
      abi: VERIFIABLE_FACTORY_ABI,
      eventName: "ProxyDeployed",
      logs: receipt.logs,
    });
    userRegistryAddress = log.args.proxyAddress;
    deployments.sepolia.wardVaultNamespace.userRegistryAddress = userRegistryAddress;
    saveDeployments(deployments);
    console.log(
      `  UserRegistry deployed: ${userRegistryAddress} | ${buildSepoliaEtherscanTxUrl(txHash)}`,
    );
  } else {
    console.log(`UserRegistry already configured: ${userRegistryAddress}`);
  }

  // 3. Register parent `.eth` name via ENSv2 ETHRegistrar + MockUSDC if available
  const currentParentOwner = await publicClient
    .readContract({
      address: ethRegistryAddr,
      abi: PERMISSIONED_REGISTRY_ABI,
      functionName: "findOwner",
      args: [parentLabel],
    })
    .catch(() => zeroAddress);

  if (currentParentOwner.toLowerCase() === ownerAddr.toLowerCase()) {
    console.log(`${fullParentName} is already owned by ${ownerAddr}!`);
    deployments.sepolia.wardVaultNamespace.parentName = fullParentName;
    saveDeployments(deployments);
  } else {
    const available = await publicClient.readContract({
      address: ethRegistrarAddr,
      abi: ETH_REGISTRAR_ABI,
      functionName: "isAvailable",
      args: [parentLabel],
    });
    if (!available) {
      throw new Error(
        `${fullParentName} is not available (owned by ${currentParentOwner}). Set a fresh ENS_PARENT_NAMESPACE in .env.local.`,
      );
    }

    const duration = 31_536_000n; // 1 year
    const [base, premium] = await publicClient.readContract({
      address: ethRegistrarAddr,
      abi: ETH_REGISTRAR_ABI,
      functionName: "getRegisterPrice",
      args: [parentLabel, duration, mockUsdcAddr],
    });
    const totalPrice = base + premium;
    console.log(`Registration price for ${fullParentName}: ${totalPrice.toString()} MockUSDC units`);

    // Mint free Sepolia MockUSDC if needed
    const usdcBal = await publicClient.readContract({
      address: mockUsdcAddr,
      abi: MOCK_USDC_ABI,
      functionName: "balanceOf",
      args: [ownerAddr],
    });
    if (usdcBal < totalPrice) {
      const mintAmount = totalPrice * 5n;
      console.log(`Minting ${mintAmount.toString()} MockUSDC to ${ownerAddr}...`);
      const mintTx = await ownerWallet.writeContract({
        address: mockUsdcAddr,
        abi: MOCK_USDC_ABI,
        functionName: "mint",
        args: [ownerAddr, mintAmount],
      });
      await publicClient.waitForTransactionReceipt({ hash: mintTx });
      console.log(`  MockUSDC minted: ${buildSepoliaEtherscanTxUrl(mintTx)}`);
    }

    // Approve ETHRegistrar
    const allowance = await publicClient.readContract({
      address: mockUsdcAddr,
      abi: MOCK_USDC_ABI,
      functionName: "allowance",
      args: [ownerAddr, ethRegistrarAddr],
    });
    if (allowance < totalPrice) {
      const approveTx = await ownerWallet.writeContract({
        address: mockUsdcAddr,
        abi: MOCK_USDC_ABI,
        functionName: "approve",
        args: [ethRegistrarAddr, totalPrice * 2n],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveTx });
      console.log(`  MockUSDC approved: ${buildSepoliaEtherscanTxUrl(approveTx)}`);
    }

    // Commit-Reveal registration
    const secret = `0x${crypto.randomBytes(32).toString("hex")}` as Hex;
    const commitment = await publicClient.readContract({
      address: ethRegistrarAddr,
      abi: ETH_REGISTRAR_ABI,
      functionName: "makeCommitment",
      args: [
        parentLabel,
        ownerAddr,
        secret,
        userRegistryAddress,
        resolverAddress,
        duration,
        zeroHash,
      ],
    });

    const minAge = await publicClient.readContract({
      address: ethRegistrarAddr,
      abi: ETH_REGISTRAR_ABI,
      functionName: "MIN_COMMITMENT_AGE",
    });

    const commitTx = await ownerWallet.writeContract({
      address: ethRegistrarAddr,
      abi: ETH_REGISTRAR_ABI,
      functionName: "commit",
      args: [commitment],
    });
    await publicClient.waitForTransactionReceipt({ hash: commitTx });
    console.log(`  Commit submitted: ${buildSepoliaEtherscanTxUrl(commitTx)}`);

    const waitSecs = Number(minAge) + 8;
    console.log(`  Waiting ${waitSecs}s for ENSv2 MIN_COMMITMENT_AGE (${minAge}s)...`);
    await sleep(waitSecs * 1000);

    const registerTx = await ownerWallet.writeContract({
      address: ethRegistrarAddr,
      abi: ETH_REGISTRAR_ABI,
      functionName: "register",
      args: [
        parentLabel,
        ownerAddr,
        secret,
        userRegistryAddress,
        resolverAddress,
        duration,
        mockUsdcAddr,
        zeroHash,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: registerTx });
    deployments.sepolia.wardVaultNamespace.parentName = fullParentName;
    saveDeployments(deployments);
    console.log(
      `  Registered ${fullParentName}! Tx: ${buildSepoliaEtherscanTxUrl(registerTx)} | ${buildEnsAppUrl(fullParentName)}`,
    );
  }

  // Ensure parent `wardvault.eth` points to our UserRegistry & PermissionedResolver and has profile records
  const currentSubreg = await publicClient.readContract({
    address: ethRegistryAddr,
    abi: PERMISSIONED_REGISTRY_ABI,
    functionName: "getSubregistry",
    args: [parentLabel],
  });
  const labelhash = BigInt(keccak256(stringToHex(parentLabel)));
  if (currentSubreg.toLowerCase() !== userRegistryAddress.toLowerCase()) {
    const tx = await ownerWallet.writeContract({
      address: ethRegistryAddr,
      abi: PERMISSIONED_REGISTRY_ABI,
      functionName: "setSubregistry",
      args: [labelhash, userRegistryAddress],
    });
    await publicClient.waitForTransactionReceipt({ hash: tx });
    console.log(`  Attached UserRegistry via setSubregistry: ${buildSepoliaEtherscanTxUrl(tx)}`);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://wardvault.vercel.app";
  const parentDns = encodeDnsName(fullParentName);
  const parentMetaTx = await ownerWallet.writeContract({
    address: resolverAddress,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "multicall",
    args: [
      [
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setAddress",
          args: [parentDns, 60n, ownerAddr],
        }),
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setText",
          args: [
            parentDns,
            "description",
            "WardVault — Glass-Box, Dual-Walled Autonomous DeFi Agent Fleet (Hedera + ENSv2)",
          ],
        }),
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setText",
          args: [parentDns, "url", appUrl],
        }),
      ],
    ],
  });
  await publicClient.waitForTransactionReceipt({ hash: parentMetaTx });

  // 4. Fund Trader Agent-1 EOA with small Sepolia ETH gas (for live EAC ROLE_SET_TEXT updates)
  const agentBal = await publicClient.getBalance({ address: agentAcc.address });
  if (agentBal < parseEther("0.005")) {
    console.log(`Dripping 0.02 Sepolia ETH to Trader Agent-1 (${agentAcc.address}) for live EAC gas...`);
    const fundTx = await ownerWallet.sendTransaction({
      to: agentAcc.address,
      value: parseEther("0.02"),
    });
    await publicClient.waitForTransactionReceipt({ hash: fundTx });
    console.log(`  Funded agent gas: ${buildSepoliaEtherscanTxUrl(fundTx)}`);
  } else {
    console.log(`Trader Agent-1 Sepolia balance: ${formatEther(agentBal)} ETH`);
  }

  // 5. Spawn trader-1.wardvault.eth with full ENSIP-25/26/28/31 + scoped EAC ROLE_SET_TEXT
  const trader1Id = deployments.hederaTestnet.wardVault.trader1AgentId!;
  const agentPk = normalizeHexKey(
    process.env.SEPOLIA_AGENT_PRIVATE_KEY || process.env.HEDERA_AGENT_PRIVATE_KEY!,
    "HEDERA_AGENT_PRIVATE_KEY",
  );
  console.log(`Spawning trader-1.${fullParentName} (ERC-8004 #${trader1Id})...`);
  const t1 = await spawnEnsSubnameAgent({
    label: "trader-1",
    agentAddress: agentAcc.address,
    agentId: trader1Id,
    agentContext: `WardVault Trader Agent 1 — Dual-walled autonomous DeFi rebalancing agent on Hedera Testnet (WardVault ${deployments.hederaTestnet.wardVault.vaultAddress}). Protected by Wall 1 Isolation Ward + Wall 2 On-Chain Guardrails. ERC-8004 Agent #${trader1Id}.`,
    mcpEndpoint: `${appUrl}/api/mcp`,
    webEndpoint: appUrl,
    signerPrivateKeyForConsent: agentPk,
    includeEnsip31: true,
    grantStatusEacRole: true,
  });
  deployments.sepolia.wardVaultNamespace.trader1EnsName = t1.ensName;
  saveDeployments(deployments);
  console.log(`  trader-1 spawned! Records Tx: ${t1.etherscanUrl}`);
  if (t1.registryTxHash) console.log(`    Registry Tx: ${buildSepoliaEtherscanTxUrl(t1.registryTxHash)}`);
  if (t1.eacTxHash) console.log(`    EAC Grant Tx: ${buildSepoliaEtherscanTxUrl(t1.eacTxHash)}`);

  // 6. Spawn signals.wardvault.eth with full ENSIP-25/26/28/31
  const signalsId = deployments.hederaTestnet.wardVault.signalsAgentId!;
  const signalPk = normalizeHexKey(
    process.env.HEDERA_SIGNAL_PRIVATE_KEY!,
    "HEDERA_SIGNAL_PRIVATE_KEY",
  );
  console.log(`Spawning signals.${fullParentName} (ERC-8004 #${signalsId})...`);
  const sig = await spawnEnsSubnameAgent({
    label: "signals",
    agentAddress: signalAcc.address,
    agentId: signalsId,
    agentContext: `WardVault Risk Signal Agent — x402 v2 monetized HBAR/BTC volatility oracle settling on Hedera Testnet via Blocky402. ERC-8004 Agent #${signalsId}.`,
    mcpEndpoint: `${appUrl}/api/mcp`,
    a2aEndpoint: `${appUrl}/api/signals/risk`,
    webEndpoint: appUrl,
    signerPrivateKeyForConsent: signalPk,
    includeEnsip31: true,
    grantStatusEacRole: false,
  });
  deployments.sepolia.wardVaultNamespace.signalsEnsName = sig.ensName;
  saveDeployments(deployments);
  console.log(`  signals spawned! Records Tx: ${sig.etherscanUrl}`);
  if (sig.registryTxHash) console.log(`    Registry Tx: ${buildSepoliaEtherscanTxUrl(sig.registryTxHash)}`);

  // 7. Live end-to-end verification via UniversalResolverV2
  console.log("\nVerifying live cross-chain resolution via Sepolia UniversalResolverV2...");
  const [p1, p2] = await Promise.all([
    resolveAgentEnsProfile(t1.ensName),
    resolveAgentEnsProfile(sig.ensName),
  ]);
  console.log("trader-1 profile:", JSON.stringify(p1, null, 2));
  console.log("signals profile:", JSON.stringify(p2, null, 2));

  console.log("\n=== SEPOLIA ENSv2 SUMMARY ===");
  console.log(`Parent:   ${fullParentName} -> ${buildEnsAppUrl(fullParentName)}`);
  console.log(`Registry: ${userRegistryAddress} -> ${buildSepoliaEtherscanAddressUrl(userRegistryAddress)}`);
  console.log(`Resolver: ${resolverAddress} -> ${buildSepoliaEtherscanAddressUrl(resolverAddress)}`);
  console.log(`Trader-1: ${t1.ensName} -> ${buildEnsAppUrl(t1.ensName)}`);
  console.log(`Signals:  ${sig.ensName} -> ${buildEnsAppUrl(sig.ensName)}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
