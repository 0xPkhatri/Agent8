import { deploymentsConfigSchema } from "./schemas.js";
import type { DeploymentsConfig } from "./types.js";

export function parseDeploymentsConfig(raw: unknown): DeploymentsConfig {
  return deploymentsConfigSchema.parse(raw);
}
