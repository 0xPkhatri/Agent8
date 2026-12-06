import { deploymentsConfigSchema } from "./schemas";
import type { DeploymentsConfig } from "./types";

export function parseDeploymentsConfig(raw: unknown): DeploymentsConfig {
  return deploymentsConfigSchema.parse(raw);
}
