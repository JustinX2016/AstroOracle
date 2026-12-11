import type {
  AggregatorBundle,
  AggregatorHealth,
  ParsedMetrics,
  ValidatorsReport,
} from "../types/oracle";

function isPublicHostname(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h !== "" && h !== "localhost" && h !== "127.0.0.1";
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url.trim());
}

function aggregatorCandidates(baseUrl: string): string[] {
  const list: string[] = [];
  const trimmed = baseUrl ? baseUrl.replace(/\/+$/, "") : "";
  const skipLocal = !import.meta.env.DEV && isPublicHostname();

  if (trimmed && !(skipLocal && isLocalUrl(trimmed))) {
    list.push(trimmed);
  }
  if (import.meta.env.DEV || !skipLocal) {
    list.push("/api/aggregator");
  }
  return Array.from(new Set(list));
}

async function fetchFromAggregator<T>(baseUrl: string, path: string, asText = false): Promise<T> {
  let lastErr: unknown = new Error("Aggregator unreachable");
  for (const base of aggregatorCandidates(baseUrl)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(`${base}${path}`, { signal: controller.signal });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      if (asText) {
        return (await resp.text()) as T;
      }
      return (await resp.json()) as T;
    } catch (err) {
      lastErr = err;
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchAggregatorHealth(baseUrl: string): Promise<AggregatorHealth> {
  return fetchFromAggregator<AggregatorHealth>(baseUrl, "/health");
}

export async function fetchAggregatorPrices(baseUrl: string): Promise<{
  chain_id: string;
  realm_path: string;
  feeds: AggregatorBundle[];
}> {
  return fetchFromAggregator(baseUrl, "/v1/prices");
}

export function parsePrometheusMetrics(text: string): ParsedMetrics {
  const result: ParsedMetrics = {
    submissionsTotal: 0,
    rejectedTotal: 0,
    feedPrices: {},
    feedAges: {},
    feedSigners: {},
    rawText: text,
  };

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const subMatch = trimmed.match(/^astro_oracle_submissions_total\s+(\d+)/);
    if (subMatch) {
      result.submissionsTotal = Number(subMatch[1]);
      continue;
    }
    const rejMatch = trimmed.match(/^astro_oracle_rejected_total\s+(\d+)/);
    if (rejMatch) {
      result.rejectedTotal = Number(rejMatch[1]);
      continue;
    }
    const priceMatch = trimmed.match(/^astro_oracle_feed_price\{feed="([^"]+)"\}\s+(\d+)/);
    if (priceMatch) {
      result.feedPrices[priceMatch[1]] = Number(priceMatch[2]);
      continue;
    }
    const ageMatch = trimmed.match(/^astro_oracle_feed_age_seconds\{feed="([^"]+)"\}\s+(\d+)/);
    if (ageMatch) {
      result.feedAges[ageMatch[1]] = Number(ageMatch[2]);
      continue;
    }
    const sigMatch = trimmed.match(/^astro_oracle_feed_signers\{feed="([^"]+)"\}\s+(\d+)/);
    if (sigMatch) {
      result.feedSigners[sigMatch[1]] = Number(sigMatch[2]);
    }
  }
  return result;
}

export async function fetchAggregatorMetrics(baseUrl: string): Promise<ParsedMetrics> {
  const txt = await fetchFromAggregator<string>(baseUrl, "/metrics", true);
  return parsePrometheusMetrics(txt);
}

export async function fetchAggregatorValidators(baseUrl: string): Promise<ValidatorsReport> {
  return fetchFromAggregator<ValidatorsReport>(baseUrl, "/v1/validators");
}
