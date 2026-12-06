export type AiProvider = "gemini" | "openrouter" | "groq" | "custom";

export const AI_PROVIDERS: readonly AiProvider[] = [
  "gemini",
  "openrouter",
  "groq",
  "custom",
];

export interface ProviderPreset {
  id: string;
  label: string;
}

export interface ProviderMeta {
  id: AiProvider;
  label: string;
  shortLabel: string;
  defaultModel: string;
  presets: readonly ProviderPreset[];
  keyPlaceholder: string;
  keyHelpUrl?: string;
  keyHelpLabel?: string;
  description: string;
}

export const DEFAULT_CUSTOM_BASE_URL = "https://api.openai.com/v1";

export const MAX_GEMINI_INLINE_PDF_BYTES = 15 * 1024 * 1024;

export const GEMINI_FALLBACK_MODELS: readonly string[] = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
];

export const PROVIDER_META: Record<AiProvider, ProviderMeta> = {
  gemini: {
    id: "gemini",
    label: "Gemini",
    shortLabel: "Gemini",
    defaultModel: "gemini-4-hydrogen",
    presets: [
      { id: "gemini-4-hydrogen", label: "gemini-4-hydrogen (Default)" },
      { id: "gemini-3.8-flash", label: "gemini-3.8-flash" },
      { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (Fastest)" },
    ],
    keyPlaceholder: "AIzaSy...",
    keyHelpUrl: "https://aistudio.google.com/apikey",
    keyHelpLabel: "Get free API key",
    description:
      "Direct browser requests to Google Gemini with automatic fallback during 503 high-demand spikes.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (Free Router)",
    shortLabel: "OpenRouter",
    defaultModel: "openrouter/free",
    presets: [
      { id: "openrouter/free", label: "openrouter/free (Auto Free)" },
      { id: "google/gemma-4-31b:free", label: "google/gemma-4-31b:free" },
      {
        id: "nvidia/nemotron-3.5-lightning:free",
        label: "nvidia/nemotron-3.5-lightning:free",
      },
    ],
    keyPlaceholder: "sk-or-v1-...",
    keyHelpUrl: "https://openrouter.ai/keys",
    keyHelpLabel: "Get free API key",
    description:
      "Access free community models and automatic free-tier routing through OpenRouter.",
  },
  groq: {
    id: "groq",
    label: "Groq",
    shortLabel: "Groq",
    defaultModel: "openai/gpt-oss-120b",
    presets: [
      { id: "openai/gpt-oss-120b", label: "openai/gpt-oss-120b (Default)" },
      { id: "openai/gpt-oss-20b", label: "openai/gpt-oss-20b (Fastest)" },
    ],
    keyPlaceholder: "gsk_...",
    keyHelpUrl: "https://console.groq.com/keys",
    keyHelpLabel: "Get free API key",
    description:
      "Ultra-fast open-weights inference directly from your browser via Groq.",
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI",
    shortLabel: "Custom OpenAI",
    defaultModel: "gpt-4o-mini",
    presets: [
      { id: "gpt-4o-mini", label: "gpt-4o-mini" },
      { id: "mistral-small-latest", label: "mistral-small-latest" },
      { id: "llama3.2", label: "llama3.2 (Local Ollama)" },
    ],
    keyPlaceholder: "sk-... (optional for local Ollama)",
    description:
      "Any OpenAI-compatible /v1 endpoint: OpenAI, Mistral, Cerebras, or local Ollama.",
  },
};

export interface PageImageAttachment {
  mimeType: "image/jpeg";
  base64: string;
}

export interface GenerateStructuredJsonParams {
  provider: AiProvider;
  apiKey: string;
  model: string;
  customBaseUrl?: string;
  systemPrompt: string;
  userPrompt: string;
  pdfBase64?: string;
  pageImages?: PageImageAttachment[];
  geminiResponseSchema?: Record<string, unknown>;
  temperature?: number;
}

export interface GenerateStructuredJsonResult<T> {
  data: T;
  modelUsed: string;
  requestedModel: string;
  fellBackFrom: string | null;
  provider: AiProvider;
}

export interface TestProviderKeyParams {
  provider: AiProvider;
  apiKey: string;
  model: string;
  customBaseUrl?: string;
}

export interface TestProviderKeyResult {
  modelUsed: string;
  requestedModel: string;
  fellBackFrom: string | null;
  latencyMs: number;
}

class ByokApiError extends Error {
  status: number;
  isHighDemand: boolean;
  rawDetail: string;

  constructor(
    message: string,
    status: number,
    isHighDemand = false,
    rawDetail = ""
  ) {
    super(message);
    this.name = "ByokApiError";
    this.status = status;
    this.isHighDemand = isHighDemand;
    this.rawDetail = rawDetail;
  }
}

function extractApiErrorDetail(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const rec = payload as Record<string, unknown>;
  if (typeof rec.error === "string") return rec.error;
  if (rec.error && typeof rec.error === "object") {
    const errRec = rec.error as Record<string, unknown>;
    if (typeof errRec.message === "string") return errRec.message;
  }
  if (typeof rec.message === "string") return rec.message;
  return "";
}

function isHighDemandError(status: number, detail: string): boolean {
  if (status === 503 || status === 529) return true;
  return /high demand|overloaded|temporarily unavailable|capacity|service unavailable|try again later/i.test(
    detail
  );
}

function formatHttpError(
  provider: AiProvider,
  model: string,
  status: number,
  detail: string
): ByokApiError {
  const providerName = PROVIDER_META[provider].shortLabel;
  const highDemand = isHighDemandError(status, detail);
  const suffix = detail ? ` (${detail})` : "";

  if (status === 401 || status === 403) {
    return new ByokApiError(
      `Invalid or unauthorized ${providerName} API key (HTTP ${status}). Verify your key in Settings.${suffix}`,
      status,
      false,
      detail
    );
  }
  if (status === 429) {
    return new ByokApiError(
      `${providerName} rate limit or quota reached (HTTP 429). Wait a moment or switch provider/model in Settings.${suffix}`,
      status,
      false,
      detail
    );
  }
  if (highDemand) {
    return new ByokApiError(
      `${providerName} model "${model}" is currently experiencing high demand (HTTP ${status}). Try again shortly or pick another model in Settings.${suffix}`,
      status,
      true,
      detail
    );
  }
  if (status === 404) {
    return new ByokApiError(
      `Model "${model}" was not found on ${providerName} (HTTP 404). Open Settings to choose a supported model.${suffix}`,
      status,
      false,
      detail
    );
  }
  return new ByokApiError(
    `${providerName} API returned HTTP ${status}.${suffix}`,
    status,
    false,
    detail
  );
}

function wrapNetworkError(provider: AiProvider, err: unknown): Error {
  if (err instanceof ByokApiError) return err;
  const providerName = PROVIDER_META[provider].shortLabel;
  if (err instanceof TypeError) {
    const corsHint =
      provider === "custom"
        ? " If you are connecting to local Ollama or a custom endpoint, make sure CORS is enabled and the base URL is reachable."
        : " Check your internet connection, ad-blocker, or campus firewall.";
    return new Error(
      `Network or CORS error while reaching ${providerName}.${corsHint}`
    );
  }
  return err instanceof Error
    ? err
    : new Error(`Unexpected error contacting ${providerName}.`);
}

function stripMarkdownFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export function parseJsonSafely<T>(rawText: string): T {
  const cleaned = stripMarkdownFences(rawText);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Fallback: extract outermost JSON object or array if model added prose around it
    const firstObj = cleaned.indexOf("{");
    const lastObj = cleaned.lastIndexOf("}");
    const firstArr = cleaned.indexOf("[");
    const lastArr = cleaned.lastIndexOf("]");

    const candidates: string[] = [];
    if (firstObj !== -1 && lastObj > firstObj) {
      candidates.push(cleaned.slice(firstObj, lastObj + 1));
    }
    if (firstArr !== -1 && lastArr > firstArr) {
      candidates.push(cleaned.slice(firstArr, lastArr + 1));
    }

    // Try whichever starts earlier first
    candidates.sort((a, b) => cleaned.indexOf(a) - cleaned.indexOf(b));

    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // Keep trying
      }
    }

    throw new Error(
      "The model did not return valid JSON. Try regenerating or switching to another model in Settings."
    );
  }
}

function resolveOpenAiEndpoint(
  provider: Exclude<AiProvider, "gemini">,
  customBaseUrl?: string
): string {
  if (provider === "openrouter") {
    return "https://openrouter.ai/api/v1/chat/completions";
  }
  if (provider === "groq") {
    return "https://api.groq.com/openai/v1/chat/completions";
  }
  const base = (customBaseUrl?.trim() || DEFAULT_CUSTOM_BASE_URL).replace(
    /\/+$/,
    ""
  );
  if (base.endsWith("/chat/completions")) {
    return base;
  }
  return `${base}/chat/completions`;
}

function buildOpenAiHeaders(
  provider: Exclude<AiProvider, "gemini">,
  apiKey: string
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const trimmedKey = apiKey.trim();
  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
  }
  if (provider === "openrouter") {
    headers["HTTP-Referer"] =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://campuskit.vercel.app";
    headers["X-Title"] = "CampusKit";
  }
  return headers;
}

function isUnsupportedVisionError(status: number, detail: string): boolean {
  if (status !== 400 && status !== 404 && status !== 422) return false;
  return /image|vision|multimodal|image_url|content.*must be.*string|not support.*image|cannot.*image|invalid.*part/i.test(
    detail
  );
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

async function callGeminiOnce(params: {
  apiKey: string;
  model: string;
  systemPrompt?: string;
  userPrompt: string;
  pdfBase64?: string;
  pageImages?: PageImageAttachment[];
  jsonMode: boolean;
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent`;

  const generationConfig: Record<string, unknown> = {};
  if (params.temperature !== undefined) {
    generationConfig.temperature = params.temperature;
  }
  if (params.maxOutputTokens !== undefined) {
    generationConfig.maxOutputTokens = params.maxOutputTokens;
  }
  if (params.jsonMode) {
    generationConfig.responseMimeType = "application/json";
    if (params.responseSchema) {
      generationConfig.responseSchema = params.responseSchema;
    }
  }

  const userParts: Array<Record<string, unknown>> = [
    { text: params.userPrompt },
  ];

  const canAttachRawPdf =
    Boolean(params.pdfBase64) &&
    estimateBase64Bytes(params.pdfBase64 ?? "") < MAX_GEMINI_INLINE_PDF_BYTES;

  if (canAttachRawPdf && params.pdfBase64) {
    userParts.push({
      inlineData: {
        mimeType: "application/pdf",
        data: params.pdfBase64,
      },
    });
  } else if (params.pageImages && params.pageImages.length > 0) {
    for (const img of params.pageImages) {
      userParts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64,
        },
      });
    }
  }

  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: userParts,
      },
    ],
    generationConfig,
  };

  if (params.systemPrompt && params.systemPrompt.trim().length > 0) {
    body.systemInstruction = {
      parts: [{ text: params.systemPrompt.trim() }],
    };
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey.trim(),
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw wrapNetworkError("gemini", err);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw formatHttpError(
      "gemini",
      params.model,
      response.status,
      extractApiErrorDetail(payload)
    );
  }

  const candidates =
    payload &&
    typeof payload === "object" &&
    "candidates" in payload &&
    Array.isArray(payload.candidates)
      ? payload.candidates
      : [];

  const first = candidates[0] as
    | { content?: { parts?: Array<{ text?: string }> } }
    | undefined;

  const text =
    first?.content?.parts
      ?.map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim() ?? "";

  if (!text) {
    throw new Error(
      `Gemini model "${params.model}" returned an empty response.`
    );
  }

  return text;
}

async function callGeminiWithFallback(params: {
  apiKey: string;
  requestedModel: string;
  systemPrompt?: string;
  userPrompt: string;
  pdfBase64?: string;
  pageImages?: PageImageAttachment[];
  jsonMode: boolean;
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<{
  text: string;
  modelUsed: string;
  requestedModel: string;
  fellBackFrom: string | null;
}> {
  const primary =
    params.requestedModel.trim() || PROVIDER_META.gemini.defaultModel;
  const queue = [
    primary,
    ...GEMINI_FALLBACK_MODELS.filter((candidate) => candidate !== primary),
  ];

  let lastError: unknown = null;

  for (let i = 0; i < queue.length; i++) {
    const modelToTry = queue[i];
    try {
      const text = await callGeminiOnce({
        apiKey: params.apiKey,
        model: modelToTry,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        pdfBase64: params.pdfBase64,
        pageImages: params.pageImages,
        jsonMode: params.jsonMode,
        responseSchema: params.responseSchema,
        temperature: params.temperature,
        maxOutputTokens: params.maxOutputTokens,
      });

      return {
        text,
        modelUsed: modelToTry,
        requestedModel: primary,
        fellBackFrom: i > 0 ? primary : null,
      };
    } catch (err) {
      lastError = err;
      const shouldRetry = err instanceof ByokApiError && err.isHighDemand;
      if (!shouldRetry || i === queue.length - 1) {
        if (shouldRetry && queue.length > 1) {
          throw new Error(
            `Gemini is currently overloaded across ${queue.join(", ")} (HTTP 503). Try again shortly or switch to OpenRouter / Groq in Settings.`
          );
        }
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to contact Gemini API.");
}

async function callOpenAiCompatibleOnce(params: {
  provider: Exclude<AiProvider, "gemini">;
  apiKey: string;
  model: string;
  customBaseUrl?: string;
  systemPrompt?: string;
  userPrompt: string;
  pageImages?: PageImageAttachment[];
  jsonMode: boolean;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const endpoint = resolveOpenAiEndpoint(params.provider, params.customBaseUrl);
  const headers = buildOpenAiHeaders(params.provider, params.apiKey);

  const hasVisionImages =
    Boolean(params.pageImages) && (params.pageImages?.length ?? 0) > 0;

  const userContent:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      > =
    hasVisionImages && params.pageImages
      ? [
          { type: "text", text: params.userPrompt },
          ...params.pageImages.map((img) => ({
            type: "image_url" as const,
            image_url: {
              url: `data:${img.mimeType};base64,${img.base64}`,
            },
          })),
        ]
      : params.userPrompt;

  const messages: Array<{
    role: "system" | "user";
    content: typeof userContent;
  }> = [];
  if (params.systemPrompt && params.systemPrompt.trim().length > 0) {
    messages.push({ role: "system", content: params.systemPrompt.trim() });
  }
  messages.push({ role: "user", content: userContent });

  const runFetch = async (includeResponseFormat: boolean): Promise<string> => {
    const body: Record<string, unknown> = {
      model: params.model,
      messages,
    };
    if (params.temperature !== undefined) {
      body.temperature = params.temperature;
    }
    if (params.maxTokens !== undefined) {
      body.max_tokens = params.maxTokens;
    }
    if (includeResponseFormat) {
      body.response_format = { type: "json_object" };
    }

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw wrapNetworkError(params.provider, err);
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = extractApiErrorDetail(payload);
      // Some free OpenRouter or local endpoints reject response_format: json_object
      if (
        includeResponseFormat &&
        response.status === 400 &&
        /response_format|json_object|json mode/i.test(detail)
      ) {
        return runFetch(false);
      }
      if (
        hasVisionImages &&
        isUnsupportedVisionError(response.status, detail)
      ) {
        throw new ByokApiError(
          `Model "${params.model}" on ${PROVIDER_META[params.provider].shortLabel} does not support image/vision inputs. Open Settings to switch to Gemini (native PDF & vision) or a vision-capable model such as google/gemma-4-31b:free.`,
          response.status,
          false,
          detail
        );
      }
      throw formatHttpError(
        params.provider,
        params.model,
        response.status,
        detail
      );
    }

    const choices =
      payload &&
      typeof payload === "object" &&
      "choices" in payload &&
      Array.isArray(payload.choices)
        ? payload.choices
        : [];

    const firstChoice = choices[0] as
      | {
          message?: {
            content?: string | Array<{ type?: string; text?: string }>;
          };
        }
      | undefined;

    const content = firstChoice?.message?.content;
    const text =
      typeof content === "string"
        ? content.trim()
        : Array.isArray(content)
          ? content
              .map((part) => (typeof part.text === "string" ? part.text : ""))
              .join("")
              .trim()
          : "";

    if (!text) {
      throw new Error(
        `${PROVIDER_META[params.provider].shortLabel} model "${params.model}" returned an empty response.`
      );
    }

    return text;
  };

  return runFetch(params.jsonMode);
}

export async function generateStructuredJson<T>(
  params: GenerateStructuredJsonParams
): Promise<GenerateStructuredJsonResult<T>> {
  const model =
    params.model.trim() || PROVIDER_META[params.provider].defaultModel;

  if (params.provider !== "custom" && !params.apiKey.trim()) {
    throw new Error(
      `No ${PROVIDER_META[params.provider].shortLabel} API key configured. Open Settings to add your key.`
    );
  }

  if (params.provider === "gemini") {
    const result = await callGeminiWithFallback({
      apiKey: params.apiKey,
      requestedModel: model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      pdfBase64: params.pdfBase64,
      pageImages: params.pageImages,
      jsonMode: true,
      responseSchema: params.geminiResponseSchema,
      temperature: params.temperature ?? 0.5,
    });
    return {
      data: parseJsonSafely<T>(result.text),
      modelUsed: result.modelUsed,
      requestedModel: result.requestedModel,
      fellBackFrom: result.fellBackFrom,
      provider: "gemini",
    };
  }

  const rawText = await callOpenAiCompatibleOnce({
    provider: params.provider,
    apiKey: params.apiKey,
    model,
    customBaseUrl: params.customBaseUrl,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    pageImages: params.pageImages,
    jsonMode: true,
    temperature: params.temperature ?? 0.5,
  });

  return {
    data: parseJsonSafely<T>(rawText),
    modelUsed: model,
    requestedModel: model,
    fellBackFrom: null,
    provider: params.provider,
  };
}

export async function testProviderKey(
  params: TestProviderKeyParams
): Promise<TestProviderKeyResult> {
  const model =
    params.model.trim() || PROVIDER_META[params.provider].defaultModel;

  if (params.provider !== "custom" && !params.apiKey.trim()) {
    throw new Error(
      `Enter your ${PROVIDER_META[params.provider].shortLabel} API key first.`
    );
  }

  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  if (params.provider === "gemini") {
    const result = await callGeminiWithFallback({
      apiKey: params.apiKey,
      requestedModel: model,
      userPrompt: "Reply with the single word OK.",
      jsonMode: false,
      temperature: 0,
      maxOutputTokens: 8,
    });
    const endedAt =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      modelUsed: result.modelUsed,
      requestedModel: result.requestedModel,
      fellBackFrom: result.fellBackFrom,
      latencyMs: Math.max(1, Math.round(endedAt - startedAt)),
    };
  }

  await callOpenAiCompatibleOnce({
    provider: params.provider,
    apiKey: params.apiKey,
    model,
    customBaseUrl: params.customBaseUrl,
    userPrompt: "Reply with the single word OK.",
    jsonMode: false,
    temperature: 0,
    maxTokens: 4,
  });

  const endedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    modelUsed: model,
    requestedModel: model,
    fellBackFrom: null,
    latencyMs: Math.max(1, Math.round(endedAt - startedAt)),
  };
}
