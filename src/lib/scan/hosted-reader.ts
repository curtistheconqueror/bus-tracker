const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const APPROVED_FALLBACK_MODEL = "google/gemini-3.8-flash";
const APPROVED_FALLBACK_PROVIDER = "google-vertex/global";
const FALLBACK_PROVIDER_POLICY = {
  only: [APPROVED_FALLBACK_PROVIDER],
  order: [APPROVED_FALLBACK_PROVIDER],
  allow_fallbacks: false,
  data_collection: "deny",
  zdr: true,
  require_parameters: true,
};
const RETRYABLE_STATUS = new Set([404, 408, 500, 502, 503, 504, 524, 529]);

type Completion = {
  choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
};

type Failure = {
  ok: false;
  status: number | null;
  code: "http" | "timeout" | "network" | "cancelled" | "invalid_response";
  attempts: 1 | 2;
};
type ReadResult = Failure | { ok: true; payload: Completion };
type ReaderOptions = {
  key: string;
  primaryModel: string;
  fallbackSetting?: string;
  fallbackKey?: string;
  fallbackKeyDigest?: string;
  fallbackProvider?: string;
  fallbackDataPolicy?: string;
  signal: AbortSignal;
  budget?: { attemptMs: number; totalMs: number };
};

export const IDENTIFY_READER_BUDGET = { attemptMs: 7_500, totalMs: 15_000 };
const DEFAULT_BUDGET = { attemptMs: 22_000, totalMs: 40_000 };

function validStatus(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (!/^[45][0-9]{2}$/.test(String(value))) return null;
  return Number(value);
}

export function scanFailureDiagnostic(result: Failure) {
  return {
    upstreamStatus: result.status,
    upstreamCode: result.code,
    attempts: result.attempts,
  };
}

/** One primary request and, on provider trouble, one request to a distinct model.
 * The deadline also covers reading the response body. Never return provider
 * error text, which can contain input excerpts or account metadata. */
export async function readHostedSheet(
  request: Record<string, unknown>,
  { key, primaryModel, fallbackSetting, fallbackKey, fallbackKeyDigest, fallbackProvider, fallbackDataPolicy, signal, budget = DEFAULT_BUDGET }: ReaderOptions,
): Promise<ReadResult> {
  const fallback = fallbackSetting?.trim() || APPROVED_FALLBACK_MODEL;
  const dedicatedKey = fallbackKey?.trim();
  const approvedDigest = fallbackKeyDigest?.trim().toLowerCase();
  const deadline = performance.now() + budget.totalMs;

  async function attempt(model: string, credential: string, attempts: 1 | 2): Promise<ReadResult> {
    const failure = (code: Failure["code"], status: number | null = null): Failure =>
      ({ ok: false, status, code, attempts });
    if (signal.aborted) return failure("cancelled");
    const remaining = Math.min(budget.attemptMs, deadline - performance.now());
    if (remaining <= 0) return failure("timeout");

    const controller = new AbortController();
    let stop!: (result: Failure) => void;
    const interrupted = new Promise<Failure>(resolve => { stop = resolve });
    const cancel = () => {
      stop(failure("cancelled"));
      controller.abort();
    };
    const timer = setTimeout(() => {
      stop(failure("timeout"));
      controller.abort();
    }, remaining);
    signal.addEventListener("abort", cancel, { once: true });

    async function fetchCompletion(): Promise<ReadResult> {
      try {
        const response = await fetch(OPENROUTER_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${credential}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://pace-south-bus-tracker.curtistheconqueror.chatgpt.site",
            "X-Title": "Fleet Maintenance Bus Tracker",
          },
          body: JSON.stringify({ ...request, model, ...(attempts === 2 ? { provider: FALLBACK_PROVIDER_POLICY } : {}) }),
          signal: controller.signal,
        });
        if (!response.ok) {
          void response.body?.cancel().catch(() => {});
          return failure("http", response.status);
        }
        let payload: unknown;
        try {
          payload = await response.json();
        } catch (error) {
          if (error instanceof SyntaxError) return failure("invalid_response");
          throw error;
        }
        if (!payload || typeof payload !== "object") return failure("invalid_response");
        const envelope = payload as Completion & { error?: { code?: unknown } };
        if (envelope.error) return failure("http", validStatus(envelope.error.code));
        if (!Array.isArray(envelope.choices)) return failure("invalid_response");
        return { ok: true, payload: envelope };
      } catch {
        return failure("network");
      }
    }

    try {
      return await Promise.race([fetchCompletion(), interrupted]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }

  const primary = await attempt(primaryModel, key, 1);
  if (primary.ok || signal.aborted || fallback === primaryModel || fallback !== APPROVED_FALLBACK_MODEL
    || fallbackProvider?.trim() !== APPROVED_FALLBACK_PROVIDER || fallbackDataPolicy?.trim() !== "zdr-only"
    || !dedicatedKey || dedicatedKey === key.trim() || !approvedDigest || !/^[0-9a-f]{64}$/.test(approvedDigest)) return primary;
  const retryable = primary.code === "network" || primary.code === "timeout" ||
    (primary.code === "http" && primary.status !== null && RETRYABLE_STATUS.has(primary.status));
  if (!retryable || performance.now() >= deadline) return primary;

  // Bind approval to the dedicated key. Rotation invalidates it until reviewed.
  try {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dedicatedKey));
    const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
    if (digest !== approvedDigest) return primary;
  } catch {
    return primary;
  }
  return !signal.aborted && performance.now() < deadline ? attempt(fallback, dedicatedKey, 2) : primary;
}
