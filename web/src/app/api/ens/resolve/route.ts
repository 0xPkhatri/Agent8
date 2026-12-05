import type { NextRequest } from "next/server";
import { z } from "zod";
import { buildEnsAppUrl, resolveAgentEnsProfile } from "@/lib/ens";
import { loadDeployments } from "@/lib/hedera";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  name: z
    .string()
    .min(4)
    .max(255)
    .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/, "Must be a valid lowercase .eth name"),
});

export async function GET(request: NextRequest) {
  const deployments = loadDeployments();
  const defaultName =
    deployments.sepolia.wardVaultNamespace.trader1EnsName || "trader-1.wardvault.eth";
  const rawName = (request.nextUrl.searchParams.get("name") || defaultName)
    .trim()
    .toLowerCase();

  const parsed = querySchema.safeParse({ name: rawName });
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid ENS name query parameter", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const profile = await resolveAgentEnsProfile(parsed.data.name);
    return Response.json({
      profile,
      sepoliaExplorerUrl: buildEnsAppUrl(profile.ensName),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "ENS resolution failed" },
      { status: 500 },
    );
  }
}
