import type { ActiveTab } from "../types/oracle";

export interface ParsedRoute {
  tab: ActiveTab;
  productId?: string;
  feedId?: string;
}

const TAB_TO_PATH: Record<ActiveTab, string> = {
  home: "/",
  products: "/products",
  "product-detail": "/products/astro-pull",
  roadmap: "/roadmap",
  feeds: "/feeds",
  bolt: "/bolt",
  por: "/por",
  vrf: "/vrf",
  functions: "/functions",
  pull: "/pull",
  signers: "/signers",
  status: "/status",
  "become-signer": "/become-signer",
  governance: "/governance",
  developers: "/developers",
};

const PATH_TO_TAB: Record<string, ActiveTab> = {
  "/": "home",
  "/products": "products",
  "/roadmap": "roadmap",
  "/feeds": "feeds",
  "/bolt": "bolt",
  "/por": "por",
  "/vrf": "vrf",
  "/functions": "functions",
  "/pull": "pull",
  "/signers": "signers",
  "/status": "status",
  "/become-signer": "become-signer",
  "/governance": "governance",
  "/developers": "developers",
};

function normalizePathname(pathname: string): string {
  const trimmed = (pathname || "/").trim();
  if (trimmed === "" || trimmed === "/") return "/";
  const withLead = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLead.replace(/\/+$/, "") || "/";
}

export function parseRoute(pathname: string, search = ""): ParsedRoute {
  const norm = normalizePathname(pathname);
  if (norm.startsWith("/products/")) {
    const seg = norm.slice("/products/".length);
    try {
      const decoded = decodeURIComponent(seg).trim();
      if (decoded && !decoded.includes("/")) {
        return { tab: "product-detail", productId: decoded };
      }
    } catch {
      return { tab: "products" };
    }
    return { tab: "products" };
  }

  const tab = PATH_TO_TAB[norm] ?? "home";
  if (tab === "feeds" && search) {
    try {
      const params = new URLSearchParams(search);
      const pair = params.get("pair")?.trim();
      if (pair && /^[A-Za-z0-9/_-]{1,64}$/.test(pair)) {
        return { tab: "feeds", feedId: pair };
      }
    } catch {
      // ignore invalid query strings
    }
  }
  return { tab };
}

export function buildRouteUrl(
  tab: ActiveTab,
  opts?: { productId?: string; feedId?: string }
): string {
  if (tab === "product-detail") {
    const pid = (opts?.productId || "astro-pull").trim() || "astro-pull";
    return `/products/${encodeURIComponent(pid)}`;
  }
  if (tab === "feeds" && opts?.feedId) {
    return `/feeds?pair=${encodeURIComponent(opts.feedId)}`;
  }
  return TAB_TO_PATH[tab] ?? "/";
}
