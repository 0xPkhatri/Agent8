import type { HexString } from "./types.js";

/**
 * ERC-7930 Interoperable Address & Chain Identifier Binary Codec
 *
 * Binary layout (big-endian):
 *   Version (2B: 0x0001)
 *   || ChainType (2B: 0x0000 for eip155)
 *   || ChainReferenceLength (1B)
 *   || ChainReference (N bytes, minimal big-endian uint for eip155)
 *   || AddressLength (1B: 0x14 for 20-byte EVM addr, 0x00 for Chain Identifier)
 *   || Address (M bytes)
 */

const ERC7930_VERSION = 0x0001;
const CHAIN_TYPE_EIP155 = 0x0000;

export interface DecodedErc7930Entry {
  version: number;
  chainType: number;
  chainId: number;
  address?: HexString;
}

function uintToMinimalBigEndianBytes(value: number): Uint8Array {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid positive integer chainId: ${value}`);
  }
  const hex = value.toString(16);
  const padded = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(padded.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error(`Invalid hex string: ${hex}`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): HexString {
  let out = "0x";
  for (const b of bytes) {
    out += b.toString(16).padStart(2, "0");
  }
  return out as HexString;
}

/** Encode an EIP-155 chain ID + optional 20-byte EVM address into ERC-7930 binary hex. */
export function encodeErc7930Evm(chainId: number, address?: HexString): HexString {
  const chainRef = uintToMinimalBigEndianBytes(chainId);
  const addrBytes = address ? hexToBytes(address) : new Uint8Array(0);
  if (address && addrBytes.length !== 20) {
    throw new Error(`EVM address must be 20 bytes, got ${addrBytes.length}`);
  }

  const totalLen = 2 + 2 + 1 + chainRef.length + 1 + addrBytes.length;
  const buf = new Uint8Array(totalLen);
  let offset = 0;

  // Version (0x0001)
  buf[offset++] = (ERC7930_VERSION >> 8) & 0xff;
  buf[offset++] = ERC7930_VERSION & 0xff;

  // ChainType (0x0000 = eip155)
  buf[offset++] = (CHAIN_TYPE_EIP155 >> 8) & 0xff;
  buf[offset++] = CHAIN_TYPE_EIP155 & 0xff;

  // ChainReferenceLength + ChainReference
  buf[offset++] = chainRef.length;
  buf.set(chainRef, offset);
  offset += chainRef.length;

  // AddressLength + Address
  buf[offset++] = addrBytes.length;
  buf.set(addrBytes, offset);

  return bytesToHex(buf);
}

/** Encode an EIP-155 chain ID only (AddressLength = 0x00) for ENSIP-28 & ENSIP-31 native assets. */
export function encodeErc7930ChainId(chainId: number): HexString {
  return encodeErc7930Evm(chainId);
}

/** Decode a single ERC-7930 entry from bytes at offset, returning entry + next offset. */
function decodeEntryAt(bytes: Uint8Array, startOffset: number): {
  entry: DecodedErc7930Entry;
  nextOffset: number;
} {
  if (startOffset + 6 > bytes.length) {
    throw new Error("Truncated ERC-7930 header");
  }
  let offset = startOffset;
  const version = (bytes[offset] << 8) | bytes[offset + 1];
  offset += 2;
  const chainType = (bytes[offset] << 8) | bytes[offset + 1];
  offset += 2;

  const chainRefLen = bytes[offset++];
  if (offset + chainRefLen >= bytes.length) {
    throw new Error("Truncated ERC-7930 chainReference");
  }
  const chainRefBytes = bytes.slice(offset, offset + chainRefLen);
  offset += chainRefLen;

  const addrLen = bytes[offset++];
  if (chainRefLen === 0 && addrLen === 0) {
    throw new Error("Invalid ERC-7930 entry: both chainReferenceLength and addressLength are 0");
  }
  if (offset + addrLen > bytes.length) {
    throw new Error("Truncated ERC-7930 address");
  }
  const addrBytes = bytes.slice(offset, offset + addrLen);
  offset += addrLen;

  let chainId = 0;
  for (const b of chainRefBytes) {
    chainId = chainId * 256 + b;
  }

  return {
    entry: {
      version,
      chainType,
      chainId,
      address: addrLen > 0 ? bytesToHex(addrBytes) : undefined,
    },
    nextOffset: offset,
  };
}

/** Decode a single ERC-7930 hex string. */
export function decodeErc7930(hex: HexString): DecodedErc7930Entry {
  const bytes = hexToBytes(hex);
  const { entry, nextOffset } = decodeEntryAt(bytes, 0);
  if (nextOffset !== bytes.length) {
    throw new Error(`Trailing bytes after ERC-7930 entry (${bytes.length - nextOffset} bytes)`);
  }
  return entry;
}

/**
 * ENSIP-25 Text Record Key:
 *   agent-registration[<erc7930Registry>][<agentId>]
 */
export function buildEnsip25Key(
  chainId: number,
  registryAddress: HexString,
  agentId: string | number,
): string {
  const erc7930Registry = encodeErc7930Evm(chainId, registryAddress);
  return `agent-registration[${erc7930Registry}][${agentId}]`;
}

/**
 * Legacy helper preserved for backwards compatibility.
 */
export function buildEnsip28Key(chainId: number, index = 0): string {
  const erc7930Chain = encodeErc7930ChainId(chainId);
  return `account[${erc7930Chain}][${index}]`;
}

/**
 * Official ENSIP-28 Arbitrary Data Record Keys (ENSIP-24 `data()` / `setData()`):
 * - Listing: `accounts[<chain-id>]` -> abi.encode(address account1, ...)
 * - Proof:   `accounts[<chain-id>][<lowercase-0x-account>]` -> abi.encode(uint256 expiresAt, bytes signature)
 * - Chains:  `accounts-chains` -> abi.encode(uint256 chainId1, ...)
 */
export const ENSIP28_ACCOUNTS_CHAINS_KEY = "accounts-chains" as const;

export function buildEnsip28AccountsKey(chainId: number): string {
  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error(`Invalid positive integer chainId: ${chainId}`);
  }
  return `accounts[${chainId}]`;
}

export function buildEnsip28ProofKey(chainId: number, account: HexString): string {
  return `accounts[${chainId}][${account.toLowerCase()}]`;
}

/** ENSIP-31 Reserved Arbitrary Data Record Key (ENSIP-24 `data()` / `setData()`) */
export const ENSIP31_PAYMENT_PREFERENCE_KEY = "payment-preference" as const;

/**
 * ENSIP-31 Binary Encoder:
 * Concatenates zero or more ERC-7930 entries directly with NO delimiters (`E1 || E2 || ... || En`).
 */
export function encodeEnsip31PaymentPreferences(
  entries: Array<{ chainId: number; tokenAddress?: HexString }>,
): HexString {
  const chunks = entries.map((e) => hexToBytes(encodeErc7930Evm(e.chainId, e.tokenAddress)));
  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return bytesToHex(out);
}

/** ENSIP-31 Binary Decoder: parses concatenated delimiter-free ERC-7930 entries. */
export function decodeEnsip31PaymentPreferences(hex: HexString): DecodedErc7930Entry[] {
  const bytes = hexToBytes(hex);
  const entries: DecodedErc7930Entry[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const { entry, nextOffset } = decodeEntryAt(bytes, offset);
    entries.push(entry);
    offset = nextOffset;
  }
  return entries;
}

/**
 * DNS-Wire Name Encoder (RFC 1035), required by ENSv2 `PermissionedResolver` & `UniversalResolverV2`.
 * Example: "trader-1.wardvault.eth" -> 0x08<trader-1>09<wardvault>03<eth>00
 */
export function encodeDnsName(name: string): HexString {
  const normalized = name.trim().toLowerCase().replace(/\.$/, "");
  if (!normalized) {
    return "0x00";
  }
  const labels = normalized.split(".");
  const parts: Uint8Array[] = [];
  let totalLen = 1; // trailing 0x00 root label

  for (const label of labels) {
    const encoded = new TextEncoder().encode(label);
    if (encoded.length === 0 || encoded.length > 63) {
      throw new Error(`Invalid DNS label "${label}" in name "${name}"`);
    }
    const chunk = new Uint8Array(1 + encoded.length);
    chunk[0] = encoded.length;
    chunk.set(encoded, 1);
    parts.push(chunk);
    totalLen += chunk.length;
  }

  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  out[offset] = 0x00;
  return bytesToHex(out);
}
