import { readVaultStateSnapshot } from "@/lib/hedera";
import { ownerRulesStore } from "@/lib/store/rules-store";


export async function GET() {
  try {
    const [vault, ownerRules] = await Promise.all([
      readVaultStateSnapshot(),
      ownerRulesStore.hydrateFromHcs(),
    ]);
    return Response.json({
      vault,
      ownerRules,
      memory: ownerRulesStore.getVerifiedMemory(),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to read vault state" },
      { status: 500 },
    );
  }
}
