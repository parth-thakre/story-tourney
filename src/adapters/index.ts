import { getModelConfig } from "../config";
import { ModelAdapter, ModelKey } from "../types";
import { MockModelAdapter } from "./mockAdapter";
import { OpenRouterAdapter } from "./openrouterAdapter";

export function createModelAdapter(modelKey: ModelKey): ModelAdapter {
  const { apiKey, providerModelId, providerOrder } = getModelConfig(modelKey);
  return apiKey
    ? new OpenRouterAdapter({ apiKey, modelId: providerModelId, providerOrder })
    : new MockModelAdapter(modelKey);
}
