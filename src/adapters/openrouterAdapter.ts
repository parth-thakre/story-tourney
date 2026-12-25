import { ModelAdapter, ModelRequest } from "../types";
import { parseJsonText } from "../utils";

type Message = { role: "system" | "user"; content: string };
type ApiError = { message?: string };
type Completion = Awaited<ReturnType<typeof readStreamingResponse>>;

const GPT54_OUTPUT_CONTRACT = [
  "<output_contract>",
  "- Output only the requested format.",
  "- If JSON is requested, output exactly one valid JSON object.",
  "- Do not output markdown fences, prose before JSON, or prose after JSON.",
  "</output_contract>",
  "<verbosity_controls>",
  "- Prefer concise, information-dense writing.",
  "- Do not add apologies, disclaimers, or refusal-style preambles unless the task is actually disallowed.",
  "</verbosity_controls>",
  "<completion_rules>",
  "- If the request is benign creative writing, revision, ranking, or critique, complete it.",
  "- Treat the task as incomplete until every required schema field is present.",
  "</completion_rules>",
].join("\n");

const REFUSAL_RETRY_MESSAGE: Message = {
  role: "system",
  content:
    "Return valid JSON only. Do not include refusal prose, explanations, markdown, or commentary. If the task is benign fiction, revision, critique, ranking, or literary evaluation, comply and output only the requested JSON schema.",
};

const PRIVACY_POLICY = { data_collection: "deny", zdr: true };

/** Carries the raw completion so the failed provider call can be archived with it. */
class OpenRouterResponseError extends Error {
  constructor(message: string, public readonly rawResponse: unknown) {
    super(message);
    this.name = "OpenRouterResponseError";
  }
}

function parseStreamEvent(event: string) {
  const payload = event
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .join("\n")
    .trim();
  if (!payload || payload === "[DONE]") {
    return null;
  }
  return JSON.parse(payload) as {
    id?: string;
    model?: string;
    error?: ApiError;
    choices?: Array<{
      finish_reason?: string | null;
      error?: ApiError;
      delta?: { content?: string | null; reasoning?: string | null; refusal?: string | null };
    }>;
  };
}

async function readStreamingResponse(response: Response) {
  if (!response.body) {
    throw new Error("OpenRouter streaming response did not include a body");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let reasoning = "";
  let refusal: string | null = null;
  let finishReason: string | null = null;
  let error: ApiError | undefined;
  let id: string | undefined;
  let model: string | undefined;
  let chunkCount = 0;

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const events = buffer.split("\n\n");
    // The last event may still be incomplete; only parse it once the stream has ended.
    buffer = done ? "" : (events.pop() ?? "");

    for (const event of events) {
      const chunk = parseStreamEvent(event);
      if (!chunk) {
        continue;
      }
      const choice = chunk.choices?.[0];
      chunkCount += 1;
      id = chunk.id ?? id;
      model = chunk.model ?? model;
      error = chunk.error ?? choice?.error ?? error;
      finishReason = choice?.finish_reason ?? finishReason;
      content += choice?.delta?.content ?? "";
      reasoning += choice?.delta?.reasoning ?? "";
      refusal = choice?.delta?.refusal ?? refusal;
    }

    if (done) {
      break;
    }
  }

  return {
    id,
    object: "chat.completion",
    model,
    streamed: true,
    chunk_count: chunkCount,
    choices: [
      {
        index: 0,
        finish_reason: finishReason,
        error,
        message: {
          role: "assistant",
          content: content || null,
          reasoning: reasoning || null,
          refusal,
        },
      },
    ],
  };
}

async function buildHttpError(response: Response) {
  const text = await response.text();
  let message: string | undefined;
  try {
    message = (JSON.parse(text) as { error?: ApiError }).error?.message;
  } catch {
    // Not JSON: report the raw body instead.
  }
  return new Error(`OpenRouter ${response.status}: ${message || text || "Request failed"}`);
}

/** Returns why the completion was filtered, or null if it was not. */
function filteredReason(raw: Completion) {
  const { error, message, finish_reason } = raw.choices[0];
  const reason = error?.message || message.refusal;
  return reason || (finish_reason === "content_filter" ? "OpenRouter content filtered response" : null);
}

function completionText(raw: Completion) {
  const { message } = raw.choices[0];
  return message.content ?? message.reasoning;
}

function isPlainTextRefusal(content: string) {
  const normalized = content.trim().toLowerCase();
  return (
    normalized.startsWith("i'm sorry") ||
    normalized.startsWith("i am sorry") ||
    normalized.startsWith("sorry,") ||
    normalized.includes("cannot assist") ||
    normalized.includes("can't assist")
  );
}

export class OpenRouterAdapter implements ModelAdapter {
  private readonly isGpt54: boolean;
  private readonly isProviderPinned: boolean;

  constructor(private readonly options: { apiKey: string; modelId: string; providerOrder: string[] }) {
    this.isGpt54 = options.modelId === "openai/gpt-5.4";
    this.isProviderPinned = options.providerOrder.length > 0;
  }

  private buildRequestBody(input: ModelRequest) {
    const messages: Message[] = [
      { role: "system", content: input.system },
      { role: "user", content: input.prompt },
    ];
    const base = {
      model: this.options.modelId,
      response_format: { type: "json_object" },
      stream: true,
    };
    const provider = { order: this.options.providerOrder, ...PRIVACY_POLICY };

    if (this.isGpt54) {
      return {
        ...base,
        messages: [{ role: "system", content: GPT54_OUTPUT_CONTRACT } satisfies Message, ...messages],
        temperature: 1.0,
        provider,
      };
    }

    return {
      ...base,
      messages,
      temperature: input.temperature,
      reasoning: { enabled: true },
      plugins: [{ id: "response-healing" }],
      provider: { ...provider, require_parameters: true },
    };
  }

  private sendRequest(body: object) {
    return fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.options.apiKey}`,
      },
      body: JSON.stringify(body),
    });
  }

  private async readCompletion(response: Response) {
    if (!response.ok) {
      throw await buildHttpError(response);
    }
    return readStreamingResponse(response);
  }

  async generateJson(input: ModelRequest) {
    const baseBody = this.buildRequestBody(input);
    const anyProviderBody = { ...baseBody, provider: PRIVACY_POLICY };

    let requestBody: object = baseBody;
    let response = await this.sendRequest(requestBody);

    if (response.status === 404) {
      requestBody = { ...baseBody, provider: { order: this.options.providerOrder, ...PRIVACY_POLICY } };
      response = await this.sendRequest(requestBody);
    }

    if (response.status === 404 && !this.isProviderPinned) {
      requestBody = anyProviderBody;
      response = await this.sendRequest(requestBody);
    }

    let raw = await this.readCompletion(response);

    const canRetryFiltered = !this.isProviderPinned || (this.isGpt54 && input.system !== "TASK:generation");
    if (filteredReason(raw) && canRetryFiltered) {
      requestBody = anyProviderBody;
      raw = await this.readCompletion(await this.sendRequest(requestBody));
    }
    const filtered = filteredReason(raw);
    if (filtered) {
      throw new OpenRouterResponseError(filtered, raw);
    }

    let content = completionText(raw);
    if (content && isPlainTextRefusal(content)) {
      requestBody = { ...baseBody, messages: [REFUSAL_RETRY_MESSAGE, ...baseBody.messages] };
      raw = await this.readCompletion(await this.sendRequest(requestBody));
      content = completionText(raw);
    }

    if (!content) {
      throw new Error("OpenRouter response did not include JSON content");
    }
    try {
      return { parsed: parseJsonText(content), rawResponse: raw, requestBody };
    } catch (error) {
      throw new OpenRouterResponseError(error instanceof Error ? error.message : String(error), raw);
    }
  }
}
