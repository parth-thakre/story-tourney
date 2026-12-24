import express from "express";
import { HOST, PORT, getModelConfig, getModelRegistry } from "./config";
import { createTournamentSchema, retryTournamentSchema, updateApiKeySchema, updateModelsSchema } from "./validation";
import { repository } from "./repository";
import { startTournamentRun } from "./orchestrator";
import { buildMarkdownExport, buildPlainTextExport } from "./export";
import { getOpenRouterCatalog } from "./modelCatalog";
import { getSecureSettings, updateSecureSettings } from "./secureSettings";

const app = express();
let shuttingDown = false;

app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

function formatErrorForLog(error: unknown) {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return String(error);
}

app.get("/health", (_req, res) => {
  res.status(shuttingDown ? 503 : 200).json({ ok: !shuttingDown });
});

app.get("/api/models", (_req, res) => {
  res.json({
    models: publicModelRegistry(),
  });
});

app.get("/api/settings", (_req, res) => {
  const settings = getSecureSettings();
  res.json({
    hasOpenRouterApiKey: Boolean(settings.openrouterApiKey),
    models: publicModelRegistry(),
  });
});

app.put("/api/settings/openrouter-key", (req, res) => {
  const { apiKey } = updateApiKeySchema.parse(req.body);
  const settings = updateSecureSettings((current) => ({ ...current, openrouterApiKey: apiKey }));
  res.json({ hasOpenRouterApiKey: Boolean(settings.openrouterApiKey) });
});

app.put("/api/settings/models", async (req, res) => {
  const { models } = updateModelsSchema.parse(req.body);
  const catalogIds = new Set((await getOpenRouterCatalog()).map((model) => model.providerModelId));
  const unknownModel = models.find((model) => !catalogIds.has(model.providerModelId));
  if (unknownModel) {
    throw new Error(`Unknown OpenRouter model from models.dev: ${unknownModel.providerModelId}`);
  }
  updateSecureSettings((current) => ({ ...current, models }));
  res.json({ models: publicModelRegistry() });
});

function publicModelRegistry() {
  return getModelRegistry().map((model) => ({
    modelKey: model.modelKey,
    displayName: model.displayName,
    provider: model.provider,
    providerModelId: model.providerModelId,
  }));
}

app.get("/api/model-catalog/openrouter", async (_req, res) => {
  res.json({ models: await getOpenRouterCatalog() });
});

app.post("/api/tournaments", (req, res) => {
  const parsed = createTournamentSchema.parse(req.body);
  const tournamentId = repository.createTournament({
    ...parsed,
    genreHint: parsed.genreHint ?? null,
    selectedModels: parsed.selectedModels.map((modelKey) => getModelConfig(modelKey)),
  });
  startTournamentRun(tournamentId).catch((error) => {
    console.error(`Tournament run failed: ${formatErrorForLog(error)}`);
  });
  res.status(201).json(repository.buildTournamentView(tournamentId));
});

app.get("/api/tournaments", (_req, res) => {
  res.json({ tournaments: repository.listTournaments() });
});

app.get("/api/tournaments/:id", (req, res) => {
  res.json(repository.buildTournamentView(req.params.id));
});

app.post("/api/tournaments/:id/retry", (req, res) => {
  retryTournamentSchema.parse(req.body ?? {});
  startTournamentRun(req.params.id).catch((error) => {
    console.error(`Tournament retry failed: ${formatErrorForLog(error)}`);
  });
  res.json(repository.buildTournamentView(req.params.id));
});

app.get("/api/tournaments/:id/export", (req, res) => {
  // Build the body before setting the type, so a failed export still returns a JSON error.
  const isText = req.query.format === "txt";
  const body = isText ? buildPlainTextExport(req.params.id) : buildMarkdownExport(req.params.id);
  res.type(isText ? "text/plain" : "text/markdown").send(body);
});

// Express 5 forwards sync throws and rejected handlers here.
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : "Unknown error";
  res.status(400).json({ error: message });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`Story tournament backend listening on http://${HOST}:${PORT}`);
});

function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`${signal} received, shutting down Story Tourney backend`);
  server.close((error) => {
    if (error) {
      console.error("Failed to close HTTP server cleanly", error);
      process.exit(1);
    }
    process.exit(0);
  });

  setTimeout(() => {
    console.error("Forcing shutdown after timeout");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
