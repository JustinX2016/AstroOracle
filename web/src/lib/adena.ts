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

export interface AdenaCallMessage {
  caller: string;
  pkgPath: string;
  func: string;
  args: string[];
  send?: string;
}

export interface SwitchNetworkResult {
  switched: boolean;
  unsupported?: boolean;
  error?: string;
}

declare global {
  interface Window {
    adena?: AdenaProvider;
  }
}

const VALID_COINS_RE = /^\d+[a-z][a-z0-9/]{1,63}(,\d+[a-z][a-z0-9/]{1,63})*$/;

export function validateSendCoins(send: string | undefined): string {
  const clean = (send ?? "").trim();
  if (!clean) return "";
  if (!VALID_COINS_RE.test(clean)) {
    throw new Error(`Invalid send coin format: "${send}"`);
  }
  return clean;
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

export async function switchAdenaNetwork(
  chainId: string,
  opts?: { strict?: boolean }
): Promise<SwitchNetworkResult> {
  if (!window.adena?.SwitchNetwork) {
    return { switched: false, unsupported: true };
  }
  try {
    const res = await window.adena.SwitchNetwork(chainId);
    const ok =
      res === undefined ||
      res.code === 0 ||
      res.status === "success" ||
      (typeof res.message === "string" && res.message.toLowerCase().includes("already"));
    if (!ok) {
      const msg = res?.message || `Adena SwitchNetwork returned code ${res?.code}`;
      if (opts?.strict) {
        throw new Error(`Failed to switch Adena network to ${chainId}: ${msg}`);
      }
      return { switched: false, error: msg };
    }
    return { switched: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (opts?.strict) {
      throw new Error(`Failed to switch Adena network to ${chainId}: ${msg}`);
    }
    return { switched: false, error: msg };
  }
}

export async function executeContractMessagesViaAdena(params: {
  messages: AdenaCallMessage[];
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
}): Promise<string> {
  if (!window.adena) {
    throw new Error("Adena Wallet is not installed. Use the gnokey CLI command instead.");
  }
  if (!params.messages || params.messages.length === 0) {
    throw new Error("executeContractMessagesViaAdena requires at least one message.");
  }

  const res = await window.adena.DoContract({
    messages: params.messages.map((m) => ({
      type: "/vm.m_call",
      value: {
        caller: m.caller,
        send: validateSendCoins(m.send),
        pkg_path: m.pkgPath,
        func: m.func,
        args: m.args,
      },
    })),
    gasFee: params.gasFee ?? 1000000,
    gasWanted: params.gasWanted ?? 60000000,
    memo: params.memo ?? "AstroOracle Web UI",
  });

  if (res.code !== 0 && res.status !== "success") {
    throw new Error(res.message || "Adena transaction rejected or failed.");
  }
  return res.data?.hash || "submitted";
}

export async function callRealmViaAdena(params: {
  caller: string;
  pkgPath: string;
  func: string;
  args: string[];
  send?: string;
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
}): Promise<string> {
  return executeContractMessagesViaAdena({
    messages: [
      {
        caller: params.caller,
        pkgPath: params.pkgPath,
        func: params.func,
        args: params.args,
        send: params.send,
      },
    ],
    gasFee: params.gasFee,
    gasWanted: params.gasWanted,
    memo: params.memo,
  });
}

function escapeDoubleQuotedShellArg(value: string): string {
  if (/[\0\r\n]/.test(value)) {
    throw new Error("Shell CLI arguments cannot contain NUL or newline characters.");
  }
  return value.replace(/[\\"`$]/g, "\\$&");
}

export function buildGnokeyCallCommand(params: {
  remote: string;
  chainId: string;
  pkgPath: string;
  func: string;
  args: string[];
  send?: string;
  keyName?: string;
  gasFee?: string;
  gasWanted?: string;
  maxDeposit?: string;
}): string {
  const parts = [
    "gnokey maketx call",
    `-pkgpath "${escapeDoubleQuotedShellArg(params.pkgPath)}"`,
    `-func "${escapeDoubleQuotedShellArg(params.func)}"`,
  ];
  const cleanSend = validateSendCoins(params.send);
  if (cleanSend) {
    parts.push(`-send "${escapeDoubleQuotedShellArg(cleanSend)}"`);
  }
  for (const a of params.args) {
    parts.push(`-args "${escapeDoubleQuotedShellArg(a)}"`);
  }
  parts.push(
    `-gas-fee ${params.gasFee ?? "1000000ugnot"}`,
    `-gas-wanted ${params.gasWanted ?? "60000000"}`,
    `-max-deposit ${params.maxDeposit ?? "5000000ugnot"}`,
    `-chainid "${escapeDoubleQuotedShellArg(params.chainId)}"`,
    `-remote "${escapeDoubleQuotedShellArg(params.remote)}"`,
    params.keyName ?? "<your-key-name>"
  );
  return parts.join(" ");
}
