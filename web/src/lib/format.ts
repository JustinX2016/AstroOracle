export function formatFixed(raw: number, decimals = 8): string {
  if (!Number.isFinite(raw) || raw <= 0) return "0.00";
  const value = raw / Math.pow(10, decimals);
  if (value >= 1000) {
    return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (value >= 1) {
    return value.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
  }
  return value.toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 8 });
}

export function truncateMiddle(s: string, head = 8, tail = 6): string {
  if (!s) return "";
  if (s.length <= head + tail + 3) return s;
  return `${s.slice(0, head)}...${s.slice(-tail)}`;
}

export function formatAge(unixSeconds: number, nowSeconds = Math.floor(Date.now() / 1000)): string {
  if (!unixSeconds || unixSeconds <= 0) return "never";
  const diff = Math.max(0, nowSeconds - unixSeconds);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ${diff % 60}s ago`;
  return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m ago`;
}

export function formatUnixTime(unixSeconds: number): string {
  if (!unixSeconds || unixSeconds <= 0) return "-";
  return new Date(unixSeconds * 1000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function computeDeviationBps(a: number, b: number): number {
  if (a <= 0 || b <= 0) return 0;
  return Math.round((Math.abs(b - a) * 10000) / a);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
