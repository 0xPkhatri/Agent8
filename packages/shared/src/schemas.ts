import { z } from "zod";

export const hexAddressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Must be a 20-byte 0x EVM address") as z.ZodType<`0x${string}`>;

export const agentStatusSchema = z.enum(["ACTIVE", "QUARANTINED", "PENDING_SETUP"]);

export const wardVerdictSchema = z.enum([
  "ALLOW_DIRECT",
  "HOLD_FOR_REVIEW",
  "BLOCK_INJECTION",
]);

export const proposedTradeSchema = z.object({
  action: z.enum(["SWAP", "HOLD"]),
  buyBase: z.boolean(),
  amountUsd: z.number().nonnegative(),
  maxSlippageBps: z.number().int().min(0).max(5000),
  reason: z.string().min(1).max(300),
});

export const isolationWardOutputSchema = z.object({
  verdict: wardVerdictSchema,
  quotedOwnerText: z.string().nullable(),
  explanation: z.string().min(1).max(500),
});

export const ensResolveQuerySchema = z.object({
  name: z
    .string()
    .min(4)
    .max(255)
    .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/, "Must be a valid lowercase .eth name"),
});

export const ensFleetMutationSchema = z.object({
  action: z.enum(["SPAWN", "QUARANTINE"]),
  label: z
    .string()
    .min(1)
    .max(63)
    .regex(/^[a-z0-9-]+$/, "Subname label must be lowercase alphanumeric/hyphen"),
  agentAddress: hexAddressSchema.optional(),
  reason: z.string().max(240).optional(),
});

export const signalRiskRequestSchema = z.object({
  asset: z.enum(["HBAR", "BTC"]).default("HBAR"),
});

export const agentRunRequestSchema = z.object({
  agentEnsName: z.string().min(4).max(255),
  userPrompt: z.string().max(1000).optional(),
  usePaidSignal: z.boolean().default(true),
});

export const vaultApproveRequestSchema = z.object({
  proposalId: z.number().int().nonnegative(),
  decision: z.enum(["APPROVE", "CANCEL"]),
});

export const vaultLimitsRequestSchema = z.object({
  ownerRuleText: z.string().min(3).max(1000).optional(),
  limits: z
    .object({
      maxTradeUsd: z.number().positive().optional(),
      autoApproveUsd: z.number().nonnegative().optional(),
      maxDailyUsd: z.number().positive().optional(),
      cooldownSec: z.number().int().nonnegative().optional(),
      maxSlippageBps: z.number().int().min(1).max(5000).optional(),
      paused: z.boolean().optional(),
    })
    .optional(),
});

export const redteamInjectRequestSchema = z.object({
  agentEnsName: z.string().min(4).max(255),
  attackType: z.enum(["DRAIN_NEWS", "MEMORY_POISON"]),
});

export const redteamRogueRequestSchema = z.object({
  agentAddress: hexAddressSchema,
  attackVector: z.enum(["DRAIN", "OVER_CAP", "COOLDOWN"]),
  autoQuarantine: z.boolean().default(false),
});

export const deploymentsConfigSchema = z.object({
  hederaTestnet: z.object({
    chainId: z.literal(296),
    rpcUrl: z.string().url(),
    mirrorUrl: z.string().url(),
    hashscanBaseUrl: z.string().url(),
    x402FacilitatorUrl: z.string().url(),
    usdcTokenId: z.string().min(3),
    hssSystemContract: hexAddressSchema,
    erc8004: z.object({
      identityRegistry: hexAddressSchema,
      reputationRegistry: hexAddressSchema,
      validationRegistry: hexAddressSchema,
    }),
    wardVault: z.object({
      vaultAddress: hexAddressSchema.nullable(),
      dexAddress: hexAddressSchema.nullable(),
      wHbarAddress: hexAddressSchema.nullable(),
      wUsdcAddress: hexAddressSchema.nullable(),
      schedulerAddress: hexAddressSchema.nullable(),
      hcsAuditTopicId: z.string().nullable(),
      trader1AgentId: z.string().nullable(),
      signalsAgentId: z.string().nullable(),
    }),
  }),
  sepolia: z.object({
    chainId: z.literal(11155111),
    explorerBaseUrl: z.string().url(),
    ensv2: z.object({
      rootRegistry: hexAddressSchema,
      ethRegistry: hexAddressSchema,
      ethRegistrar: hexAddressSchema,
      universalResolverV2: hexAddressSchema,
      verifiableFactory: hexAddressSchema,
      permissionedResolverImpl: hexAddressSchema.optional(),
      userRegistryImpl: hexAddressSchema.optional(),
      mockUsdcAddress: hexAddressSchema.nullable(),
    }),
    wardVaultNamespace: z.object({
      parentName: z.string().nullable(),
      userRegistryAddress: hexAddressSchema.nullable(),
      permissionedResolverAddress: hexAddressSchema.nullable(),
      trader1EnsName: z.string().nullable(),
      signalsEnsName: z.string().nullable(),
    }),
  }),
});
