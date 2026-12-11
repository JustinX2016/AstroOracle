import type {
  VrfHealth,
  VrfProveResponse,
  VrfVerifyResponse,
} from "../types/oracle";

function isPublicHostname(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h !== "" && h !== "localhost" && h !== "127.0.0.1";
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url.trim());
}

function vrfCandidates(baseUrl?: string): string[] {
  const list: string[] = [];
  const trimmed = baseUrl ? baseUrl.replace(/\/+$/, "") : "";
  const skipLocal = !import.meta.env.DEV && isPublicHostname();

  if (trimmed && !(skipLocal && isLocalUrl(trimmed))) {
    list.push(trimmed);
  }
  if (import.meta.env.DEV || !skipLocal || list.length === 0) {
    list.push("/api/vrf");
  }
  return Array.from(new Set(list));
}

async function requestVrf<T>(
  baseUrl: string | undefined,
  path: string,
  init?: RequestInit
): Promise<T> {
  let lastErr: unknown = new Error("Astro VRF endpoint unreachable");
  for (const base of vrfCandidates(baseUrl)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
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

export async function fetchVrfHealth(baseUrl?: string): Promise<VrfHealth> {
  return requestVrf<VrfHealth>(baseUrl, "/health");
}

export async function requestVrfProof(
  baseUrl: string | undefined,
  params: {
    request_id: number;
    seed: string;
    requester: string;
    request_height: number;
    num_words: number;
    vrf_realm?: string;
  }
): Promise<VrfProveResponse> {
  return requestVrf<VrfProveResponse>(baseUrl, "/v1/prove", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function verifyVrfProof(
  baseUrl: string | undefined,
  payload: VrfProveResponse
): Promise<VrfVerifyResponse> {
  return requestVrf<VrfVerifyResponse>(baseUrl, "/v1/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
