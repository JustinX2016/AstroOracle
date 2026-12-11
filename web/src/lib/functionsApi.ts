import type {
  FunctionsExecuteResponse,
  FunctionsHealth,
  FunctionsPresetsResponse,
  FunctionsVerifyResponse,
} from "../types/oracle";

function isPublicHostname(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h !== "" && h !== "localhost" && h !== "127.0.0.1";
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url.trim());
}

function functionsCandidates(baseUrl?: string): string[] {
  const list: string[] = [];
  const trimmed = baseUrl ? baseUrl.replace(/\/+$/, "") : "";
  const skipLocal = !import.meta.env.DEV && isPublicHostname();

  if (trimmed && !(skipLocal && isLocalUrl(trimmed))) {
    list.push(trimmed);
  }
  if (import.meta.env.DEV || !skipLocal || list.length === 0) {
    list.push("/api/functions");
  }
  return Array.from(new Set(list));
}

async function requestFunctions<T>(
  baseUrl: string | undefined,
  path: string,
  init?: RequestInit
): Promise<T> {
  let lastErr: unknown = new Error("Astro Functions endpoint unreachable");
  for (const base of functionsCandidates(baseUrl)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(`${base}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers ?? {}),
        },
      });
      const text = await resp.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      if (!resp.ok) {
        const msg =
          parsed && typeof parsed === "object" && "error" in parsed
            ? String((parsed as { error: unknown }).error)
            : `HTTP ${resp.status}`;
        throw new Error(msg);
      }
      return parsed as T;
    } catch (err) {
      lastErr = err;
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchFunctionsHealth(baseUrl?: string): Promise<FunctionsHealth> {
  return requestFunctions<FunctionsHealth>(baseUrl, "/health");
}

export async function fetchFunctionsPresets(
  baseUrl?: string
): Promise<FunctionsPresetsResponse> {
  return requestFunctions<FunctionsPresetsResponse>(baseUrl, "/v1/presets");
}

export async function executeAstroFunction(
  baseUrl: string | undefined,
  params: {
    request_id?: number;
    url: string;
    json_path: string;
    value_type: "STRING" | "UINT64" | "INT64" | "BOOL";
    functions_realm?: string;
  }
): Promise<FunctionsExecuteResponse> {
  return requestFunctions<FunctionsExecuteResponse>(baseUrl, "/v1/execute", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function verifyAstroFunction(
  baseUrl: string | undefined,
  payload: FunctionsExecuteResponse
): Promise<FunctionsVerifyResponse> {
  return requestFunctions<FunctionsVerifyResponse>(baseUrl, "/v1/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
