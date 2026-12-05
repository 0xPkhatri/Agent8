import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  type Account,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

/** ENSv2 Role Bitmaps (verified against official contracts-v2 @ 5026725d) */
export const ENSV2_ALL_ROLES =
  0x1111111111111111111111111111111111111111111111111111111111111111n;
export const RESOLVER_ROLE_SET_TEXT = 1n << 4n;
export const REGISTRY_ROLE_SET_SUBREGISTRY = 1n << 20n;
export const REGISTRY_ROLE_SET_RESOLVER = 1n << 24n;
export const REGISTRY_ROLE_RENEW = 1n << 16n;
export const REGISTRY_ROLE_CAN_TRANSFER_ADMIN = (1n << 28n) << 128n;

export const MOCK_USDC_ABI = parseAbi([
  "function mint(address to, uint256 amount) external",
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function balanceOf(address account) external view returns (uint256)",
  "function allowance(address owner, address spender) external view returns (uint256)",
  "function decimals() external view returns (uint8)",
]);

export const ETH_REGISTRAR_ABI = parseAbi([
  "function isAvailable(string label) external view returns (bool)",
  "function MIN_COMMITMENT_AGE() external view returns (uint256)",
  "function MIN_REGISTER_DURATION() external view returns (uint64)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) external view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) external pure returns (bytes32)",
  "function commitmentAt(bytes32 commitment) external view returns (uint64)",
  "function commit(bytes32 commitment) external",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) external returns (uint256 tokenId)",
]);

export const VERIFIABLE_FACTORY_ABI = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) external returns (address proxy)",
  "function verifyContract(address proxy) external view returns (address implementation)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);

export const PERMISSIONED_REGISTRY_ABI = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants) external",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) external returns (uint256 tokenId)",
  "function setSubregistry(uint256 anyId, address subregistry) external",
  "function setResolver(uint256 anyId, address resolver) external",
  "function getState(uint256 anyId) external view returns ((uint8 status, uint64 expiry, address latestOwner, uint256 tokenId, uint256 resource))",
  "function findTokenId(string label) external view returns (uint256)",
  "function findOwner(string label) external view returns (address)",
  "function getResolver(string label) external view returns (address)",
  "function getSubregistry(string label) external view returns (address)",
  "function grantRoles(uint256 anyId, uint256 roleBitmap, address account) external returns (bool)",
  "function revokeRoles(uint256 anyId, uint256 roleBitmap, address account) external returns (bool)",
  "function unregister(uint256 anyId) external",
]);

export const PERMISSIONED_RESOLVER_ABI = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls) external",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes) external",
  "function setText(bytes name, string key, string value) external",
  "function setData(bytes name, string key, bytes value) external",
  "function multicall(bytes[] data) external returns (bytes[] results)",
  "function grantSetterRoles(bytes setter, address account) external returns (bool)",
  "function grantRoles(uint256 resource, uint256 roleBitmap, address account) external returns (bool)",
  "function revokeRoles(uint256 resource, uint256 roleBitmap, address account) external returns (bool)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) external view returns (bool)",
  "function resolve(bytes name, bytes data) external view returns (bytes)",
]);

export const UNIVERSAL_RESOLVER_V2_ABI = parseAbi([
  "function resolve(bytes name, bytes data) external view returns (bytes result, address resolver)",
  "function findResolver(bytes name) external view returns (address resolver, bytes32 node, uint256 resolverOffset)",
]);

export const STANDARD_RESOLVER_READ_ABI = parseAbi([
  "function addr(bytes32 node) external view returns (address)",
  "function addr(bytes32 node, uint256 coinType) external view returns (bytes)",
  "function text(bytes32 node, string key) external view returns (string)",
  "function data(bytes32 node, string key) external view returns (bytes)",
]);

export function normalizeHexKey(raw: string, envName: string): Hex {
  const trimmed = raw.trim();
  const prefixed = trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(prefixed)) {
    throw new Error(`${envName} must be a 32-byte hex private key`);
  }
  return prefixed as Hex;
}

export function getSepoliaRpcUrl(): string {
  const rpc = process.env.SEPOLIA_RPC_URL?.trim();
  if (!rpc) {
    throw new Error("Missing SEPOLIA_RPC_URL in environment");
  }
  return rpc;
}

export function getSepoliaPublicClient() {
  return createPublicClient({
    chain: sepolia,
    transport: http(getSepoliaRpcUrl()),
  });
}

export function getSepoliaAccount(role: "owner" | "agent" | "signal"): Account {
  if (role === "owner") {
    const pk = process.env.SEPOLIA_OWNER_PRIVATE_KEY;
    if (!pk) throw new Error("Missing SEPOLIA_OWNER_PRIVATE_KEY in environment");
    return privateKeyToAccount(normalizeHexKey(pk, "SEPOLIA_OWNER_PRIVATE_KEY"));
  }
  if (role === "agent") {
    // Prefer dedicated SEPOLIA_AGENT_PRIVATE_KEY; fall back to Trader Agent-1's cross-chain ECDSA key
    const pk = process.env.SEPOLIA_AGENT_PRIVATE_KEY || process.env.HEDERA_AGENT_PRIVATE_KEY;
    if (!pk) {
      throw new Error("Missing SEPOLIA_AGENT_PRIVATE_KEY (or HEDERA_AGENT_PRIVATE_KEY) in environment");
    }
    return privateKeyToAccount(normalizeHexKey(pk, "SEPOLIA_AGENT_PRIVATE_KEY"));
  }
  const pk = process.env.HEDERA_SIGNAL_PRIVATE_KEY;
  if (!pk) throw new Error("Missing HEDERA_SIGNAL_PRIVATE_KEY in environment");
  return privateKeyToAccount(normalizeHexKey(pk, "HEDERA_SIGNAL_PRIVATE_KEY"));
}

export function getSepoliaWalletClient(role: "owner" | "agent" | "signal" = "owner") {
  const account = getSepoliaAccount(role);
  return createWalletClient({
    account,
    chain: sepolia,
    transport: http(getSepoliaRpcUrl()),
  });
}

export function buildSepoliaEtherscanTxUrl(txHash: string): string {
  return `https://sepolia.etherscan.io/tx/${txHash}`;
}

export function buildSepoliaEtherscanAddressUrl(address: Address): string {
  return `https://sepolia.etherscan.io/address/${address}`;
}

export function buildEnsAppUrl(ensName: string): string {
  return `https://sepolia.app.ens.domains/${ensName}`;
}
