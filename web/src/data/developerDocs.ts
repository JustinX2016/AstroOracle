import type { Locale } from "../lib/i18n";

export interface LocalizedText {
  en: string;
  vi: string;
}

export interface DocSectionMeta {
  id:
    | "walkthroughs"
    | "quickstart"
    | "contracts"
    | "guides"
    | "api"
    | "crypto"
    | "migration"
    | "errors"
    | "faq"
    | "inspector";
  label: LocalizedText;
}

export interface GithubDocLink {
  label: string;
  href: string;
}

export interface QuickstartStep {
  step: string;
  title: LocalizedText;
  duration: string;
  detail: LocalizedText;
  command: string;
}

export interface DeliveryRow {
  model: string;
  latency: string;
  gasModel: LocalizedText;
  entrypoint: string;
  bestFor: LocalizedText;
}

export interface LiveContractMeta {
  name: string;
  role: LocalizedText;
  kind: "realm" | "package";
  path: string;
  height: string;
  enabledHeight: string;
  gas: string;
  txHash?: string;
}

export type AbiRealmFilter = "all" | "oracle_v2" | "bolt_v2" | "demo_vault_v2" | "por" | "registry";

export interface AbiEntry {
  realm: Exclude<AbiRealmFilter, "all">;
  name: string;
  access: "Public" | "Query" | "Admin" | "Guardian/Admin";
  signature: string;
  returns: string;
  summary: LocalizedText;
}

export type CookbookTabId =
  | "gnolang"
  | "perps"
  | "ts-sdk"
  | "go-sdk"
  | "por"
  | "deploy"
  | "validator"
  | "pusher";

export interface CookbookContext {
  chainId: string;
  rpcUrl: string;
  oracleRealm: string;
  boltRealm: string;
  vaultRealm: string;
  porRealm: string;
  registryRealm: string;
  aggregatorUrl: string;
  boltUrl: string;
  porUrl: string;
  namespace: string;
  keyName: string;
}

export interface CookbookEntry {
  id: CookbookTabId;
  tabLabel: string;
  title: LocalizedText;
  description: LocalizedText;
  notes: LocalizedText[];
  code: string;
}

export interface SignerSpecRow {
  label: string;
  pubKeyHex: string;
  role: LocalizedText;
  height: string;
}

export interface FeedSpecRow {
  feedId: string;
  decimals: number;
  baseMaxDevBps: number;
  ceilingBps: number;
  stepBpsPerHr: number;
  heartbeatSec: number;
  maxAgeSec: number;
  skewSec: number;
  spreadSec: number;
  historyCap: number;
}

export interface MigrationRow {
  area: string;
  v1: string;
  v2: string;
  note: LocalizedText;
}

export interface ErrorReferenceRow {
  code: string;
  realm: string;
  cause: LocalizedText;
  fix: LocalizedText;
}

export interface SecurityChecklistItem {
  title: LocalizedText;
  detail: LocalizedText;
}

export function pickText(text: LocalizedText, locale: Locale): string {
  return locale === "vi" ? text.vi : text.en;
}

export const DOCS_SECTIONS: DocSectionMeta[] = [
  { id: "walkthroughs", label: { en: "Step-by-Step Guides", vi: "Hướng dẫn từng bước" } },
  { id: "quickstart", label: { en: "Quickstart Guide", vi: "Bắt đầu nhanh" } },
  { id: "contracts", label: { en: "Contracts & ABI", vi: "Hợp đồng & ABI" } },
  { id: "guides", label: { en: "Integration Guides", vi: "Hướng dẫn tích hợp" } },
  { id: "api", label: { en: "REST / SSE / WS API", vi: "Tài liệu API" } },
  { id: "crypto", label: { en: "Crypto & Feed Spec", vi: "Mật mã & Cấu hình Feed" } },
  { id: "migration", label: { en: "Migration v1 -> v2", vi: "Nâng cấp v1 -> v2" } },
  { id: "errors", label: { en: "Errors & Security", vi: "Mã lỗi & Bảo mật" } },
  { id: "faq", label: { en: "Glossary & FAQ", vi: "Thuật ngữ & Hỏi đáp" } },
  { id: "inspector", label: { en: "Live Render Explorer", vi: "Tra cứu Render()" } },
];

export const GITHUB_DOC_LINKS: GithubDocLink[] = [
  { label: "API_REFERENCE.md", href: "https://github.com/JustinX2016/AstroOracle/blob/main/docs/API_REFERENCE.md" },
  { label: "ARCHITECTURE.md", href: "https://github.com/JustinX2016/AstroOracle/blob/main/docs/ARCHITECTURE.md" },
  { label: "PERPS_INTEGRATION.md", href: "https://github.com/JustinX2016/AstroOracle/blob/main/docs/PERPS_INTEGRATION.md" },
  { label: "MIGRATION_V1_TO_V2.md", href: "https://github.com/JustinX2016/AstroOracle/blob/main/docs/MIGRATION_V1_TO_V2.md" },
  { label: "ONYX_DEPLOYMENT.md", href: "https://github.com/JustinX2016/AstroOracle/blob/main/docs/ONYX_DEPLOYMENT.md" },
  { label: "VALIDATOR_ONBOARDING.md", href: "https://github.com/JustinX2016/AstroOracle/blob/main/docs/VALIDATOR_ONBOARDING.md" },
];

export const QUICKSTART_STEPS: QuickstartStep[] = [
  {
    step: "01",
    duration: "1 min",
    title: { en: "Choose Delivery Model", vi: "Chọn mô hình nhận dữ liệu" },
    detail: {
      en: "Use Pull (VerifyAndUpdateIfNewer) for borrowing/liquidations, Push (GetPriceStrict) for zero-arg reads, Bolt v2 for perp Commit-Reveal, or PoR for collateral mint-guards.",
      vi: "Dùng Pull (VerifyAndUpdateIfNewer) cho vay/thanh lý, Push (GetPriceStrict) cho đọc giá không cần payload, Bolt v2 cho Perp Commit-Reveal, hoặc PoR để chặn mint thiếu tài sản bảo chứng.",
    },
    command: "curl -s https://www.astroteam.site/api/pull/health",
  },
  {
    step: "02",
    duration: "2 min",
    title: { en: "Fetch & Verify M-of-N Bundle", vi: "Lấy & xác thực gói M-of-N chữ ký" },
    detail: {
      en: "Fetch packed_observations from /api/pull/v1/prices (or Bolt causal ticks from /api/bolt/v1/ticks/at) and validate Ed25519 signatures locally with @astrooracle/sdk.",
      vi: "Lấy packed_observations từ /api/pull/v1/prices (hoặc tick nhân quả từ /api/bolt/v1/ticks/at) và kiểm tra chữ ký Ed25519 phía client qua @astrooracle/sdk.",
    },
    command: "curl -s \"https://www.astroteam.site/api/pull/v1/prices/BTC%2FUSD?fresh=1\"",
  },
  {
    step: "03",
    duration: "3 min",
    title: { en: "Attach Payload in Gnolang Realm", vi: "Gắn payload vào Gnolang Realm" },
    detail: {
      en: "Call oracle_v2.VerifyAndUpdateIfNewer(cross(cur), feedID, packedObs, minTs, maxAgeSec) so parallel same-block transactions never fail on ErrReplayTimestamp.",
      vi: "Gọi oracle_v2.VerifyAndUpdateIfNewer(cross(cur), feedID, packedObs, minTs, maxAgeSec) để nhiều giao dịch cùng block không bị lỗi ErrReplayTimestamp.",
    },
    command: "pd, err := oracle_v2.VerifyAndUpdateIfNewer(cross, \"BTC/USD\", packedObs, 0, 60)",
  },
  {
    step: "04",
    duration: "2 min",
    title: { en: "Test Zero-Gas & Deploy", vi: "Kiểm thử 0-gas & Triển khai" },
    detail: {
      en: "Dry-run packed observations via ABCI vm/qeval (VerifyPricePacked), run local GnoVM filetests, and broadcast your consumer realm via gnokey or Adena.",
      vi: "Chạy thử gói chữ ký miễn phí gas qua ABCI vm/qeval (VerifyPricePacked), chạy gno test cục bộ rồi deploy realm lên Onyx Testnet.",
    },
    command: "cd gno && gno test -v ./...",
  },
];

export const DELIVERY_COMPARISON: DeliveryRow[] = [
  {
    model: "Astro Pull (On-Demand)",
    latency: "4s cached / ?fresh=1 (3s cooldown)",
    gasModel: {
      en: "Caller pays Ed25519 verification gas per tx",
      vi: "Người gọi tx trả gas xác thực Ed25519 trực tiếp",
    },
    entrypoint: "VerifyAndUpdateIfNewer / UpdatePricePacked",
    bestFor: {
      en: "Lending borrows, liquidations, swaps, CDP health",
      vi: "Vay thế chấp, thanh lý, swap, kiểm tra LTV tức thời",
    },
  },
  {
    model: "Astro Push (Scheduled)",
    latency: "Heartbeat 300s or Deviation trigger",
    gasModel: {
      en: "Zero gas for readers; bounded 158 B ringbuf",
      vi: "Contract đọc miễn phí; relayer trả gas (158 B cố định)",
    },
    entrypoint: "GetPriceStrict / GetPriceNormalized / GetTWAPStrict",
    bestFor: {
      en: "Vault accounting, NAV, read-only Gno consumers",
      vi: "Định giá tài sản thụ động, kế toán NAV, dApp chỉ đọc",
    },
  },
  {
    model: "Astro Bolt v2 (Streams)",
    latency: "250ms WS / 2s SSE causal ticks",
    gasModel: {
      en: "2-phase CommitOrder -> SettleOrder (reclaims deposit)",
      vi: "2 pha CommitOrder -> SettleOrder (tự hoàn storage deposit)",
    },
    entrypoint: "CommitOrder / SettleOrder / CancelExpiredOrder",
    bestFor: {
      en: "Perpetual futures, options, front-run resistant fills",
      vi: "Hợp đồng vĩnh cửu (Perps), quyền chọn, chống front-run",
    },
  },
  {
    model: "Proof of Reserve (PoR)",
    latency: "On-demand M-of-N custody attestation",
    gasModel: {
      en: "Attestor push + O(1) AssertMintAllowed read",
      vi: "Chứng thực M-of-N + đọc AssertMintAllowed siêu nhẹ",
    },
    entrypoint: "UpdateReservePacked / AssertMintAllowed",
    bestFor: {
      en: "Bridged BTC/USDC mint-guards, LST & RWA vaults",
      vi: "Chặn mint wBTC/USDC/LST/RWA khi dự trữ dưới 100%",
    },
  },
];

export const LIVE_CONTRACTS: LiveContractMeta[] = [
  {
    name: "oracle_v2 (Core Realm)",
    role: { en: "M-of-N Ed25519 Pull/Push Oracle & TWAP", vi: "Core Oracle v2 Pull/Push, TWAP & Circuit Breaker" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
    height: "1,772,678",
    enabledHeight: "1,772,688",
    gas: "47,981,877",
    txHash: "UVWdn1GJbcjvte/ea0tPFrdX03UGAkjrynmlQ8b2jiQ=",
  },
  {
    name: "bolt_v2 (Astro Bolt Perp Realm)",
    role: { en: "Hardened 2-Phase Perp Commit-Reveal", vi: "Thanh toán Commit-Reveal 2 pha cho Perps" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
    height: "1,772,690",
    enabledHeight: "1,772,698",
    gas: "17,561,314",
    txHash: "CgFJ4YDs76mW38dCzlaSIgWs1bcGOKNOz1rBuVIVNgk=",
  },
  {
    name: "demo_vault_v2 (Consumer Realm v2)",
    role: { en: "Parallel-safe Atomic LTV Consumer", vi: "Vault vay mẫu dùng VerifyAndUpdateIfNewer" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2",
    height: "1,775,746",
    enabledHeight: "1,775,755",
    gas: "7,926,890",
    txHash: "/IyCHnkeiRQ3is/gJnF79JUGG5HQ/cq5iFCPBccj1Kk=",
  },
  {
    name: "por (Proof of Reserve Realm)",
    role: { en: "Custodial Solvency & Mint Guard", vi: "Chứng thực dự trữ & khóa mint khi thiếu hụt" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por",
    height: "1,705,973",
    enabledHeight: "1,705,973",
    gas: "24,287,273",
  },
  {
    name: "registry (Signer Onboarding)",
    role: { en: "Permissionless Validator Registry", vi: "Cổng đăng ký ứng viên Validator / Signer" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry",
    height: "1,705,974",
    enabledHeight: "1,705,974",
    gas: "10,812,690",
  },
  {
    name: "types_v2 (Codec, I128 & U128)",
    role: { en: "ASTRO_ORACLE_V1 Codec & 128-bit Math", vi: "Bộ giải mã payload, ScalePrice, U128 & I128" },
    kind: "package",
    path: "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types_v2",
    height: "1,772,495",
    enabledHeight: "1,772,501",
    gas: "21,067,810",
    txHash: "bpmMCtIIkpMOtunGcNmduqVqcRgUMiDYF52PVRCxCzY=",
  },
  {
    name: "verifier_v2 (Ed25519 Quorum)",
    role: { en: "Stateless M-of-N Signature & Median", vi: "Kiểm tra trùng lặp signer, spread & trung vị" },
    kind: "package",
    path: "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/verifier_v2",
    height: "1,772,499",
    enabledHeight: "1,772,509",
    gas: "12,396,332",
    txHash: "rQgyA6xDZDfGMCxK5XtIeXZFtHnyQmzjEg3LBjl/7hk=",
  },
  {
    name: "ringbuf_v2 (Bounded Storage + TWAP)",
    role: { en: "O(1) Circular History & Window TWAP", vi: "RingBuffer giới hạn storage & tính TWAP strict" },
    kind: "package",
    path: "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/ringbuf_v2",
    height: "1,772,497",
    enabledHeight: "1,772,508",
    gas: "7,484,909",
    txHash: "pF+dgr7PIWl6kuo3PlNSsgb6d/hEk+iBWF6yHq6OT4A=",
  },
  {
    name: "registry_v2 (3-of-5 -> 5-of-9 Expansion)",
    role: { en: "Dual-Stage Validator Onboarding & Withdraw", vi: "Đăng ký Validator mở rộng 3-of-5 -> 5-of-9 & Rút đơn" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2",
    height: "1,780,210",
    enabledHeight: "1,780,210",
    gas: "20,295,885",
    txHash: "wjHyKURPcFmtVmOMz8AnUXHL7hbonwPr90O7aMVEHQo=",
  },
  {
    name: "vrf (Deterministic M-of-N Randomness)",
    role: { en: "Request-Fulfill Ed25519 Verifiable RNG", vi: "Ngẫu nhiên Xác minh Ed25519 M-of-N" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf",
    height: "1,780,229",
    enabledHeight: "1,780,229",
    gas: "27,345,719",
    txHash: "4H1A5TyXuf3NqoXM0EQDmUK8wAzn+PWY81TxZ9veU00=",
  },
  {
    name: "functions (HTTPS JSON Attestations)",
    role: { en: "SSRF-Guarded Typed Web2 JSON Bridge", vi: "Cầu nối HTTPS JSONPath Xác thực Kiểu Dữ liệu" },
    kind: "realm",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions",
    height: "1,780,239",
    enabledHeight: "1,780,239",
    gas: "30,302,460",
    txHash: "37OI725Qhjd+SF/UvUGJP9Jo7ujBTGgKQU6e8n1UuNo=",
  },
];

export const ABI_ENTRIES: AbiEntry[] = [
  {
    realm: "oracle_v2",
    name: "VerifyAndUpdateIfNewer",
    access: "Public",
    signature: "VerifyAndUpdateIfNewer(cur realm, feedID, packedObs string, minTimestamp, maxAgeSec int64)",
    returns: "(types_v2.PriceData, error)",
    summary: {
      en: "Recommended Pull entrypoint for DeFi & Perps: verifies M-of-N sigs + minTimestamp + maxAgeSec, writes ringbuf if newer, and avoids ErrReplayTimestamp on concurrent same-block txs.",
      vi: "Hàm Pull khuyến nghị cho DeFi/Perps: kiểm tra chữ ký M-of-N + minTimestamp + maxAgeSec, cập nhật ringbuf nếu mới hơn và bỏ qua ErrReplayTimestamp khi nhiều tx chạy cùng block.",
    },
  },
  {
    realm: "oracle_v2",
    name: "UpdatePricePacked",
    access: "Public",
    signature: "UpdatePricePacked(cur realm, feedID, packedObs string)",
    returns: "uint64 (roundID)",
    summary: {
      en: "MsgCall-friendly Pull/Push writer that panics on ErrReplayTimestamp, ErrCircuitBreaker, or quorum failure.",
      vi: "Hàm ghi giá chuẩn cho MsgCall; sẽ panic để rollback giao dịch nếu gặp lỗi replay, circuit breaker hoặc thiếu quorum.",
    },
  },
  {
    realm: "oracle_v2",
    name: "UpdatePricesBatchPacked",
    access: "Public",
    signature: "UpdatePricesBatchPacked(cur realm, packedBatch string)",
    returns: "int (updated count)",
    summary: {
      en: "Atomically pushes newline-delimited feedID|packedObs payloads across multiple feeds in one transaction.",
      vi: "Đẩy nhiều cặp giá cùng lúc theo định dạng dòng feedID|packedObs trong 1 giao dịch duy nhất.",
    },
  },
  {
    realm: "oracle_v2",
    name: "UpdatePricesBatchPackedBestEffort",
    access: "Public",
    signature: "UpdatePricesBatchPackedBestEffort(cur realm, packedBatch string)",
    returns: "(updated int, skipped int)",
    summary: {
      en: "Processes each feed independently in a batch so one paused/replayed feed never reverts valid feeds (emits FeedUpdateSkipped).",
      vi: "Cập nhật từng feed độc lập trong batch để 1 cặp bị tạm dừng/trùng timestamp không làm hủy các cặp hợp lệ khác.",
    },
  },
  {
    realm: "oracle_v2",
    name: "VerifyPricePacked",
    access: "Query",
    signature: "VerifyPricePacked(feedID, packedObs string)",
    returns: "(types_v2.PriceData, error)",
    summary: {
      en: "Stateless read-only M-of-N Ed25519 check callable via zero-gas ABCI vm/qeval without mutating storage.",
      vi: "Kiểm tra chữ ký Ed25519 M-of-N không ghi trạng thái, gọi miễn phí gas qua ABCI vm/qeval.",
    },
  },
  {
    realm: "oracle_v2",
    name: "GetPriceStrict",
    access: "Query",
    signature: "GetPriceStrict(feedID string, maxAgeSec int64)",
    returns: "(types_v2.PriceData, error)",
    summary: {
      en: "Reads latest ring-buffer round enforcing !globalPaused, !feed.Paused, and freshness (defaults to HeartbeatSec if maxAgeSec <= 0).",
      vi: "Đọc giá mới nhất kèm kiểm tra không bị pause và độ tươi dữ liệu (mặc định dùng HeartbeatSec nếu maxAgeSec <= 0).",
    },
  },
  {
    realm: "oracle_v2",
    name: "GetPriceNormalized",
    access: "Query",
    signature: "GetPriceNormalized(feedID string, maxAgeSec int64, targetDecimals uint8)",
    returns: "(types_v2.PriceData, error)",
    summary: {
      en: "Enforces GetPriceStrict and scales fixed-point price safely via types_v2.ScalePrice (e.g. 8 -> 6 decimals for aUSDC collateral).",
      vi: "Gọi GetPriceStrict và quy đổi số thập phân an toàn (ví dụ đổi từ 8 sang 6 chữ số cho aUSDC).",
    },
  },
  {
    realm: "oracle_v2",
    name: "GetTWAPStrict",
    access: "Query",
    signature: "GetTWAPStrict(feedID string, windowSec, maxAgeSec int64, minSamples int)",
    returns: "(uint64, error)",
    summary: {
      en: "Computes time-weighted average over windowSec while requiring freshness and >= minSamples contributing rounds.",
      vi: "Tính giá trung bình TWAP trong cửa sổ windowSec, bắt buộc giá mới nhất còn tươi và đủ tối thiểu minSamples mẫu.",
    },
  },
  {
    realm: "oracle_v2",
    name: "EffectiveMaxDeviationBps",
    access: "Query",
    signature: "EffectiveMaxDeviationBps(feedID string, now int64)",
    returns: "(uint64, error)",
    summary: {
      en: "Returns time-scaled circuit-breaker tolerance (base + elapsedHours * step, clamped at ceiling <= 5000 bps).",
      vi: "Trả về biên độ circuit breaker hiện tại theo thời gian trôi qua (tăng dần tới trần <= 5000 bps).",
    },
  },
  {
    realm: "oracle_v2",
    name: "RegisterFeed",
    access: "Admin",
    signature: "RegisterFeed(cur, feedID, decimals, heartbeatSec, maxDeviationBps, maxDeviationCeilingBps, deviationStepBpsPerHr, maxPublishAgeSec, maxFutureSkewSec, maxSpreadSec, historyCap)",
    returns: "void",
    summary: {
      en: "Registers a new feed (10 args). Enforces maxSpreadSec > 0 and ceiling <= 5000 bps.",
      vi: "Đăng ký feed mới (10 tham số). Bắt buộc maxSpreadSec > 0 và trần biến động <= 5000 bps.",
    },
  },
  {
    realm: "oracle_v2",
    name: "ForceSyncPricePacked",
    access: "Admin",
    signature: "ForceSyncPricePacked(cur realm, feedID, packedObs string)",
    returns: "uint64 (roundID)",
    summary: {
      en: "Downtime recovery entrypoint: bypasses circuit-breaker & TWAP bounds while still verifying M-of-N Ed25519 signatures and per-signer anti-replay.",
      vi: "Khôi phục feed sau thời gian dừng: bỏ qua ngưỡng lệch giá/TWAP nhưng vẫn bắt buộc xác thực đủ chữ ký M-of-N và chống replay.",
    },
  },
  {
    realm: "oracle_v2",
    name: "ExportStateJSON / ExportFeedHistoryJSON",
    access: "Query",
    signature: "ExportStateJSON() | ExportFeedHistoryJSON(feedID string, limit int)",
    returns: "string (JSON)",
    summary: {
      en: "Exports full oracle telemetry, active signers, time-scaled breaker bounds, and historical ring-buffer rounds for UI & SDKs.",
      vi: "Xuất toàn bộ trạng thái oracle, danh sách signer, ngưỡng biến động và lịch sử ring buffer dạng JSON.",
    },
  },
  {
    realm: "bolt_v2",
    name: "CommitOrder",
    access: "Public",
    signature: "CommitOrder(cur realm, feedID, side string, sizeUSD, leverageBps, acceptablePrice uint64)",
    returns: "uint64 (orderID)",
    summary: {
      en: "Phase 1 Perp order commitment at Block N with directional slippage limit (LONG fill <= acceptablePrice, SHORT fill >= acceptablePrice).",
      vi: "Pha 1 ghi nhận cam kết lệnh ở Block N kèm giới hạn trượt giá có hướng.",
    },
  },
  {
    realm: "bolt_v2",
    name: "SettleOrder",
    access: "Public",
    signature: "SettleOrder(cur realm, orderID uint64, packedObs string)",
    returns: "(fillPrice uint64, notionalBase uint64)",
    summary: {
      en: "Phase 2 settlement at Block >= N+1 proving tick.Timestamp > commitTime via VerifyAndUpdateIfNewer, deleting active map entry to reclaim storage deposit.",
      vi: "Pha 2 khớp lệnh từ Block >= N+1 bằng tick có timestamp > commitTime, sau đó xóa khỏi activeOrders để hoàn storage deposit.",
    },
  },
  {
    realm: "bolt_v2",
    name: "CancelExpiredOrder",
    access: "Public",
    signature: "CancelExpiredOrder(cur realm, orderID uint64)",
    returns: "void",
    summary: {
      en: "Cancels an unsettled order ONLY after MaxSettleWindowSec (180s) has elapsed — prevents free-option / last-look cancellations.",
      vi: "Chỉ cho phép hủy lệnh sau khi quá hạn 180s để chặn hành vi hủy lệnh lựa chọn có lợi (free-option exploit).",
    },
  },
  {
    realm: "demo_vault_v2",
    name: "EvaluatePositionWithPull",
    access: "Public",
    signature: "EvaluatePositionWithPull(cur, feedID, collateralAmt, collateralDecimals, debtUSD, maxAgeSec, packedObs)",
    returns: "(collateralValueUSD uint64, ltvBps uint64, healthy bool)",
    summary: {
      en: "Reference DeFi vault evaluating 75% max LTV atomically using parallel-safe oracle_v2.VerifyAndUpdateIfNewer.",
      vi: "Vault vay mẫu kiểm tra ngưỡng LTV tối đa 75% một cách nguyên tử, hỗ trợ nhiều tx Pull trong cùng block.",
    },
  },
  {
    realm: "por",
    name: "UpdateReservePacked",
    access: "Public",
    signature: "UpdateReservePacked(cur realm, reserveID, packedAttestations string)",
    returns: "uint64 (roundID)",
    summary: {
      en: "Verifies M-of-N custody reserve attestations (ASTRO_POR_V1) and auto-pauses minting if backing_ratio_bps drops below min_backing_bps.",
      vi: "Xác thực chữ ký dự trữ M-of-N (ASTRO_POR_V1) và tự động khóa mint nếu tỷ lệ bảo chứng tụt dưới ngưỡng.",
    },
  },
  {
    realm: "por",
    name: "AssertMintAllowed",
    access: "Query",
    signature: "AssertMintAllowed(reserveID string, mintAmountScaled uint64)",
    returns: "(bool, string)",
    summary: {
      en: "Read-only Mint-Guard hook for wrapped/LST realms checking solvency ratio, attestation age, manual/auto pause, and mint cap.",
      vi: "Hàm kiểm tra an toàn trước khi mint cho token wrapped/LST: kiểm tra tỷ lệ bảo chứng, độ tươi, cờ pause và trần mint.",
    },
  },
  {
    realm: "registry",
    name: "ApplyAsSigner",
    access: "Public",
    signature: "ApplyAsSigner(cur realm, pubKeyHex, moniker, organization, region, contact, infraSpec string)",
    returns: "void",
    summary: {
      en: "Submits an independent Ed25519 validator application on-chain for committee review.",
      vi: "Nộp đơn đăng ký vận hành node signer Ed25519 độc lập trực tiếp lên chuỗi để hội đồng xét duyệt.",
    },
  },
];

export function buildIntegrationSnippets(ctx: CookbookContext): CookbookEntry[] {
  const pkgBase = "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle";
  const rBase = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle";
  const porRealm = ctx.porRealm || `${rBase}/por`;
  const registryRealm = ctx.registryRealm || `${rBase}/registry`;
  const boltRealm = ctx.boltRealm || `${rBase}/bolt_v2`;

  return [
    {
      id: "gnolang",
      tabLabel: "Gnolang Pull",
      title: { en: "Parallel-Safe Pull + Collateral Normalization", vi: "Tích hợp Pull Song song & Quy đổi Thập phân" },
      description: {
        en: "Use oracle_v2.VerifyAndUpdateIfNewer so two borrowers or liquidators settling in the exact same block never revert with ErrReplayTimestamp.",
        vi: "Sử dụng oracle_v2.VerifyAndUpdateIfNewer để hai người dùng vay hoặc thanh lý trong cùng một block/giây không bị lỗi ErrReplayTimestamp.",
      },
      notes: [
        { en: "Requires Inter-Realm v2 cross(cur) call into oracle_v2.", vi: "Bắt buộc dùng cross(cur) theo chuẩn Inter-Realm v2 khi gọi oracle_v2." },
        { en: "Use GetPriceNormalized(..., 6) for 6-decimal collateral tokens like aUSDC.", vi: "Dùng GetPriceNormalized(..., 6) khi định giá tài sản thế chấp 6 số lẻ như aUSDC." },
      ],
      code: `package my_lending_protocol

import (
    "${pkgBase}/types_v2"
    "${ctx.oracleRealm}"
)

func BorrowAndCheckTWAP(
    cur realm,
    feedID string,
    packedObs string,
) (spot types_v2.PriceData, ausdcPrice uint64, twap1e8 uint64) {
    // 1. Verify M-of-N Ed25519 signatures (parallel-safe in same block)
    var err error
    if packedObs != "" {
        spot, err = oracle_v2.VerifyAndUpdateIfNewer(cross(cur), feedID, packedObs, 0, 60)
    } else {
        spot, err = oracle_v2.GetPriceStrict(feedID, 60)
    }
    if err != nil {
        panic(err)
    }

    // 2. Normalize 8-decimal oracle quote to 6 decimals for collateral math
    norm6, err := oracle_v2.GetPriceNormalized(feedID, 60, 6)
    if err != nil {
        panic(err)
    }

    // 3. Cross-check 30-min TWAP with at least 2 ring-buffer samples
    twap1e8, err = oracle_v2.GetTWAPStrict(feedID, 1800, 60, 2)
    if err != nil {
        panic(err)
    }
    return spot, norm6.Price, twap1e8
}`,
    },
    {
      id: "perps",
      tabLabel: "Perps v2",
      title: { en: "2-Phase Commit-Reveal Perps + I128 + Atomic Adena", vi: "Khớp lệnh Perps 2 pha + I128 + Gom TX Adena" },
      description: {
        en: "Combine directional AcceptablePrice protection, causal Bolt ticks (tick.Timestamp > commitTime), signed I128 math, and single-popup Approve + CommitOrder.",
        vi: "Kết hợp giới hạn giá có hướng AcceptablePrice, tick Bolt nhân quả sau thời điểm commit, toán học có dấu I128 và gom Approve + CommitOrder trong 1 lần ký.",
      },
      notes: [
        { en: "Always delete() closed orders/positions to reclaim GnoVM storage deposits.", vi: "Luôn delete() lệnh/vị thế đã đóng để thu hồi storage deposit GNOT." },
        { en: "CancelExpiredOrder unlocks only after 180s to defeat free-option exploits.", vi: "CancelExpiredOrder chỉ mở khóa sau 180s để chặn hành vi hủy lệnh khôn lỏi." },
      ],
      code: `// --- Part A: Gnolang Perps Adapter (on-chain) ---
import (
    "${pkgBase}/types_v2"
    "${ctx.oracleRealm}"
)

func SettlePerpFill(cur realm, feedID, packedObs string, commitTime int64, signedDelta int64) (types_v2.PriceData, types_v2.I128) {
    // Strictly requires tick timestamp >= commitTime + 1
    fill, err := oracle_v2.VerifyAndUpdateIfNewer(cross(cur), feedID, packedObs, commitTime+1, 60)
    if err != nil {
        panic(err)
    }
    // Pure math/bits signed 128-bit arithmetic (no float64 nondeterminism)
    pnlDelta := types_v2.I128FromInt64(signedDelta)
    return fill, pnlDelta
}

// --- Part B: TypeScript Client (@astrooracle/sdk v0.2.0) ---
import { AstroOracleClient, computeAcceptablePriceBigInt, parseFixedBigInt } from "@astrooracle/sdk";

const astro = AstroOracleClient.forOnyx({
  oracleRealm: "${ctx.oracleRealm}",
  boltRealm: "${boltRealm}",
});

const tick = await astro.fetchBoltTick("BTC/USD", { fresh: true });
const acceptablePrice = computeAcceptablePriceBigInt(tick.mark_price, "LONG", 50); // +0.50% max fill

const approveMsg = astro.buildCallMessage({
  caller,
  pkgPath: "gno.land/r/astrodex/ausdc",
  func: "Approve",
  args: ["g1perps_vault...", "1000000000"],
});
const commitMsg = astro.buildBoltV2CommitMessage({
  caller,
  feedID: "BTC/USD",
  side: "LONG",
  sizeUSD: parseFixedBigInt("1000", 8),
  leverageBps: 100_000, // 10x
  acceptablePrice,
  send: "100000ugnot",
});

// 1 Adena confirmation popup for both messages:
await astro.executeMessagesViaAdena({ messages: [approveMsg, commitMsg], memo: "Approve + CommitOrder" });

// Block >= N+1: fetch earliest causal tick strictly after commitTime and settle
const causalTick = await astro.fetchBoltTickAfter("BTC/USD", commitTime);
const settleMsg = astro.buildBoltV2SettleMessage({
  caller,
  orderID,
  packedObservations: causalTick.packed_observations,
});`,
    },
    {
      id: "ts-sdk",
      tabLabel: "TS SDK v0.2",
      title: { en: "@astrooracle/sdk v0.2.0 Client, 0-Gas Verify & WS", vi: "@astrooracle/sdk v0.2.0, Kiểm tra 0-Gas & WebSocket" },
      description: {
        en: "Zero-dependency TypeScript SDK configured for astroteam.site with multi-RPC failover, transient GET retries, local WebCrypto verification, and auto-reconnecting Bolt WS.",
        vi: "SDK TypeScript không phụ thuộc ngoài, hỗ trợ failover nhiều RPC, retry tự động, kiểm tra chữ ký WebCrypto và tự kết nối lại WebSocket Bolt.",
      },
      notes: [
        { en: "Link locally in package.json via \"@astrooracle/sdk\": \"file:../AstroOracle/sdk/ts\".", vi: "Liên kết cục bộ trong package.json qua \"@astrooracle/sdk\": \"file:../AstroOracle/sdk/ts\"." },
        { en: "Supports Node >= 18.17 and modern browsers.", vi: "Tương thích Node >= 18.17 và các trình duyệt hiện đại." },
      ],
      code: `import {
  AstroOracleClient,
  formatFixedBigInt,
  scaleFixedBigInt,
} from "@astrooracle/sdk";

const astro = AstroOracleClient.forOnyx({
  rpcUrl: "${ctx.aggregatorUrl}/v1/rpc",
  rpcUrls: ["${ctx.rpcUrl}"],
  aggregatorUrl: "${ctx.aggregatorUrl}",
  boltUrl: "${ctx.boltUrl}",
  maxRetries: 2,
  retryDelayMs: 150,
});

// 1. Fetch fresh bundle (?fresh=1 bypasses 4s cache; 3000ms per-IP cooldown)
const bundle = await astro.fetchPullBundle("BTC/USD", { fresh: true, maxAgeSec: 60 });

// 2. Verify ASTRO_ORACLE_V1 Ed25519 signatures locally (WebCrypto) + 0-gas on-chain simulation
await astro.verifyBundle(bundle, { expectedFeedId: "BTC/USD", minSigners: 3 });
const qeval = await astro.verifyPricePackedOnChain("BTC/USD", bundle.packed_observations);
console.log("0-gas verify:", qeval.ok, "signers:", qeval.signerCount);

// 3. Normalized collateral price + strict TWAP via ABCI vm/qeval
const ausdcQuote = await astro.getPriceNormalized("BTC/USD", 60, 6);
const twap = await astro.getTWAPStrict("BTC/USD", 1800, 60, 2);
if (ausdcQuote.ok && ausdcQuote.priceBigInt !== undefined) {
  console.log("6-dec BTC:", formatFixedBigInt(ausdcQuote.priceBigInt, 6));
  console.log("18-dec:", scaleFixedBigInt(ausdcQuote.priceBigInt, 6, 18).toString());
}

// 4. Subscribe to 250ms Bolt WS stream with exponential backoff reconnect
const sub = astro.subscribeBoltStream(
  ["BTC/USD", "ETH/USD"],
  (tick) => console.log(tick.feed_id, formatFixedBigInt(tick.mark_price, 8)),
  {
    streamUrl: "wss://bolt.astroteam.site/v1/bolt/ws",
    autoReconnect: true,
    heartbeatTimeoutMs: 10_000,
  }
);`,
    },
    {
      id: "go-sdk",
      tabLabel: "Go Keeper",
      title: { en: "Go Off-Chain Pull-SDK & Keeper Gas Trimming", vi: "Go Off-Chain SDK & Tối ưu Gas cho Keeper Bot" },
      description: {
        en: "Use offchain/pkg/client inside liquidation or Perps Keeper bots with client-side Ed25519 verification, causal tick polling, and TrimToQuorum gas reduction.",
        vi: "Dùng offchain/pkg/client cho bot thanh lý/Keeper với xác thực chữ ký phía client, truy vấn tick nhân quả và TrimToQuorum để giảm gas on-chain.",
      },
      notes: [
        { en: "TrimToQuorum deduplicates signers, picks M freshest, sorts by pubkey, and repacks.", vi: "TrimToQuorum lọc trùng, chọn M chữ ký mới nhất, sắp xếp pubkey và đóng gói lại." },
        { en: "Set VerifySignatures: true before spending GNOT gas on Keeper broadcasts.", vi: "Nên bật VerifySignatures: true trước khi đốt gas gửi tx lên chuỗi." },
      ],
      code: `package main

import (
    "context"
    "fmt"
    "time"

    "github.com/astrooracle/offchain/pkg/aggregator"
    "github.com/astrooracle/offchain/pkg/client"
)

func runKeeperStep(ctx context.Context, commitTime int64) error {
    cli, err := client.New("${ctx.aggregatorUrl}")
    if err != nil {
        return err
    }
    cli.SetRetryPolicy(2, 150*time.Millisecond)

    // 1. Pull bundle with local Ed25519 + domain-separation verification
    bundle, err := cli.FetchBundleWithOptions(ctx, "BTC/USD", client.BundleOptions{
        Fresh:            true,
        MaxAgeSec:        60,
        MinSigners:       3,
        VerifySignatures: true,
        ChainID:          "${ctx.chainId}",
        RealmPath:        "${ctx.oracleRealm}",
    })
    if err != nil {
        return err
    }

    // 2. Or fetch earliest causal Bolt tick after commitTime
    tick, err := cli.FetchBoltTickAfter(ctx, "${ctx.boltUrl}", "BTC/USD", commitTime, commitTime+180)
    if err != nil {
        return err
    }

    // 3. Trim 4 signers -> exact 3/3 threshold to minimize GnoVM verify gas
    minimal, err := client.TrimToQuorum(aggregator.PriceBundle{
        FeedID:       tick.FeedID,
        Decimals:     tick.Decimals,
        Threshold:    tick.Threshold,
        Observations: tick.Observations,
    }, 3)
    if err != nil {
        return err
    }

    fmt.Printf("Ready SettleOrder payload (%d signers): %d chars (full bundle: %d)\\n",
        minimal.SignerCount, len(minimal.PackedObservations), len(bundle.PackedObservations))
    return nil
}`,
    },
    {
      id: "por",
      tabLabel: "Proof of Reserve",
      title: { en: "PoR Solvency Attestation & Mint-Guard Realm", vi: "Tích hợp Khóa Mint Bằng Proof of Reserve (PoR)" },
      description: {
        en: "Protect wrapped bridges, LSTs, and RWA tokens from undercollateralized minting by querying por.AssertMintAllowed() before issuing tokens.",
        vi: "Bảo vệ token bridge, LST và RWA khỏi rủi ro mint vượt dự trữ bằng cách kiểm tra por.AssertMintAllowed() trước khi phát hành token.",
      },
      notes: [
        { en: "Hosted /api/por currently serves synthetic demo data (simulated: true).", vi: "API /api/por hiện chạy ở chế độ mô phỏng demo (simulated: true)." },
        { en: "Use isolated signing keys via ASTRO_POR_SIGNER_SEEDS_HEX in production.", vi: "Trong production cần tách riêng bộ khóa PoR qua ASTRO_POR_SIGNER_SEEDS_HEX." },
      ],
      code: `package wrapped_btc

import (
    "${porRealm}"
)

func MintWithPoRGuard(cur realm, reserveID string, packedAttestations string, amountScaled uint64) {
    // 1. Optional: refresh custodial solvency attestation atomically
    if packedAttestations != "" {
        por.UpdateReservePacked(cross(cur), reserveID, packedAttestations)
    }

    // 2. Halt minting if reserves < liabilities, stale age, or paused
    allowed, reason := por.AssertMintAllowed(reserveID, amountScaled)
    if !allowed {
        panic("mint blocked by Astro PoR Mint-Guard: " + reason)
    }

    // 3. Proceed to mint wrapped/LST shares
}`,
    },
    {
      id: "deploy",
      tabLabel: "Deploy v2",
      title: { en: "Sequential Deployment on Onyx & CLI Bootstrap", vi: "Triển khai Tuần tự lên Onyx & Khởi tạo CLI" },
      description: {
        en: "Onyx Testnet enables added packages asynchronously in inert blocks. Deploy packages before consumers and poll vm/qfile between steps.",
        vi: "Onyx Testnet kích hoạt package qua các block inert bất đồng bộ. Cần deploy package nền trước và chờ vm/qfile xác nhận trước khi deploy realm kế tiếp.",
      },
      notes: [
        { en: "Deploy order: types_v2 -> ringbuf_v2 -> verifier_v2 -> oracle_v2 -> bolt_v2 -> demo_vault_v2.", vi: "Thứ tự chuẩn: types_v2 -> ringbuf_v2 -> verifier_v2 -> oracle_v2 -> bolt_v2 -> demo_vault_v2." },
        { en: "Exclude *_test.gno and *_filetest.gno when staging to minimize GNOT deposit.", vi: "Loại bỏ file *_test.gno / *_filetest.gno khi đẩy lên mạng để tiết kiệm phí storage deposit." },
      ],
      code: `# 1. Automated stage, rewrite namespace, addpkg & bootstrap:
powershell -ExecutionPolicy Bypass -File .\\scripts\\deploy-onyx.ps1 \`
  -Namespace "${ctx.namespace}" \`
  -KeyName "${ctx.keyName}" \`
  -Bootstrap

# 2. Verify module activation before deploying downstream realms:
# abci_query path="vm/qfile" data="gno.land/r/${ctx.namespace}/astrooracle/oracle_v2/gnomod.toml"

# 3. Bootstrap signer + 10-arg v2 feed manually via gnokey:
gnokey maketx call -pkgpath "gno.land/r/${ctx.namespace}/astrooracle/oracle_v2" \`
  -func "AddSigner" -args "<64_hex_ed25519_pubkey>" -args "my-validator" \`
  -gas-fee "1000000ugnot" -gas-wanted "10000000" \`
  -chainid "${ctx.chainId}" -remote "${ctx.rpcUrl}" ${ctx.keyName}

gnokey maketx call -pkgpath "gno.land/r/${ctx.namespace}/astrooracle/oracle_v2" \`
  -func "RegisterFeed" \`
  -args "BTC/USD" -args "8" -args "300" \`
  -args "1000" -args "3000" -args "300" \`
  -args "60" -args "15" -args "30" -args "32" \`
  -gas-fee "1000000ugnot" -gas-wanted "15000000" \`
  -chainid "${ctx.chainId}" -remote "${ctx.rpcUrl}" ${ctx.keyName}`,
    },
    {
      id: "validator",
      tabLabel: "Validator Node",
      title: { en: "Run an Independent Signer & Bolt Node (24/7)", vi: "Vận hành Node Signer & Bolt Độc lập (24/7)" },
      description: {
        en: "Validators hold zero GNOT on signer keys and push signed Ed25519 observations independently into AstroOracle / Bolt collectors.",
        vi: "Validator không cần giữ GNOT trong khóa ký và có thể chạy node signer độc lập, đẩy chữ ký trực tiếp vào hệ thống tổng hợp.",
      },
      notes: [
        { en: "Windows 24/7 scripts live in offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md.", vi: "Bộ script chạy tự động trên Windows nằm tại offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md." },
        { en: "Signers & oracle_v2 MUST share exact chainID + realmPath domain tag.", vi: "Signer và contract oracle_v2 bắt buộc dùng chung chính xác chainID và realmPath." },
      ],
      code: `# 1. Generate a fresh Ed25519 signer seed + public key
cd offchain
go run ./cmd/astro-signer -keygen

# 2. Start independent signer (8 CEX venues, zero GNOT needed)
go run ./cmd/astro-signer \`
  -listen 127.0.0.1:8081 \`
  -chain-id ${ctx.chainId} \`
  -realm ${ctx.oracleRealm} \`
  -seed-file %LOCALAPPDATA%\\AstroOracle\\secrets\\signer.seed

# 3. Federated observation submission into astro-bolt collector:
curl -X POST https://bolt.astroteam.site/v1/bolt/observations \\
  -H "Authorization: Bearer <submit_token>" \\
  -H "Content-Type: application/json" \\
  -d '{"feed_id":"BTC/USD","decimals":8,"observation":{"price":4655000000000,"timestamp":1796970000,"pub_key_hex":"...","signature_hex":"..."}}'

# 4. Register your node pubkey on-chain via ${registryRealm}:
# Call registry.ApplyAsSigner(pubKeyHex, moniker, organization, region, contact, infraSpec)`,
    },
    {
      id: "pusher",
      tabLabel: "Live Pusher",
      title: { en: "Multi-CEX Batch Push Relayer (`astro-push`)", vi: "Đẩy giá hàng loạt từ 8 sàn CEX (`astro-push`)" },
      description: {
        en: "Fetch trimmed medians across Coinbase, Kraken, Binance.US, Bitstamp, KuCoin, OKX, Binance, and Bybit, sign M-of-N observations, and broadcast UpdatePricesBatchPacked.",
        vi: "Tổng hợp trung vị từ 8 sàn CEX (Coinbase, Kraken, Binance.US, Bitstamp, KuCoin, OKX, Binance, Bybit), ký M-of-N và đẩy lên oracle_v2 qua UpdatePricesBatchPacked.",
      },
      notes: [
        { en: "Keep relayer GNOT balance funded (cron wallet: g17rpjnyn63jf4zmy5cjf3y2dvmkkxue0jr4rxsu).", vi: "Đảm bảo ví relayer luôn có sẵn testnet GNOT để trả phí gas định kỳ." },
        { en: "Use UpdatePricesBatchPackedBestEffort to avoid one halted feed reverting the batch.", vi: "Có thể dùng UpdatePricesBatchPackedBestEffort để 1 feed lỗi không làm revert cả batch." },
      ],
      code: `cd offchain
go run ./cmd/astro-push \`
  -chain-id ${ctx.chainId} \`
  -realm ${ctx.oracleRealm} \`
  -vault ${ctx.vaultRealm} \`
  -remote ${ctx.rpcUrl} \`
  -rounds 3 \`
  -eval-vault=true`,
    },
  ];
}

export const ACTIVE_SIGNERS: SignerSpecRow[] = [
  {
    label: "signer-1",
    pubKeyHex: "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b",
    role: { en: "Core Signer Committee", vi: "Hội đồng Ký Cốt lõi" },
    height: "#1,772,709",
  },
  {
    label: "signer-2",
    pubKeyHex: "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8",
    role: { en: "Core Signer Committee", vi: "Hội đồng Ký Cốt lõi" },
    height: "#1,772,710",
  },
  {
    label: "signer-3",
    pubKeyHex: "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368",
    role: { en: "Core Signer Committee", vi: "Hội đồng Ký Cốt lõi" },
    height: "#1,772,711",
  },
  {
    label: "AstroTeam",
    pubKeyHex: "b71595b6ea5db1b742bf87acfb38dc71cb85e9e49f875067c2e714673d2c3a2a",
    role: { en: "Independent 24/7 Validator (pull/bolt.astroteam.site)", vi: "Validator Độc lập 24/7 (pull/bolt.astroteam.site)" },
    height: "#1,772,712",
  },
];

export const REGISTERED_FEEDS: FeedSpecRow[] = [
  { feedId: "ATOM/USD", decimals: 8, baseMaxDevBps: 1000, ceilingBps: 3000, stepBpsPerHr: 300, heartbeatSec: 300, maxAgeSec: 60, skewSec: 15, spreadSec: 30, historyCap: 32 },
  { feedId: "BTC/USD", decimals: 8, baseMaxDevBps: 1000, ceilingBps: 3000, stepBpsPerHr: 300, heartbeatSec: 300, maxAgeSec: 60, skewSec: 15, spreadSec: 30, historyCap: 32 },
  { feedId: "ETH/USD", decimals: 8, baseMaxDevBps: 1000, ceilingBps: 3000, stepBpsPerHr: 300, heartbeatSec: 300, maxAgeSec: 60, skewSec: 15, spreadSec: 30, historyCap: 32 },
  { feedId: "GNOT/USD", decimals: 8, baseMaxDevBps: 1000, ceilingBps: 3000, stepBpsPerHr: 300, heartbeatSec: 300, maxAgeSec: 60, skewSec: 15, spreadSec: 30, historyCap: 32 },
  { feedId: "USDC/USD", decimals: 8, baseMaxDevBps: 1000, ceilingBps: 2500, stepBpsPerHr: 200, heartbeatSec: 300, maxAgeSec: 60, skewSec: 15, spreadSec: 30, historyCap: 32 },
];

export const CRYPTO_SPEC_DIAGRAM = `Payload =
  "ASTRO_ORACLE_V1"                (15 ASCII bytes domain tag)
  || uint16_be(len(chainID))       || []byte(chainID)       // e.g. "onyx-1"
  || uint16_be(len(realmPath))     || []byte(realmPath)     // isolates oracle vs oracle_v2
  || uint16_be(len(feedID))        || []byte(feedID)        // e.g. "BTC/USD"
  || uint64_be(price)                                       // scaled by 10^decimals
  || uint8(decimals)                                        // standard USD = 8
  || uint64_be(uint64(timestamp))                           // Unix seconds

Digest    = SHA256(Payload)                                 // 32 bytes
Signature = Ed25519.Sign(privKey, Digest[:])                // 64 bytes -> 128 hex`;

export const WIRE_FORMAT_SAMPLE = `# Single-feed packed_observations (passed to UpdatePricePacked / VerifyAndUpdateIfNewer / SettleOrder):
price,timestamp,pubKeyHex,sigHex;price2,timestamp2,pubKeyHex2,sigHex2

# Multi-feed batch payload (passed to UpdatePricesBatchPacked / UpdatePricesBatchPackedBestEffort):
ATOM/USD|99515000,1796970000,201a09...,sig1;99520000,1796970001,b71595...,sig2
BTC/USD|4673791000000,1796970000,201a09...,sig1;4673800000000,1796970001,b71595...,sig2`;

export const MIGRATION_ROWS: MigrationRow[] = [
  {
    area: "RegisterFeed / UpdateFeedConfig",
    v1: "8 args / 6 args",
    v2: "10 args / 8 args (+CeilingBps, +StepBpsPerHr)",
    note: {
      en: "Time-scaled breaker widens up to maxDeviationCeilingBps (hard-capped 5000 bps). maxSpreadSec <= 0 rejects.",
      vi: "Thêm trần & bước nới biên độ theo giờ (tối đa 5000 bps). Bắt buộc maxSpreadSec > 0.",
    },
  },
  {
    area: "Same-Block Pull Concurrency",
    v1: "UpdatePricePacked (panics on replay)",
    v2: "VerifyAndUpdateIfNewer(cur, feed, packed, minTs, maxAge)",
    note: {
      en: "Safely ignores ErrReplayTimestamp when multiple DeFi txs read/update in the same block.",
      vi: "Không panic khi 2 giao dịch cùng block gửi trùng timestamp sau khi đã xác thực đủ chữ ký.",
    },
  },
  {
    area: "bolt -> bolt_v2 Execution",
    v1: "CommitPerpOrder (6 args) + SettlePerpOrderWithBolt (3 args)",
    v2: "CommitOrder (5 args, directional) + SettleOrder (2 args) + locked Cancel",
    note: {
      en: "Eliminates free-option cancels (<180s), removes global seq contention, and deletes active map keys to refund deposit.",
      vi: "Khóa hủy sớm (<180s), bỏ khóa seq toàn cục, xóa storage lệnh đã khớp và giữ 32 lịch sử gần nhất.",
    },
  },
  {
    area: "demo_vault -> demo_vault_v2",
    v1: "Uses oracle.UpdatePricePacked",
    v2: "Uses oracle_v2.VerifyAndUpdateIfNewer",
    note: {
      en: "Active on Onyx at Height #1,775,746 (enabled #1,775,755).",
      vi: "Đã hoạt động live trên Onyx từ block #1,775,746.",
    },
  },
  {
    area: "ExportStateJSON & ExportBoltJSON",
    v1: "Flat bolt orders[]; no ceiling/step fields",
    v2: "deviation_step_bps_per_hour, effective_max_deviation_bps, active_orders[] + recent_orders[]",
    note: {
      en: "@astrooracle/sdk v0.2.0 and gnoRpc.ts automatically normalize both v1 and v2 payloads.",
      vi: "@astrooracle/sdk v0.2.0 và gnoRpc.ts tự động chuẩn hóa cả dữ liệu v1 lẫn v2.",
    },
  },
  {
    area: "@astrooracle/sdk",
    v1: "0.1.0 (buildBoltCommitMessage / Settle)",
    v2: "0.2.0 (computeAcceptablePriceBigInt, fetchBoltTickAfter, 0-gas qeval helpers, WS backoff)",
    note: {
      en: "Legacy v1 Bolt builders remain exported as @deprecated for backward compatibility.",
      vi: "Các hàm v1 cũ được giữ lại với nhãn @deprecated để tránh gãy code cũ.",
    },
  },
];

export const MIGRATION_CHECKLIST: LocalizedText[] = [
  {
    en: "Update realmPath to oracle_v2 across all signers, aggregator, bolt gateway, relayer, and frontend configs simultaneously — ASTRO_ORACLE_V1 signatures bind to realmPath.",
    vi: "Cập nhật đồng bộ realmPath sang oracle_v2 ở cả signer, aggregator, bolt, relayer và web — chữ ký ASTRO_ORACLE_V1 gắn chặt vào realmPath.",
  },
  {
    en: "Wait for Onyx inert activation (vm/qfile gnomod.toml) on types_v2, ringbuf_v2, verifier_v2 before broadcasting oracle_v2, bolt_v2, or demo_vault_v2.",
    vi: "Chờ package nền kích hoạt qua vm/qfile trên Onyx trước khi broadcast các realm phụ thuộc như oracle_v2, bolt_v2, demo_vault_v2.",
  },
  {
    en: "Clear browser overrides when switching realms (already handled via STORAGE_KEY v7 in Web Terminal).",
    vi: "Làm mới cấu hình override cục bộ trong trình duyệt khi đổi sang contract v2 (đã tự động qua STORAGE_KEY v7).",
  },
  {
    en: "Switch Perps/Vault contracts from UpdatePricePacked to VerifyAndUpdateIfNewer before opening concurrent user traffic.",
    vi: "Chuyển contract tiêu thụ từ UpdatePricePacked sang VerifyAndUpdateIfNewer để chịu tải nhiều giao dịch cùng block.",
  },
];

export const ONCHAIN_ERROR_REF: ErrorReferenceRow[] = [
  {
    code: "ErrReplayTimestamp",
    realm: "oracle_v2",
    cause: {
      en: "Per-signer timestamp (lastSignerTs) or batch median timestamp is <= latest committed value.",
      vi: "Timestamp của từng signer hoặc trung vị batch nhỏ hơn/bằng vòng đã ghi gần nhất.",
    },
    fix: {
      en: "Use VerifyAndUpdateIfNewer for parallel DeFi txs, or pass ?fresh=1 on Pull-API.",
      vi: "Dùng VerifyAndUpdateIfNewer cho tx DeFi song song hoặc gọi ?fresh=1 lấy bundle mới.",
    },
  },
  {
    code: "ErrCircuitBreaker",
    realm: "oracle_v2",
    cause: {
      en: "Price move exceeds effective_max_deviation_bps (time-scaled up to ceiling <= 5000 bps).",
      vi: "Mức biến động vượt effective_max_deviation_bps (được nới dần theo giờ tới trần <= 5000 bps).",
    },
    fix: {
      en: "Inspect EffectiveMaxDeviationBps() or recover via Admin ForceSyncPricePacked.",
      vi: "Kiểm tra EffectiveMaxDeviationBps() hoặc dùng quyền Admin gọi ForceSyncPricePacked để đồng bộ lại.",
    },
  },
  {
    code: "ErrStalePrice / ErrNoPriceData",
    realm: "oracle_v2",
    cause: {
      en: "On-chain round or packed observation exceeds maxAgeSec / MaxPublishAgeSec (60s), or minTimestamp not met.",
      vi: "Giá trên chain hoặc trong gói Pull đã quá hạn maxAgeSec / 60s, hoặc chưa đạt minTimestamp.",
    },
    fix: {
      en: "Attach a fresh Pull bundle or causal Bolt tick (?fresh=1) inside the transaction.",
      vi: "Đính kèm bundle Pull mới nhất hoặc tick Bolt sau thời điểm commit.",
    },
  },
  {
    code: "ErrUnauthorized / ErrPaused / ErrFeedPaused",
    realm: "oracle_v2",
    cause: {
      en: "Caller lacks Admin/Guardian role, or oracle/feed is emergency-paused.",
      vi: "Địa chỉ gọi không có quyền Admin/Guardian, hoặc toàn hệ thống/cặp tiền đang bị tạm dừng.",
    },
    fix: {
      en: "Check ExportStateJSON().global_paused & feed.paused; unpause via Admin if safe.",
      vi: "Kiểm tra cờ global_paused & paused trong ExportStateJSON(); Admin mở lại khi thị trường ổn định.",
    },
  },
  {
    code: "ErrInvalidMaxSpread / ErrInvalidFeedConfig",
    realm: "oracle_v2",
    cause: {
      en: "maxSpreadSec <= 0, ceiling > 5000 bps, or ceiling < base max_deviation_bps.",
      vi: "Tham số maxSpreadSec <= 0, trần > 5000 bps hoặc trần nhỏ hơn ngưỡng cơ bản.",
    },
    fix: {
      en: "Set maxSpreadSec > 0 (e.g. 30s) and valid bounds in RegisterFeed / UpdateFeedConfig.",
      vi: "Đặt maxSpreadSec > 0 (ví dụ 30s) và ceiling >= base trong RegisterFeed / UpdateFeedConfig.",
    },
  },
  {
    code: "ErrTWAPDivergence / ErrInsufficientSamples",
    realm: "oracle_v2",
    cause: {
      en: "Spot price diverges from GnoSwap TWAP bound or fewer than minSamples rounds exist in windowSec.",
      vi: "Giá spot lệch quá ngưỡng TWAP hoặc chưa đủ số mẫu tối thiểu trong cửa sổ ring buffer.",
    },
    fix: {
      en: "Allow relayer heartbeats to populate history or adjust windowSec / minSamples.",
      vi: "Đợi relayer đẩy thêm vòng mới hoặc điều chỉnh windowSec / minSamples phù hợp.",
    },
  },
  {
    code: "ErrPriceOverflow",
    realm: "oracle_v2",
    cause: {
      en: "Scaled price in GetPriceNormalized overflows uint64 for excessive targetDecimals.",
      vi: "Giá quy đổi sang targetDecimals bị tràn giới hạn uint64.",
    },
    fix: {
      en: "Use targetDecimals appropriate for GRC20 collateral (e.g. 6 for aUSDC, 8 for USD).",
      vi: "Chọn targetDecimals phù hợp chuẩn token (ví dụ 6 cho aUSDC, 8 cho USD).",
    },
  },
  {
    code: "minimum 1-block delay / tick exceeds window",
    realm: "bolt_v2",
    cause: {
      en: "SettleOrder called in commit block N, after 180s expiry, or tick.Timestamp <= commitTime.",
      vi: "Gọi SettleOrder ngay tại block commit N, quá cửa sổ 180s, hoặc tick không mới hơn commitTime.",
    },
    fix: {
      en: "Wait >= block N+1 and query /v1/ticks/at?feed=...&after_ts=<commit_time>.",
      vi: "Chờ từ block N+1 trở đi và gọi /v1/ticks/at?feed=...&after_ts=<commit_time>.",
    },
  },
  {
    code: "LONG/SHORT fill price slippage",
    realm: "bolt_v2",
    cause: {
      en: "LONG fill > AcceptablePrice or SHORT fill < AcceptablePrice.",
      vi: "Giá khớp lệnh LONG vượt quá trần AcceptablePrice hoặc SHORT thấp hơn sàn AcceptablePrice.",
    },
    fix: {
      en: "Recompute acceptablePrice with computeAcceptablePriceBigInt(mark, side, slippageBps).",
      vi: "Tính lại acceptablePrice theo công thức có hướng bằng computeAcceptablePriceBigInt().",
    },
  },
  {
    code: "cannot cancel before settlement window expires",
    realm: "bolt_v2",
    cause: {
      en: "CancelExpiredOrder called before CommitTime + 180s (anti-free-option lock).",
      vi: "Cố hủy lệnh khi chưa hết cửa sổ khớp 180s (cơ chế chống free-option).",
    },
    fix: {
      en: "Wait until block_time > CommitTime + 180s before calling CancelExpiredOrder.",
      vi: "Chờ tới khi hết 180s mới có thể hủy lệnh và thu hồi ký quỹ.",
    },
  },
  {
    code: "Mint Blocked / Backing Below Minimum",
    realm: "por",
    cause: {
      en: "Reserve backing_ratio_bps < min_backing_bps, attestation is stale, or manual pause is active.",
      vi: "Tỷ lệ bảo chứng thấp hơn ngưỡng cho phép, chứng thực quá hạn hoặc đang bị tạm khóa.",
    },
    fix: {
      en: "Verify custodial reserve proof freshness and submit UpdateReservePacked.",
      vi: "Cập nhật chứng thực dự trữ mới từ quorum trước khi thử mint lại.",
    },
  },
];

export const SECURITY_CHECKLIST: SecurityChecklistItem[] = [
  {
    title: { en: "Never call UpdatePricePacked directly in high-concurrency DeFi", vi: "Không dùng trực tiếp UpdatePricePacked cho dApp đông người dùng" },
    detail: {
      en: "Use oracle_v2.VerifyAndUpdateIfNewer so two trades or liquidations in the same block/second succeed cleanly instead of colliding on ErrReplayTimestamp.",
      vi: "Luôn gọi oracle_v2.VerifyAndUpdateIfNewer để các lệnh trade/thanh lý trong cùng 1 block không làm panic lẫn nhau.",
    },
  },
  {
    title: { en: "Always validate client-side before prompting Adena Wallet", vi: "Kiểm tra gói chữ ký trước khi bật popup Adena" },
    detail: {
      en: "Run astro.verifyBundle() or verifyPricePackedOnChain() (0-gas vm/qeval) before asking users to sign transactions.",
      vi: "Chạy verifyBundle() hoặc verifyPricePackedOnChain() miễn phí gas trước khi yêu cầu người dùng ký giao dịch.",
    },
  },
  {
    title: { en: "Reclaim GnoVM Storage Deposits on settlement", vi: "Xóa storage map khi tất toán để hoàn GNOT Storage Deposit" },
    detail: {
      en: "Follow bolt_v2's pattern: delete() settled/cancelled records from active maps and emit history events via chain.Emit().",
      vi: "Học theo bolt_v2: delete() các lệnh/vị thế đã đóng khỏi map hoạt động và ghi lịch sử đầy đủ ra chain.Emit().",
    },
  },
  {
    title: { en: "Isolate Relayer, Signer & Admin keys", vi: "Tách biệt hoàn toàn khóa Signer, Relayer và Admin" },
    detail: {
      en: "Signers hold 0 GNOT; Relayers hold only gas GNOT with 0 Admin rights; rotate Admin to a multisig/DAO via ProposeAdmin -> AcceptAdmin before mainnet.",
      vi: "Signer không giữ GNOT; Relayer chỉ giữ GNOT trả gas và không có quyền Admin; bàn giao Admin sang multisig/DAO qua quy trình 2 bước trước mainnet.",
    },
  },
  {
    title: { en: "Pair liquidations with GetTWAPStrict & directional limits", vi: "Kết hợp GetTWAPStrict & giới hạn trượt giá có hướng" },
    detail: {
      en: "Cross-check spot marks against on-chain TWAP windows and enforce directional acceptablePrice on every leverage order.",
      vi: "Đối chiếu giá spot với GetTWAPStrict và luôn đặt AcceptablePrice có hướng cho lệnh đòn bẩy.",
    },
  },
  {
    title: { en: "Respect API cache & rate limits in Keeper bots", vi: "Tuân thủ giới hạn tần suất & cache của API khi viết Bot" },
    detail: {
      en: "Pull ?fresh=1 enforces a 3000ms per-IP cooldown (X-Astro-Fresh: throttled). Persistent bots should subscribe to wss://bolt.astroteam.site/v1/bolt/ws instead of polling ?fresh=1.",
      vi: "?fresh=1 giới hạn 3000ms mỗi IP; bot tốc độ cao nên kết nối WebSocket wss://bolt.astroteam.site/v1/bolt/ws thay vì poll liên tục.",
    },
  },
];

export const DOCS_COPY: Record<
  Locale,
  {
    quickNavTitle: string;
    specsTitle: string;
    githubRefs: string;
    quickstartTitle: string;
    quickstartSub: string;
    comparisonTitle: string;
    contractsTitle: string;
    contractsSub: string;
    abiTitle: string;
    abiSearchPlaceholder: string;
    guidesTitle: string;
    guidesSub: string;
    apiTitle: string;
    apiSub: string;
    cryptoTitle: string;
    cryptoSub: string;
    signersTitle: string;
    feedsTitle: string;
    migrationTitle: string;
    migrationSub: string;
    migrationChecklistTitle: string;
    errorsTitle: string;
    errorsSub: string;
    errorSearchPlaceholder: string;
    securityTitle: string;
    inspectorTitle: string;
    inspectorSub: string;
  }
> = {
  en: {
    quickNavTitle: "Documentation Sections",
    specsTitle: "Network Snapshot",
    githubRefs: "Full Markdown Specs on GitHub",
    quickstartTitle: "Quickstart — Integrate in Under 10 Minutes",
    quickstartSub: "Follow this 4-step workflow to consume live M-of-N verified prices inside any Gno.land protocol.",
    comparisonTitle: "Delivery Model Comparison",
    contractsTitle: "Verified Gno.land Mainnet (gnoland-1) & Onyx Deployments",
    contractsSub: "All 16 Mainnet packages (nym-astro000) and Onyx staging realms are live and verifiable via GnoWeb.",
    abiTitle: "Contract Entrypoint & ABI Reference",
    abiSearchPlaceholder: "Filter methods by name or description...",
    guidesTitle: "Integration Cookbook (Copy-Ready Examples)",
    guidesSub: "Switch tabs for Gnolang realms, Perps v2 commit-reveal, TypeScript SDK v0.2, Go Keepers, PoR, and Validator setup.",
    apiTitle: "REST, SSE & WebSocket API Reference",
    apiSub: "All public endpoints return CORS headers. Click Test on supported GET/POST endpoints to inspect live latency and JSON output.",
    cryptoTitle: "Cryptographic Payload & Time-Scaled Circuit Breaker",
    cryptoSub: "Every signature commits to (chainID, realmPath, feedID) using ASTRO_ORACLE_V1 domain separation.",
    signersTitle: "Active Committee Quorum (4 Signers / Threshold 3)",
    feedsTitle: "Registered USD Feeds & Time-Scaled Deviation Bounds",
    migrationTitle: "Breaking Changes & v1 -> v2 Migration",
    migrationSub: "Upgrading existing Gno realms, off-chain keepers, and @astrooracle/sdk consumers from v1 to v2.",
    migrationChecklistTitle: "Atomic Cutover Checklist",
    errorsTitle: "On-Chain Error & Panic Reference",
    errorsSub: "Common oracle_v2 errors, bolt_v2 assertions, and PoR mint-guard rejections with exact fixes.",
    errorSearchPlaceholder: "Search error code or realm...",
    securityTitle: "Production Security Checklist",
    inspectorTitle: "Live vm/qrender Explorer",
    inspectorSub: "Query live Markdown rendered directly by GnoVM state across any AstroOracle realm.",
  },
  vi: {
    quickNavTitle: "Mục lục Tài liệu",
    specsTitle: "Thông số Mạng Live",
    githubRefs: "Tài liệu Markdown Chi tiết trên GitHub",
    quickstartTitle: "Bắt đầu nhanh — Tích hợp trong dưới 10 phút",
    quickstartSub: "Quy trình 4 bước để đọc giá đã xác thực M-of-N Ed25519 trong bất kỳ giao thức Gno.land nào.",
    comparisonTitle: "So sánh các Mô hình Truyền dữ liệu",
    contractsTitle: "Hợp đồng đã Xác minh trên Gno.land Mainnet (gnoland-1) & Onyx",
    contractsSub: "Toàn bộ 16 gói Mainnet (nym-astro000) và các realm thử nghiệm Onyx đã kích hoạt và kiểm chứng trực tiếp trên chuỗi.",
    abiTitle: "Tra cứu Hàm & Giao diện Hợp đồng (ABI)",
    abiSearchPlaceholder: "Tìm tên hàm hoặc mô tả...",
    guidesTitle: "Mã mẫu Tích hợp Chi tiết (Sẵn sàng sao chép)",
    guidesSub: "Chọn tab cho Gnolang consumer, Perps v2, TypeScript SDK v0.2, Go Keeper, Proof of Reserve, Deploy hoặc chạy Validator.",
    apiTitle: "Tài liệu HTTP REST, SSE & WebSocket API",
    apiSub: "Mọi endpoint công khai đều mở CORS. Bấm Test ở các dòng hỗ trợ để kiểm tra độ trễ và JSON phản hồi thực tế.",
    cryptoTitle: "Đặc tả Chữ ký Mật mã & Circuit Breaker theo Thời gian",
    cryptoSub: "Mỗi chữ ký ràng buộc chặt với (chainID, realmPath, feedID) theo chuẩn domain separation ASTRO_ORACLE_V1.",
    signersTitle: "Hội đồng Ký Ngưỡng Đang hoạt động (4 Signer / Ngưỡng 3)",
    feedsTitle: "5 Cặp giá USD Đã đăng ký & Ngưỡng Biến động v2",
    migrationTitle: "Thay đổi Đột phá & Hướng dẫn Nâng cấp v1 -> v2",
    migrationSub: "Những điểm khác biệt bắt buộc nắm rõ khi nâng cấp từ oracle/bolt v1 lên hệ sinh thái v2.",
    migrationChecklistTitle: "Checklist Chuyển đổi An toàn (Atomic Cutover)",
    errorsTitle: "Bảng Tra cứu Mã lỗi & Panic On-Chain",
    errorsSub: "Tổng hợp đầy đủ các lỗi từ oracle_v2, bolt_v2, por và cách xử lý tương ứng.",
    errorSearchPlaceholder: "Tìm theo mã lỗi hoặc tên realm...",
    securityTitle: "Checklist Bảo mật cho Production",
    inspectorTitle: "Trình tra cứu Render() Trực tiếp",
    inspectorSub: "Truy vấn trực tiếp Markdown do GnoVM sinh ra từ trạng thái on-chain của từng realm.",
  },
};
