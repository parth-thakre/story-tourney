import path from "node:path";
import { ModelKey, ModelRegistryEntry } from "./types";
import { StoredModelDefinition, getSecureSettings } from "./secureSettings";

const APP_ROOT = path.resolve(__dirname, "..");

const DEFAULT_MODELS: StoredModelDefinition[] = [
  {
    modelKey: "sonnet",
    displayName: "claude-sonnet-4.6",
    providerModelId: "anthropic/claude-sonnet-4.6",
    providerOrder: ["google-vertex/us-east5"],
  },
  {
    modelKey: "gpt",
    displayName: "gpt-5.4",
    providerModelId: "openai/gpt-5.4",
    providerOrder: ["azure"],
  },
  {
    modelKey: "glm5",
    displayName: "GLM-5",
    providerModelId: "z-ai/glm-5",
    providerOrder: ["venice/fp8"],
  },
  {
    modelKey: "kimi-k25",
    displayName: "kimi-k2-0905",
    providerModelId: "moonshotai/kimi-k2-0905",
    providerOrder: ["groq"],
  },
];

export const HOST = process.env.HOST ?? "127.0.0.1";
export const PORT = Number.parseInt(process.env.PORT ?? "9966", 10);
const rawDbPath = process.env.DB_PATH ?? path.join("data", "story-tourney.sqlite");
export const DB_PATH = path.isAbsolute(rawDbPath) ? rawDbPath : path.join(APP_ROOT, rawDbPath);

export function getModelConfig(modelKey: ModelKey): ModelRegistryEntry {
  const config = getModelRegistry().find((model) => model.modelKey === modelKey);
  if (!config) {
    throw new Error(`Unknown model: ${modelKey}`);
  }
  return config;
}

export function getModelRegistry(): ModelRegistryEntry[] {
  const { openrouterApiKey: apiKey, models } = getSecureSettings();
  return (models.length > 0 ? models : DEFAULT_MODELS).map((model) => ({
    modelKey: model.modelKey,
    displayName: model.displayName,
    provider: apiKey ? "openrouter" : "mock",
    providerModelId: model.providerModelId,
    providerOrder: model.providerOrder,
    apiKey,
  }));
}
