import type { AdenaAccount } from "../types/oracle";

interface AdenaResponse<T = unknown> {
  code: number;
  status: string;
  type: string;
  message: string;
  data: T;
}

interface AdenaProvider {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse<AdenaAccount>>;
  SwitchNetwork?(chainId: string): Promise<AdenaResponse>;
  DoContract(params: {
    messages: Array<{
      type: string;
      value: {
        caller: string;
        send: string;
        pkg_path: string;
        func: string;
        args: string[];
      };
    }>;
    gasFee: number;
    gasWanted: number;
    memo?: string;
  }): Promise<AdenaResponse<{ hash?: string }>>;
}

declare global {
  interface Window {
    adena?: AdenaProvider;
  }
}

export function isAdenaInstalled(): boolean {
  return typeof window !== "undefined" && typeof window.adena !== "undefined";
}

export async function connectAdena(siteName = "AstroOracle"): Promise<AdenaAccount> {
  if (!window.adena) {
    throw new Error("Adena Wallet extension is not installed.");
  }
  const est = await window.adena.AddEstablish(siteName);
  if (est.code !== 0 && est.code !== 4001 && est.status !== "success") {
    // Some Adena versions return code 0 or already-connected status; verify with GetAccount next.
    if (est.message && !est.message.toLowerCase().includes("already")) {
      throw new Error(est.message);
    }
  }
  const acc = await window.adena.GetAccount();
  if (!acc?.data?.address) {
    throw new Error(acc?.message || "Failed to fetch Adena account.");
  }
  return acc.data;
}

export async function switchAdenaNetwork(chainId: string): Promise<void> {
  if (!window.adena?.SwitchNetwork) return;
  try {
    await window.adena.SwitchNetwork(chainId);
  } catch {
    // Non-fatal: user may switch manually inside Adena popup.
  }
}

export async function callRealmViaAdena(params: {
  caller: string;
  pkgPath: string;
  func: string;
  args: string[];
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
}): Promise<string> {
  if (!window.adena) {
    throw new Error("Adena Wallet is not installed. Use the gnokey CLI command instead.");
  }
  const res = await window.adena.DoContract({
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: params.caller,
          send: "",
          pkg_path: params.pkgPath,
          func: params.func,
          args: params.args,
        },
      },
    ],
    gasFee: params.gasFee ?? 1000000,
    gasWanted: params.gasWanted ?? 60000000,
    memo: params.memo ?? "AstroOracle Web UI",
  });

  if (res.code !== 0 && res.status !== "success") {
    throw new Error(res.message || "Adena transaction rejected or failed.");
  }
  return res.data?.hash || "submitted";
}

export function buildGnokeyCallCommand(params: {
  remote: string;
  chainId: string;
  pkgPath: string;
  func: string;
  args: string[];
  keyName?: string;
  gasFee?: string;
  gasWanted?: string;
  maxDeposit?: string;
}): string {
  const parts = [
    "gnokey maketx call",
    `-pkgpath "${params.pkgPath}"`,
    `-func "${params.func}"`,
  ];
  for (const a of params.args) {
    const escaped = a.replace(/"/g, '\\"');
    parts.push(`-args "${escaped}"`);
  }
  parts.push(
    `-gas-fee ${params.gasFee ?? "1000000ugnot"}`,
    `-gas-wanted ${params.gasWanted ?? "60000000"}`,
    `-max-deposit ${params.maxDeposit ?? "5000000ugnot"}`,
    `-chainid "${params.chainId}"`,
    `-remote "${params.remote}"`,
    params.keyName ?? "<your-key-name>"
  );
  return parts.join(" ");
}
