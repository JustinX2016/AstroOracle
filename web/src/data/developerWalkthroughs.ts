import type { LocalizedText } from "./developerDocs";
import type { ActiveTab } from "../types/oracle";

export type WalkthroughAudience = "user" | "developer";

export interface WalkthroughStep {
  stepNumber: number;
  title: LocalizedText;
  summary: LocalizedText;
  bullets: { en: string[]; vi: string[] };
  expectedOutcome: LocalizedText;
  code?: string;
  codeLanguage?: string;
  codeLabel?: LocalizedText;
  ctaTab?: ActiveTab;
  ctaLabel?: LocalizedText;
  tip?: LocalizedText;
}

export interface WalkthroughTrack {
  id: string;
  audience: WalkthroughAudience;
  badge: LocalizedText;
  title: LocalizedText;
  subtitle: LocalizedText;
  duration: LocalizedText;
  prerequisites: LocalizedText;
  targetTab: ActiveTab;
  targetTabLabel: LocalizedText;
  steps: WalkthroughStep[];
}

export interface GlossaryItem {
  term: string;
  plainLabel: LocalizedText;
  explanation: LocalizedText;
}

export interface FaqItem {
  question: LocalizedText;
  answer: LocalizedText;
}

export const WALKTHROUGH_UI_COPY = {
  sectionEyebrow: {
    en: "STEP-BY-STEP WALKTHROUGHS",
    vi: "HƯỚNG DẪN TỪNG BƯỚC DỄ HIỂU",
  },
  sectionTitle: {
    en: "Practical Guides for Traders & Developers",
    vi: "Hướng dẫn thực hành cho Người dùng & Nhà phát triển",
  },
  sectionLead: {
    en: "Pick your role below and follow each numbered step. Check off steps as you go, copy commands directly, or jump straight to the live tool on AstroTeam.",
    vi: "Chọn vai trò của bạn bên dưới và làm theo từng bước được đánh số. Bạn có thể đánh dấu hoàn thành từng bước, sao chép nhanh câu lệnh hoặc mở thẳng trang tính năng tương ứng.",
  },
  audienceUserLabel: {
    en: "I am an End User / Trader",
    vi: "Tôi là Người dùng / Trader",
  },
  audienceUserHint: {
    en: "Wallet setup, zero-gas price verification, Bolt v2 execution, Pull Vault & Proof of Reserve",
    vi: "Cài ví Adena, kiểm tra giá 0 gas, khớp lệnh Bolt v2, nạp/rút Vault & kiểm tra PoR",
  },
  audienceDevLabel: {
    en: "I am a Developer / Validator",
    vi: "Tôi là Lập trình viên / Validator",
  },
  audienceDevHint: {
    en: "Gnolang Pull contracts, TypeScript SDK, Keeper bots & 24/7 Validator setup",
    vi: "Hợp đồng Gnolang Pull, TypeScript SDK, bot Keeper & chạy node Validator 24/7",
  },
  progressLabel: {
    en: "Progress",
    vi: "Tiến độ",
  },
  resetProgress: {
    en: "Reset steps",
    vi: "Làm mới dấu tick",
  },
  markDone: {
    en: "Mark step done",
    vi: "Đánh dấu đã xong",
  },
  completedBadge: {
    en: "Done",
    vi: "Đã xong",
  },
  expectedLabel: {
    en: "What you should see:",
    vi: "Kết quả bạn sẽ thấy:",
  },
  tipLabel: {
    en: "Helpful tip:",
    vi: "Mẹo nhỏ:",
  },
  openProductBtn: {
    en: "Open in App",
    vi: "Mở trang tính năng",
  },
  prevTrack: {
    en: "Previous track",
    vi: "Bài trước",
  },
  nextTrack: {
    en: "Next track",
    vi: "Bài tiếp theo",
  },
  prerequisitesLabel: {
    en: "Before you start:",
    vi: "Chuẩn bị:",
  },
  durationLabel: {
    en: "Estimated time:",
    vi: "Thời gian:",
  },
  glossaryEyebrow: {
    en: "PLAIN-LANGUAGE GLOSSARY & FAQ",
    vi: "GIẢI THÍCH THUẬT NGỮ & HỎI ĐÁP NHANH",
  },
  glossaryTitle: {
    en: "Understand Every Term in Plain Words",
    vi: "Hiểu đúng mọi thuật ngữ bằng ngôn ngữ đời thường",
  },
  glossaryLead: {
    en: "New to Pull Oracles, M-of-N signatures, or Gno.land? Here are the key ideas explained simply alongside common troubleshooting answers.",
    vi: "Nếu bạn mới làm quen với Pull Oracle, chữ ký M-of-N hay Gno.land, phần này tóm tắt ngắn gọn ý nghĩa thực tế và cách xử lý nhanh các thắc mắc thường gặp.",
  },
  faqHeading: {
    en: "Frequently Asked Questions",
    vi: "Câu hỏi thường gặp (FAQ)",
  },
} as const;

export const USER_TRACKS: WalkthroughTrack[] = [
  {
    id: "user-wallet",
    audience: "user",
    badge: { en: "Track 1", vi: "Bài 1" },
    title: {
      en: "Connect Adena Wallet & Claim Onyx Testnet GNOT",
      vi: "Cài đặt ví Adena & nhận GNOT Testnet miễn phí",
    },
    subtitle: {
      en: "Get your Gno.land wallet ready on the onyx-1 network in under 3 minutes so you can sign transactions.",
      vi: "Chuẩn bị ví trên mạng thử nghiệm onyx-1 trong chưa đầy 3 phút để thực hiện các giao dịch on-chain.",
    },
    duration: { en: "~3 min", vi: "~3 phút" },
    prerequisites: {
      en: "Chrome, Brave, or Edge desktop browser",
      vi: "Trình duyệt Chrome, Brave hoặc Edge trên máy tính",
    },
    targetTab: "feeds",
    targetTabLabel: { en: "Go to Live Feeds", vi: "Mở Live Feeds" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Install the Adena Wallet Extension",
          vi: "Cài tiện ích ví Adena trên trình duyệt",
        },
        summary: {
          en: "Adena is the official browser wallet for Gno.land, similar to MetaMask on Ethereum.",
          vi: "Adena là ví chính thức của hệ sinh thái Gno.land (tương tự MetaMask bên EVM).",
        },
        bullets: {
          en: [
            "Open the Chrome Web Store and install Adena Wallet (by Onbloc).",
            "Create a new wallet and back up your 12 or 24 recovery words offline — never share them.",
            "Pin the Adena icon to your browser toolbar for one-click signing.",
          ],
          vi: [
            "Mở Chrome Web Store và cài đặt Adena Wallet (phát hành bởi Onbloc).",
            "Tạo ví mới và ghi lại 12 hoặc 24 từ khôi phục ra giấy — tuyệt đối không gửi cho người khác.",
            "Ghim biểu tượng Adena lên thanh công cụ trình duyệt để tiện ký giao dịch.",
          ],
        },
        expectedOutcome: {
          en: "Adena shows a fresh address starting with 'g1' when you unlock it.",
          vi: "Ví Adena hiển thị địa chỉ ví mới bắt đầu bằng 'g1...'.",
        },
      },
      {
        stepNumber: 2,
        title: {
          en: "Connect Adena to AstroTeam",
          vi: "Kết nối ví Adena với AstroTeam",
        },
        summary: {
          en: "Linking your wallet lets the app automatically detect and switch to the Onyx Testnet (chain ID: onyx-1).",
          vi: "Khi kết nối ví, website sẽ tự động đề nghị thêm hoặc chuyển sang mạng Onyx Testnet (onyx-1).",
        },
        bullets: {
          en: [
            "Click 'Connect Adena' in the top-right navigation bar of astroteam.site.",
            "Approve the connection popup inside Adena.",
            "If prompted to add or switch network, approve onyx-1 (RPC: https://rpc.onyx.testnets.gno.land:443).",
          ],
          vi: [
            "Nhấn nút 'Connect Adena' ở góc trên bên phải thanh điều hướng của astroteam.site.",
            "Chấp nhận cửa sổ xác nhận kết nối trên ví Adena.",
            "Nếu ví hỏi thêm/chuyển mạng sang onyx-1 (RPC: https://rpc.onyx.testnets.gno.land:443), hãy bấm Approve.",
          ],
        },
        expectedOutcome: {
          en: "The top bar displays your shortened g1... address and onyx-1 network badge.",
          vi: "Góc trên bên phải hiển thị địa chỉ g1... rút gọn cùng nhãn mạng onyx-1.",
        },
        ctaTab: "feeds",
        ctaLabel: { en: "Open Live Feeds", vi: "Xem Live Feeds" },
      },
      {
        stepNumber: 3,
        title: {
          en: "Claim Free Testnet GNOT from Faucet",
          vi: "Nhận GNOT Testnet miễn phí để trả phí gas",
        },
        summary: {
          en: "You only need a tiny amount of testnet GNOT (less than 0.05 GNOT per transaction) to cover gas fees.",
          vi: "Mỗi giao dịch thử nghiệm chỉ tốn dưới 0.05 GNOT phí gas (tiền thử nghiệm miễn phí).",
        },
        bullets: {
          en: [
            "Copy your g1... address from the header or inside Adena.",
            "Click the Onyx Faucet button in the top-right of this Docs page, paste your address, and request testnet GNOT.",
            "Wait 3–5 seconds and check your balance in Adena or inside the Pull-Based Feed / Bolt view.",
          ],
          vi: [
            "Sao chép địa chỉ ví g1... của bạn từ thanh tiêu đề hoặc trong ví Adena.",
            "Nhấn nút Onyx Faucet ở góc trên trang Tài liệu này, dán địa chỉ ví và yêu cầu nhận GNOT thử nghiệm.",
            "Chờ 3–5 giây rồi kiểm tra lại số dư GNOT trong Adena hoặc trong trang Pull Feed.",
          ],
        },
        expectedOutcome: {
          en: "Your Adena balance shows positive GNOT on onyx-1.",
          vi: "Số dư trong ví Adena trên mạng onyx-1 tăng lên và sẵn sàng trả gas.",
        },
        tip: {
          en: "Viewing prices, streaming feeds, and verifying Ed25519 signatures require zero GNOT and zero gas.",
          vi: "Xem giá, stream dữ liệu realtime và xác thực chữ ký Ed25519 hoàn toàn miễn phí và không cần GNOT.",
        },
      },
    ],
  },
  {
    id: "user-markets",
    audience: "user",
    badge: { en: "Track 2", vi: "Bài 2" },
    title: {
      en: "Inspect Live Prices & Verify Cryptographic Proofs (0 Gas)",
      vi: "Xem giá thị trường & tự xác minh chữ ký Oracle (0 phí gas)",
    },
    subtitle: {
      en: "Learn how to inspect live market prices and double-check that every quote genuinely comes from authorized validators.",
      vi: "Hướng dẫn đọc bảng giá realtime và kiểm tra bằng chứng mật mã để chắc chắn giá không bị làm giả.",
    },
    duration: { en: "~2 min", vi: "~2 phút" },
    prerequisites: {
      en: "No wallet or GNOT required — works right in your browser",
      vi: "Không cần cài ví hay GNOT — thao tác trực tiếp trên trình duyệt",
    },
    targetTab: "feeds",
    targetTabLabel: { en: "Open Live Markets", vi: "Mở Live Markets" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Browse Active Price Feeds",
          vi: "Chọn cặp tài sản trong bảng Live Markets",
        },
        summary: {
          en: "AstroOracle aggregates BTC/USD, ETH/USD, GNOT/USD, ATOM/USD, and USDC/USD from multiple independent sources.",
          vi: "AstroOracle tổng hợp giá BTC/USD, ETH/USD, GNOT/USD, ATOM/USD và USDC/USD từ nhiều nguồn độc lập.",
        },
        bullets: {
          en: [
            "Open the 'Markets' (or 'Feeds') tab from the top navigation menu.",
            "Select any asset row such as BTC/USD or ETH/USD to view its live median price, publish timestamp, and active round.",
            "Notice both the off-chain fresh price and the latest confirmed on-chain round stored on oracle_v2.",
          ],
          vi: [
            "Mở mục 'Markets' (hoặc 'Feeds') trên thanh menu chính.",
            "Bấm vào một cặp bất kỳ như BTC/USD hoặc ETH/USD để xem giá trung vị, thời điểm cập nhật và số round.",
            "Quan sát đồng thời giá tươi từ mạng validator và round gần nhất đã được ghi lên hợp đồng oracle_v2.",
          ],
        },
        expectedOutcome: {
          en: "You see live updating USD prices with green freshness status and recent price history.",
          vi: "Bảng hiển thị giá USD cập nhật liên tục kèm trạng thái 'Fresh' màu xanh.",
        },
        ctaTab: "feeds",
        ctaLabel: { en: "Inspect Markets", vi: "Xem Markets" },
      },
      {
        stepNumber: 2,
        title: {
          en: "Inspect Multi-Signer Proof Bundle",
          vi: "Kiểm tra gói chữ ký M-of-N Ed25519",
        },
        summary: {
          en: "Every price packet is signed by a quorum of independent Ed25519 validators before it can ever touch a smart contract.",
          vi: "Mỗi gói giá đều mang đủ số chữ ký Ed25519 hợp lệ từ nhóm validator độc lập mới được chấp nhận.",
        },
        bullets: {
          en: [
            "Inspect the signed bundle payload via /api/pull/v1/prices or inside the Pull-Based view.",
            "Check that at least M distinct validator signatures accompany the bundle.",
            "Verify the public keys against the active validator list inside the 'Signers' tab.",
          ],
          vi: [
            "Kiểm tra gói dữ liệu có chữ ký qua /api/pull/v1/prices hoặc ngay trong trang Pull-Based.",
            "Đảm bảo số lượng chữ ký đính kèm đạt tối thiểu ngưỡng M validator quy định.",
            "Đối chiếu public key của các signer với danh sách công khai tại mục 'Signers'.",
          ],
        },
        expectedOutcome: {
          en: "Signature verification returns Valid with matching validator addresses and fresh timestamp.",
          vi: "Kết quả xác thực báo Hợp lệ (Valid) với đúng các địa chỉ validator đang hoạt động.",
        },
        ctaTab: "signers",
        ctaLabel: { en: "View Signers", vi: "Xem Signers" },
      },
    ],
  },
  {
    id: "user-bolt",
    audience: "user",
    badge: { en: "Track 3", vi: "Bài 3" },
    title: {
      en: "Execute Sub-Second Trades with Astro Bolt v2 (Commit -> Settle)",
      vi: "Giao dịch tốc độ cao với Astro Bolt v2 (Commit -> Settle)",
    },
    subtitle: {
      en: "Understand the 2-step Commit-Reveal flow that protects traders against front-running and stale price manipulation.",
      vi: "Làm quen quy trình 2 bước Commit-Reveal chống front-running và bảo vệ người dùng trước biến động giá bất lợi.",
    },
    duration: { en: "~4 min", vi: "~4 phút" },
    prerequisites: {
      en: "Adena wallet connected on onyx-1 with at least 0.2 testnet GNOT",
      vi: "Đã kết nối ví Adena trên onyx-1 và có tối thiểu 0.2 GNOT testnet",
    },
    targetTab: "bolt",
    targetTabLabel: { en: "Open Bolt Streams", vi: "Mở Bolt Streams" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Connect to the Bolt WebSocket Stream",
          vi: "Kết nối luồng giá thời gian thực Bolt WebSocket",
        },
        summary: {
          en: "Astro Bolt pushes low-latency signed price ticks directly over WSS so your UI never waits for a slow block poll.",
          vi: "Astro Bolt đẩy từng tick giá có chữ ký qua WebSocket độ trễ thấp (wss://bolt.astroteam.site/v1/bolt/ws) thay vì phải chờ từng block.",
        },
        bullets: {
          en: [
            "Open the 'Bolt Streams' tab in the navigation bar.",
            "Confirm the stream indicator shows Connected to wss://bolt.astroteam.site/v1/bolt/ws.",
            "Choose a trading pair (for example BTC/USD) and review the current acceptable price boundary.",
          ],
          vi: [
            "Mở mục 'Bolt Streams' trên thanh menu.",
            "Kiểm tra đèn trạng thái hiển thị Connected (kết nối wss://bolt.astroteam.site/v1/bolt/ws).",
            "Chọn cặp tài sản (ví dụ BTC/USD) và xem trước mức giá chấp nhận tối đa/tối thiểu.",
          ],
        },
        expectedOutcome: {
          en: "Live ticks stream in every 250ms–2s with signed sequence IDs and fresh timestamps.",
          vi: "Dữ liệu tick cập nhật liên tục kèm sequence ID và chữ ký đính kèm.",
        },
        ctaTab: "bolt",
        ctaLabel: { en: "Open Bolt v2", vi: "Mở Bolt v2" },
      },
      {
        stepNumber: 2,
        title: {
          en: "Step A — Submit CommitOrder",
          vi: "Bước A — Gửi lệnh khóa giá (CommitOrder)",
        },
        summary: {
          en: "Committing records your directional intent (LONG or SHORT) and locks your acceptable price bound on bolt_v2 first.",
          vi: "Bước Commit ghi nhận hướng lệnh và ngưỡng giá bạn chấp nhận lên hợp đồng bolt_v2 trước khi đọc tick khớp lệnh.",
        },
        bullets: {
          en: [
            "Choose side (LONG or SHORT), enter size/leverage, and keep directional slippage protection enabled (e.g. 50 bps = 0.5%).",
            "Click 'Commit Order' and confirm the transaction in Adena.",
            "Wait one block for onyx-1 confirmation and note your assigned Order ID.",
          ],
          vi: [
            "Chọn chiều giao dịch (LONG hoặc SHORT), nhập khối lượng/đòn bẩy và giữ mức bảo vệ trượt giá (ví dụ 50 bps = 0.5%).",
            "Nhấn 'Commit Order' và ký xác nhận trên ví Adena.",
            "Chờ 1 block xác nhận trên onyx-1 để nhận mã Order ID vừa tạo.",
          ],
        },
        expectedOutcome: {
          en: "Your order enters Pending state with a valid settle deadline and Order ID.",
          vi: "Lệnh chuyển sang trạng thái chờ khớp (Pending) kèm Order ID và mốc thời gian hợp lệ.",
        },
      },
      {
        stepNumber: 3,
        title: {
          en: "Step B — SettleOrder with Causal Signed Tick (or Cancel if Expired)",
          vi: "Bước B — Khớp lệnh với tick giá sau Commit (SettleOrder)",
        },
        summary: {
          en: "Bolt v2 attaches the earliest signed tick strictly after your commit time and settles atomically on-chain if price stays favorable.",
          vi: "Bolt v2 đính kèm gói giá được ký ngay sau thời điểm Commit để khớp lệnh minh bạch; nếu quá cửa sổ cho phép mà chưa khớp bạn có thể hủy lệnh.",
        },
        bullets: {
          en: [
            "Click 'Settle Order' next to your pending Order ID — AstroTeam fetches the causal tick from /v1/ticks/at.",
            "Sign the SettleOrder popup in Adena (bolt_v2 checks timestamp > CommitTime and directional price limit).",
            "If an order misses its settle window without settling, use 'CancelExpiredOrder' after the market lock window expires to unlock funds.",
          ],
          vi: [
            "Nhấn 'Settle Order' ngay cạnh Order ID đang chờ — hệ thống tự động lấy tick nhân quả từ /v1/ticks/at.",
            "Ký xác nhận SettleOrder trên Adena (bolt_v2 kiểm tra timestamp > CommitTime và đúng chiều giá bảo vệ).",
            "Nếu lệnh hết hạn chưa khớp, dùng 'CancelExpiredOrder' sau khi hết thời gian khóa để thu hồi tài sản.",
          ],
        },
        expectedOutcome: {
          en: "Order transitions to Settled with exact execution price, signed round proof, and tx hash.",
          vi: "Lệnh chuyển sang trạng thái Đã khớp (Settled) kèm giá khớp thực tế và mã giao dịch on-chain.",
        },
        tip: {
          en: "Bolt v2 improves on v1 by honoring directional price bounds: better-than-limit fills are accepted instead of rejected.",
          vi: "Bolt v2 chấp nhận cả các mức giá khớp có lợi hơn cho người dùng thay vì từ chối máy móc như v1.",
        },
      },
    ],
  },
  {
    id: "user-vault",
    audience: "user",
    badge: { en: "Track 4", vi: "Bài 4" },
    title: {
      en: "Try Pull-Based DeFi with Demo Vault v2 (demo_vault_v2)",
      vi: "Trải nghiệm DeFi Pull Oracle qua Demo Vault v2",
    },
    subtitle: {
      en: "See how a real lending/vault contract pulls a fresh signed price inside your single user transaction without relying on slow push updates.",
      vi: "Trực tiếp thử cách một hợp đồng Vault kéo giá mới nhất ngay trong chính giao dịch của bạn chỉ với 1 lần ký.",
    },
    duration: { en: "~3 min", vi: "~3 phút" },
    prerequisites: {
      en: "Adena wallet connected on onyx-1 with testnet GNOT",
      vi: "Đã kết nối ví Adena trên onyx-1 và có GNOT testnet",
    },
    targetTab: "pull",
    targetTabLabel: { en: "Open Pull-Based Demo", vi: "Mở Pull Vault v2" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Open the Pull-Based Vault Interface",
          vi: "Truy cập trang Pull-Based Vault",
        },
        summary: {
          en: "The Pull-Based page talks directly to gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2 deployed on onyx-1.",
          vi: "Trang Pull-Based kết nối trực tiếp tới hợp đồng mẫu demo_vault_v2 trên onyx-1.",
        },
        bullets: {
          en: [
            "Open the 'Pull-Based' tab in the navigation bar.",
            "Inspect the vault state, simulated collateral ratio, and current on-chain price age.",
            "Notice that even if on-chain stored prices are hours old, a Pull transaction updates and evaluates price atomically in one step.",
          ],
          vi: [
            "Mở mục 'Pull-Based' trên thanh điều hướng.",
            "Quan sát số dư tài sản thế chấp trong Vault và độ tuổi của giá hiện có trên chain.",
            "Chú ý rằng dù giá lưu trên chain đã cũ, giao dịch Pull vẫn nạp giá mới và xử lý nghiệp vụ trong cùng 1 transaction.",
          ],
        },
        expectedOutcome: {
          en: "Vault status cards load cleanly from onyx-1 alongside fresh signed pull prices.",
          vi: "Các thẻ thông số của Vault hiển thị đầy đủ trạng thái hiện tại từ onyx-1.",
        },
        ctaTab: "pull",
        ctaLabel: { en: "Open Pull Vault", vi: "Mở Pull Vault" },
      },
      {
        stepNumber: 2,
        title: {
          en: "Fetch Fresh Bundle & Execute Atomic Vault Update",
          vi: "Nạp tài sản / Thử hành động kèm gói giá Pull mới nhất",
        },
        summary: {
          en: "Your browser packs the signed validator bundle right into the demo_vault_v2 call so the contract verifies fresh USD valuation on the spot.",
          vi: "Trình duyệt tự động đính kèm gói chữ ký validator mới nhất vào lệnh gọi demo_vault_v2 để định giá chính xác tức thời.",
        },
        bullets: {
          en: [
            "Select a feed (for example BTC/USD) and trigger an atomic Pull action inside the Pull-Based view.",
            "Approve the single Adena signature prompt carrying both the signed bundle and your vault call.",
            "Once confirmed, observe the updated USD collateral valuation and refreshed oracle timestamp.",
          ],
          vi: [
            "Chọn cặp tài sản (ví dụ BTC/USD) và bấm thực hiện giao dịch kèm Pull Update.",
            "Xác nhận 1 lần ký duy nhất trên Adena (giao dịch vừa mang gói giá mới vừa cập nhật Vault).",
            "Sau vài giây xác nhận block, xem lại định giá USD mới và thời điểm giá đã được làm mới.",
          ],
        },
        expectedOutcome: {
          en: "Transaction succeeds cleanly on onyx-1 and demo_vault_v2 shows your updated valuation.",
          vi: "Giao dịch thành công trên onyx-1 và demo_vault_v2 hiển thị giá trị tài sản vừa cập nhật.",
        },
      },
    ],
  },
  {
    id: "user-por",
    audience: "user",
    badge: { en: "Track 5", vi: "Bài 5" },
    title: {
      en: "Verify Collateral Backing with Astro Proof of Reserve (PoR)",
      vi: "Kiểm chứng tài sản bảo chứng với Proof of Reserve (PoR)",
    },
    subtitle: {
      en: "Check whether wrapped assets or stablecoins actually hold 100%+ backing reserves before trusting them.",
      vi: "Tự kiểm tra tỷ lệ bảo chứng thực tế của tài sản thế chấp on-chain trước khi giao dịch hoặc nạp tiền.",
    },
    duration: { en: "~2 min", vi: "~2 phút" },
    prerequisites: {
      en: "No wallet required — public reserve telemetry",
      vi: "Không cần ví — dữ liệu kiểm toán công khai",
    },
    targetTab: "por",
    targetTabLabel: { en: "Open Proof of Reserve", vi: "Mở Proof of Reserve" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Review Reserve Feeds & Backing Ratios",
          vi: "Xem tỷ lệ bảo chứng (Reserve Ratio) của từng quỹ",
        },
        summary: {
          en: "Astro PoR compares attested custody reserves against total circulating liabilities on-chain.",
          vi: "Astro PoR đối chiếu tổng tài sản lưu ký đã được xác nhận với tổng nghĩa vụ phát hành trên blockchain.",
        },
        bullets: {
          en: [
            "Navigate to 'Proof of Reserve' in the header (or under Products).",
            "Check each monitored asset vault: Total Reserves vs Liabilities and Reserve Ratio (%).",
            "Confirm Mint Guard allows issuance only when backing ratio meets requirements (>= 100%).",
          ],
          vi: [
            "Mở mục 'Proof of Reserve' trên thanh menu hoặc trong danh mục Sản phẩm.",
            "Kiểm tra từng quỹ tài sản: Tổng dự trữ (Reserves) so với Nghĩa vụ phát hành và Tỷ lệ bảo chứng (%).",
            "Đảm bảo trạng thái Mint Guard báo Hợp lệ / Đủ bảo chứng (>= 100%).",
          ],
        },
        expectedOutcome: {
          en: "You see clear reserve numbers, attestation timestamps, and Mint Guard checks in one place.",
          vi: "Hiển thị rõ số liệu dự trữ, thời điểm cập nhật và trạng thái bảo vệ Mint Guard minh bạch.",
        },
        ctaTab: "por",
        ctaLabel: { en: "Inspect PoR", vi: "Xem PoR" },
      },
    ],
  },
];

export const DEVELOPER_TRACKS: WalkthroughTrack[] = [
  {
    id: "dev-gnolang",
    audience: "developer",
    badge: { en: "Dev Guide 1", vi: "Hướng dẫn 1" },
    title: {
      en: "Integrate AstroOracle v2 into a Gnolang Smart Contract",
      vi: "Tích hợp AstroOracle v2 vào hợp đồng thông minh Gnolang",
    },
    subtitle: {
      en: "Verify packed M-of-N Ed25519 price bundles safely inside your realm using VerifyAndUpdateIfNewer — zero replay-block panics.",
      vi: "Xác thực gói giá M-of-N Ed25519 ngay trong realm Gnolang của bạn thông qua VerifyAndUpdateIfNewer, an toàn trước xung đột block.",
    },
    duration: { en: "~10 min", vi: "~10 phút" },
    prerequisites: {
      en: "Gno toolchain (gno test / gnokey) and basic Gnolang realm experience",
      vi: "Đã cài bộ công cụ Gno (gno test / gnokey) và nắm cơ bản về realm Gnolang",
    },
    targetTab: "developers",
    targetTabLabel: { en: "Jump to ABI Reference", vi: "Xem bảng ABI v2" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Call VerifyAndUpdateIfNewer Safely from Your Realm",
          vi: "Gọi VerifyAndUpdateIfNewer để tránh lỗi panic trùng timestamp",
        },
        summary: {
          en: "Unlike UpdatePricePacked, VerifyAndUpdateIfNewer updates oracle_v2 only if the bundle is newer and transparently falls back to existing fresh on-chain state if another tx in the same block already updated it.",
          vi: "Khác với UpdatePricePacked, VerifyAndUpdateIfNewer tự bỏ qua xung đột nếu một giao dịch khác trong cùng block vừa cập nhật giá rồi, giúp dApp không bao giờ bị lỗi ErrReplayTimestamp.",
        },
        bullets: {
          en: [
            "Import oracle_v2 from gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2.",
            "Call oracle_v2.VerifyAndUpdateIfNewer(cross, feedID, packedObs, minTs, maxAgeSec).",
            "For normalized fixed-point valuation (e.g. 6-decimal aUSDC), follow up with oracle_v2.GetPriceNormalized(feedID, maxAgeSec, 6).",
          ],
          vi: [
            "Import package gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2 vào realm của bạn.",
            "Gọi oracle_v2.VerifyAndUpdateIfNewer(cross, feedID, packedObs, minTs, maxAgeSec).",
            "Khi cần chuẩn hóa số thập phân (ví dụ sang 6 số lẻ như aUSDC), dùng oracle_v2.GetPriceNormalized(feedID, maxAgeSec, 6).",
          ],
        },
        codeLanguage: "go",
        codeLabel: { en: "gnolang/your_protocol.gno", vi: "gnolang/your_protocol.gno" },
        code: `import (
    oracle_v2 "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"
)

func ExecuteWithPullPrice(cur realm, feedID string, packedObs string) (int64, error) {
    // 1. Atomic pull-update (same-block replay safe when minTs = 0, maxAgeSec = 60)
    pd, err := oracle_v2.VerifyAndUpdateIfNewer(cross, feedID, packedObs, 0, 60)
    if err != nil {
        return 0, err
    }
    return int64(pd.Price), nil
}`,
        expectedOutcome: {
          en: "Multiple traders in the same block never fail with ErrReplayTimestamp panics.",
          vi: "Nhiều người dùng giao dịch cùng một block không còn bị lỗi xung đột timestamp.",
        },
      },
      {
        stepNumber: 2,
        title: {
          en: "Use Deterministic 128-bit Integer Math & Run gno test",
          vi: "Dùng thư viện số học chính xác U128/I128 & chạy gno test",
        },
        summary: {
          en: "Avoid non-deterministic float64 math in GnoVM by reusing AstroOracle's pure math/bits U128 and I128 helpers before deploying with gnokey.",
          vi: "Tránh dùng float64 trong GnoVM bằng cách dùng số nguyên 128-bit (U128/I128) khi tính định giá tài sản hoặc PnL.",
        },
        bullets: {
          en: [
            "Oracle prices default to 8 decimals (1 USD = 100,000,000 raw units).",
            "Scale collateral * rawPrice using U128 / I128 helpers before dividing by 1e8.",
            "Verify locally with gno test -v ./... before broadcasting with maketx addpkg.",
          ],
          vi: [
            "Giá mặc định của Oracle dùng 8 chữ số thập phân (1 USD = 100,000,000 đơn vị raw).",
            "Nhân khối lượng với giá bằng U128 / I128 trước rồi mới chia 1e8.",
            "Chạy gno test -v ./... để kiểm thử đầy đủ trước khi deploy bằng gnokey maketx addpkg.",
          ],
        },
        codeLanguage: "bash",
        codeLabel: { en: "Terminal", vi: "Terminal" },
        code: `cd gno && gno test -v ./...
gnokey maketx addpkg -pkgpath gno.land/r/your/protocol -pkgdir ./r/your_protocol -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 yourkey`,
        expectedOutcome: {
          en: "Your realm compiles deterministically and settles trades or vault updates atomically using Pull prices.",
          vi: "Realm của bạn biên dịch an toàn và đọc/ghi giá Pull chính xác trong 1 giao dịch.",
        },
      },
    ],
  },
  {
    id: "dev-frontend",
    audience: "developer",
    badge: { en: "Dev Guide 2", vi: "Hướng dẫn 2" },
    title: {
      en: "Install @astrooracle/sdk (v0.2.0) in Your Web dApp",
      vi: "Tích hợp @astrooracle/sdk (v0.2.0) vào Web dApp Frontend",
    },
    subtitle: {
      en: "Fetch verified signed bundles, verify Ed25519 signatures locally, stream Bolt WebSocket ticks, and send multi-message Adena txs.",
      vi: "Lấy gói giá có chữ ký, xác minh chữ ký Ed25519 ở client, nhận stream WebSocket và gửi transaction nhiều bước qua Adena.",
    },
    duration: { en: "~5 min", vi: "~5 phút" },
    prerequisites: {
      en: "Node.js 18.17+, TypeScript/React project, Adena browser extension",
      vi: "Node.js 18.17+, dự án TypeScript/React và ví Adena để ký thử",
    },
    targetTab: "developers",
    targetTabLabel: { en: "Inspect Live Endpoints", vi: "Xem Endpoint API" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Initialize AstroOracleClient.forOnyx & Fetch Signed Bundle",
          vi: "Khởi tạo AstroOracleClient.forOnyx và lấy gói giá đã ký",
        },
        summary: {
          en: "Point the zero-dependency SDK at https://www.astroteam.site/api/pull and https://bolt.astroteam.site with automatic retries.",
          vi: "Cấu hình SDK không phụ thuộc ngoài trỏ về https://www.astroteam.site/api/pull và https://bolt.astroteam.site.",
        },
        bullets: {
          en: [
            "Link @astrooracle/sdk in your package.json (e.g. file:../AstroOracle/sdk/ts).",
            "Call AstroOracleClient.forOnyx({ aggregatorUrl, boltUrl }) for pre-configured Onyx realms.",
            "Call fetchPullBundle('BTC/USD', { fresh: true, maxAgeSec: 60 }) and verifyBundle(...) locally via WebCrypto.",
          ],
          vi: [
            "Liên kết @astrooracle/sdk trong package.json của dự án frontend.",
            "Khởi tạo bằng AstroOracleClient.forOnyx({ aggregatorUrl, boltUrl }).",
            "Gọi fetchPullBundle('BTC/USD', { fresh: true, maxAgeSec: 60 }) và verifyBundle(...) để xác thực chữ ký Ed25519 ngay trên trình duyệt.",
          ],
        },
        codeLanguage: "ts",
        codeLabel: { en: "src/oracleClient.ts", vi: "src/oracleClient.ts" },
        code: `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forOnyx({
  rpcUrl: "https://www.astroteam.site/api/pull/v1/rpc",
  rpcUrls: ["https://rpc.onyx.testnets.gno.land:443"],
  aggregatorUrl: "https://www.astroteam.site/api/pull",
  boltUrl: "https://bolt.astroteam.site",
});

const bundle = await astro.fetchPullBundle("BTC/USD", { fresh: true, maxAgeSec: 60 });
await astro.verifyBundle(bundle, { expectedFeedId: "BTC/USD", minSigners: 3 });
console.log("Packed hex for GnoVM:", bundle.packed_observations);`,
        expectedOutcome: {
          en: "bundle.packed_observations returns verified hex calldata ready for oracle_v2 or demo_vault_v2.",
          vi: "Trả về chuỗi bundle.packed_observations hợp lệ sẵn sàng truyền vào oracle_v2 hoặc demo_vault_v2.",
        },
      },
      {
        stepNumber: 2,
        title: {
          en: "Build Commit -> Settle & Batch Multi-Msg Adena Calls",
          vi: "Tạo giao dịch Commit -> Settle & gom nhiều Msg trong 1 lần ký Adena",
        },
        summary: {
          en: "SDK v0.2.0 computes directional acceptablePrice bounds and lets you bundle Approve + CommitOrder into a single Adena popup.",
          vi: "SDK v0.2.0 tính sẵn ngưỡng giá bảo vệ có hướng và hỗ trợ gom nhiều message vào cùng 1 popup ký Adena.",
        },
        bullets: {
          en: [
            "Use computeAcceptablePriceBigInt(...) and astro.buildBoltV2CommitMessage(...) with native send coins if needed.",
            "Send multiple messages together via astro.executeMessagesViaAdena({ messages: [approveMsg, commitMsg] }).",
            "After confirmation, call astro.fetchBoltTickAfter('BTC/USD', commitTime) and astro.buildBoltV2SettleMessage(...).",
          ],
          vi: [
            "Dùng computeAcceptablePriceBigInt(...) và astro.buildBoltV2CommitMessage(...) để tạo lệnh khóa giá.",
            "Gọi astro.executeMessagesViaAdena({ messages: [...] }) để người dùng chỉ cần bấm ký 1 lần duy nhất.",
            "Sau khi confirm, lấy tick nhân quả bằng fetchBoltTickAfter(...) rồi gửi buildBoltV2SettleMessage(...).",
          ],
        },
        codeLanguage: "ts",
        codeLabel: { en: "Bolt v2 Commit & Settle", vi: "Gửi lệnh Bolt v2" },
        code: `import { computeAcceptablePriceBigInt, parseFixedBigInt } from "@astrooracle/sdk";

const tick = await astro.fetchBoltTick("BTC/USD", { fresh: true });
const acceptablePrice = computeAcceptablePriceBigInt(tick.mark_price, "LONG", 50);

const commitMsg = astro.buildBoltV2CommitMessage({
  caller,
  feedID: "BTC/USD",
  side: "LONG",
  sizeUSD: parseFixedBigInt("1000", 8),
  leverageBps: 100_000,
  acceptablePrice,
  send: "100000ugnot",
});
await astro.executeMessagesViaAdena({ messages: [commitMsg], memo: "Bolt v2 Commit" });`,
        expectedOutcome: {
          en: "Adena pops up once, signs cleanly, and returns a confirmed onyx-1 tx hash.",
          vi: "Ví Adena hiển thị popup ký rõ ràng và trả về mã giao dịch thành công trên onyx-1.",
        },
      },
    ],
  },
  {
    id: "dev-keeper",
    audience: "developer",
    badge: { en: "Dev Guide 3", vi: "Hướng dẫn 3" },
    title: {
      en: "Run a Go Keeper / Perpetuals Bot with offchain/pkg/client",
      vi: "Xây dựng Bot Keeper / Perpetuals bằng Go (offchain/pkg/client)",
    },
    subtitle: {
      en: "Because GnoVM has no built-in cron or BeginBlocker, backend services use our Go Pull-SDK to verify bundles, trim signatures for lower gas, and settle orders automatically.",
      vi: "Vì GnoVM không tự chạy cron nội bộ, backend hoặc Perps protocol dùng Go SDK để xác thực gói giá, cắt gọn chữ ký giảm gas và khớp lệnh tự động.",
    },
    duration: { en: "~8 min", vi: "~8 phút" },
    prerequisites: {
      en: "Go 1.22+, cloned AstroOracle repository",
      vi: "Go 1.22+ và đã clone mã nguồn AstroOracle",
    },
    targetTab: "developers",
    targetTabLabel: { en: "View API Reference", vi: "Xem tài liệu API" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Fetch, Verify Locally & Trim Signatures to Quorum",
          vi: "Kéo gói giá, tự xác minh và tối ưu gas bằng TrimToQuorum",
        },
        summary: {
          en: "Avoid wasting GNOT gas on invalid bundles by verifying Ed25519 + domain tags off-chain first and trimming extra signatures down to the M threshold.",
          vi: "Xác thực chữ ký Ed25519 ở Go client trước khi gửi tx và dùng TrimToQuorum để chỉ giữ đúng M chữ ký cần thiết, tiết kiệm gas on-chain.",
        },
        bullets: {
          en: [
            "Initialize client.New(\"https://www.astroteam.site/api/pull\").",
            "Pass BundleOptions{ VerifySignatures: true, ChainID: \"onyx-1\", RealmPath: ... } to FetchBundleWithOptions.",
            "For Bolt settlements, call cli.FetchBoltTickAfter(ctx, \"https://bolt.astroteam.site\", \"BTC/USD\", commitTime, commitTime+180) and TrimToQuorum.",
          ],
          vi: [
            "Khởi tạo client.New(\"https://www.astroteam.site/api/pull\").",
            "Bật VerifySignatures: true trong FetchBundleWithOptions trước khi đốt gas gửi tx lên mạng.",
            "Khi khớp lệnh Bolt v2, dùng FetchBoltTickAfter để lấy đúng tick sau commitTime và TrimToQuorum để tối ưu gas.",
          ],
        },
        codeLanguage: "go",
        codeLabel: { en: "keeper/main.go", vi: "keeper/main.go" },
        code: `package main

import (
    "context"
    "log"
    "github.com/astrooracle/offchain/pkg/client"
)

func main() {
    cli, err := client.New("https://www.astroteam.site/api/pull")
    if err != nil {
        log.Fatal(err)
    }
    bundle, err := cli.FetchBundleWithOptions(context.Background(), "BTC/USD", client.BundleOptions{
        Fresh: true, MaxAgeSec: 60, MinSigners: 3, VerifySignatures: true,
        ChainID: "onyx-1", RealmPath: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
    })
    if err != nil {
        log.Fatal(err)
    }
    log.Printf("Verified calldata len=%d signers=%d", len(bundle.PackedObservations), len(bundle.Observations))
}`,
        expectedOutcome: {
          en: "Your Go worker logs verified calldata lengths reliably before broadcasting Keeper transactions.",
          vi: "Bot Go kiểm tra hợp lệ 100% trước khi phát giao dịch khớp lệnh/thanh lý lên Onyx.",
        },
      },
    ],
  },
  {
    id: "dev-validator",
    audience: "developer",
    badge: { en: "Dev Guide 4", vi: "Hướng dẫn 4" },
    title: {
      en: "Operate a 24/7 Validator Signer Node",
      vi: "Đăng ký & vận hành Node Validator ký giá 24/7",
    },
    subtitle: {
      en: "Generate an independent Ed25519 keypair (zero GNOT required on the signing key), apply on-chain via registry, and stream quotes 24/7.",
      vi: "Tạo cặp khóa Ed25519 độc lập (không cần giữ GNOT trên khóa ký), nộp đơn đăng ký trên registry và vận hành node ký 24/7.",
    },
    duration: { en: "~10 min", vi: "~10 phút" },
    prerequisites: {
      en: "Always-on Linux/Windows host, Go 1.22+, and Adena wallet for on-chain application",
      vi: "Máy chủ/PC bật liên tục, Go 1.22+ và ví Adena để gửi đơn đăng ký",
    },
    targetTab: "become-signer",
    targetTabLabel: { en: "Open Become a Signer", vi: "Mở trang Become a Signer" },
    steps: [
      {
        stepNumber: 1,
        title: {
          en: "Generate Ed25519 Keypair & Submit Application",
          vi: "Tạo cặp khóa Ed25519 và gửi đơn đăng ký on-chain",
        },
        summary: {
          en: "Keep your private seed safely in local storage; submit only your 32-byte hex public key via the Become a Signer flow.",
          vi: "Private seed luôn nằm an toàn trên máy của bạn; bạn chỉ cần nộp public key 32-byte qua trang Become a Signer.",
        },
        bullets: {
          en: [
            "Run go run ./cmd/astro-signer -keygen inside offchain/ to generate your seed & hex public key.",
            "Open the 'Become a Signer' page and submit your public key, moniker, and region with Adena (calls registry.ApplyAsSigner).",
            "Once approved by governance, confirm your public key is listed in the 'Signers' tab.",
          ],
          vi: [
            "Chạy go run ./cmd/astro-signer -keygen trong thư mục offchain/ để tạo seed và public key dạng hex.",
            "Mở trang 'Become a Signer' để điền public key, tên định danh (moniker) và gửi giao dịch bằng ví Adena.",
            "Sau khi Governance duyệt, kiểm tra public key của bạn đã hiện trong danh sách 'Signers'.",
          ],
        },
        expectedOutcome: {
          en: "Your validator entry shows Active status inside the Authorized Signers registry.",
          vi: "Node của bạn hiển thị trạng thái Active trong danh sách Authorized Signers.",
        },
        ctaTab: "become-signer",
        ctaLabel: { en: "Apply as Signer", vi: "Đăng ký Validator" },
      },
      {
        stepNumber: 2,
        title: {
          en: "Start the Signer Daemon & Push Observations",
          vi: "Khởi chạy astro-signer 24/7 & đẩy chữ ký về Collector",
        },
        summary: {
          en: "Follow offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md for Windows auto-restart setup or launch astro-signer directly on Linux.",
          vi: "Xem hướng dẫn chi tiết cho Windows tại offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md hoặc khởi chạy trực tiếp trên Linux.",
        },
        bullets: {
          en: [
            "Store your signer seed in a protected local file (for example %LOCALAPPDATA%\\AstroOracle\\secrets\\signer.seed) — never commit it to git.",
            "Start astro-signer with the exact chainID (onyx-1) and oracle_v2 realm path.",
            "Submit federated observations into https://bolt.astroteam.site/v1/bolt/observations with your Bearer collector token.",
          ],
          vi: [
            "Lưu khóa ký trong thư mục riêng được bảo vệ (ví dụ %LOCALAPPDATA%\\AstroOracle\\secrets\\signer.seed) — không bao giờ đẩy lên git.",
            "Khởi chạy astro-signer với đúng chainID (onyx-1) và đường dẫn realm oracle_v2.",
            "Theo dõi tiến trình ký giá và xác minh node của bạn đóng góp chữ ký đều đặn trên trang Signers.",
          ],
        },
        codeLanguage: "bash",
        codeLabel: { en: "Start Signer Node", vi: "Chạy Signer Node" },
        code: `cd offchain
go run ./cmd/astro-signer -keygen
go run ./cmd/astro-signer \\
  -listen 127.0.0.1:8081 \\
  -chain-id onyx-1 \\
  -realm gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2 \\
  -seed-file %LOCALAPPDATA%\\AstroOracle\\secrets\\signer.seed`,
        expectedOutcome: {
          en: "Signer signs multi-CEX median prices continuously and contributes to M-of-N bundles.",
          vi: "Terminal ký đều đặn giá trung vị từ 8 sàn CEX và góp chữ ký vào gói M-of-N realtime.",
        },
      },
    ],
  },
];

export const GLOSSARY_ITEMS: GlossaryItem[] = [
  {
    term: "Pull Oracle",
    plainLabel: { en: "On-demand price delivery", vi: "Cấp giá theo yêu cầu (0 lãng phí gas)" },
    explanation: {
      en: "Instead of pushing every price tick on-chain 24/7, prices are signed off-chain every second and only verified on-chain inside the user's exact transaction.",
      vi: "Thay vì đẩy giá lên blockchain liên tục gây tốn gas, giá được ký ngoài chuỗi mỗi giây và chỉ nạp vào blockchain ngay trong chính giao dịch của người dùng.",
    },
  },
  {
    term: "M-of-N Ed25519",
    plainLabel: { en: "Multi-validator security threshold", vi: "Ngưỡng đa chữ ký M-trên-N" },
    explanation: {
      en: "Out of N registered validators, at least M independent nodes must sign the exact same median price packet before GnoVM accepts it — no single node can fake a price.",
      vi: "Trong tổng số N validator, phải có ít nhất M node độc lập cùng ký xác nhận một mức giá thì hợp đồng mới chấp nhận — không một cá nhân nào có thể tự sửa giá.",
    },
  },
  {
    term: "Commit-Reveal (Bolt v2)",
    plainLabel: { en: "Anti-frontrun 2-step execution", vi: "Khớp lệnh 2 bước chống nhìn trộm giá" },
    explanation: {
      en: "You first commit your trade direction and acceptable price limit (CommitOrder), then settle using a freshly signed tick recorded strictly after your commit time (SettleOrder).",
      vi: "Người dùng khóa hướng lệnh và giới hạn giá trước (CommitOrder), sau đó mới dùng tick giá được ký sau thời điểm Commit để khớp (SettleOrder) nên không thể lợi dụng độ trễ để ăn chênh lệch.",
    },
  },
  {
    term: "Circuit Breaker & Max Deviation",
    plainLabel: { en: "Price spike safeguard", vi: "Cơ chế ngắt mạch khi giá biến động cực đoan" },
    explanation: {
      en: "If a submitted update jumps more than max_deviation_bps from the last recorded price within a short window, oracle_v2 rejects it unless governance resets or widens the bound.",
      vi: "Nếu giá mới lệch quá ngưỡng max_deviation_bps so với giá cũ trong một khoảng ngắn, oracle_v2 tự động chặn để chống lỗi dữ liệu hoặc tấn công thao túng.",
    },
  },
  {
    term: "Proof of Reserve (PoR)",
    plainLabel: { en: "Verifiable collateral audit", vi: "Kiểm toán tài sản bảo chứng trực tuyến" },
    explanation: {
      en: "Cryptographic reserve reports proving wrapped tokens or stablecoins hold equal or greater real reserves in custody compared to on-chain liabilities.",
      vi: "Báo cáo chứng minh lượng tài sản thực nắm giữ trong kho lưu ký luôn lớn hơn hoặc bằng tổng lượng token/nghĩa vụ phát hành trên blockchain.",
    },
  },
  {
    term: "Cross Call & Storage Deposit",
    plainLabel: { en: "GnoVM realm essentials", vi: "Đặc thù gọi chéo & phí lưu trữ GnoVM" },
    explanation: {
      en: "Gno contracts use cross(cur) for inter-realm calls and collect a small GNOT storage deposit for active map entries, which is refunded when settled orders are deleted.",
      vi: "Hợp đồng Gno dùng cross() khi gọi chéo giữa các realm và giữ một khoản cọc GNOT cho dữ liệu đang lưu; khoản cọc này được hoàn lại khi dọn sạch lệnh đã khớp.",
    },
  },
  {
    term: "VerifyAndUpdateIfNewer",
    plainLabel: { en: "Same-block multi-tx protection", vi: "Chống lỗi trùng giây khi nhiều người giao dịch cùng lúc" },
    explanation: {
      en: "In oracle_v2, if two transactions carry the same signed bundle in the same block, VerifyAndUpdateIfNewer gracefully ignores ErrReplayTimestamp and returns the already-updated on-chain price.",
      vi: "Trên oracle_v2, nếu 2 người dùng gửi cùng một gói giá trong cùng 1 giây, VerifyAndUpdateIfNewer tự động bỏ qua lỗi trùng timestamp và trả về ngay mức giá vừa được cập nhật.",
    },
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: {
      en: "Do I pay gas or need GNOT just to check prices or run signature verification?",
      vi: "Xem giá hoặc kiểm tra chữ ký Ed25519 có tốn GNOT hay phí gas không?",
    },
    answer: {
      en: "No. Reading prices from /api/pull, streaming Bolt WebSocket ticks, and verifying Ed25519 signatures locally cost zero gas. You only need testnet GNOT when you submit an on-chain transaction (CommitOrder, SettleOrder, Demo Vault update, or Validator registration).",
      vi: "Không hề tốn phí. Việc đọc giá qua API, xem Bolt WebSocket hay tự xác minh chữ ký Ed25519 đều miễn phí 0 gas. Bạn chỉ cần một ít GNOT testnet khi bấm ký giao dịch ghi lên blockchain (như CommitOrder, SettleOrder, thử Demo Vault hoặc đăng ký Validator).",
    },
  },
  {
    question: {
      en: "Why does Bolt v2 use two steps (CommitOrder -> SettleOrder) instead of a single click?",
      vi: "Tại sao Astro Bolt v2 lại chia 2 bước Commit -> Settle thay vì 1 bước?",
    },
    answer: {
      en: "In a 1-step trade, a trader could inspect the next tick first and cancel losing orders ('last-look' exploit). Splitting into Commit first and Settling with a tick strictly > CommitTime prevents anyone from cherry-picking past or future prices, making it safe for perpetuals and options.",
      vi: "Nếu gom làm 1 bước hoặc cho phép hủy tự do, người giao dịch có thể nhìn trộm giá mới rồi mới quyết định giữ hoặc hủy lệnh lỗ. Chia thành Commit trước rồi Settle bằng tick có thời gian > CommitTime giúp loại bỏ hoàn toàn gian lận này, đủ an toàn cho các sàn phái sinh (Perpetuals).",
    },
  },
  {
    question: {
      en: "What happens if an on-chain feed hasn't been updated for hours and prices moved over 10%?",
      vi: "Điều gì xảy ra nếu mạng tạm dừng lâu khiến giá thị trường chênh quá 10% so với giá cũ trên chain?",
    },
    answer: {
      en: "oracle_v2 enforces max_deviation_bps (e.g. 1000 bps = 10%) to block sudden outliers. If a feed pauses long enough for the spot market to drift beyond that threshold, governance/admin temporarily relaxes UpdateFeedConfig, submits one fresh round, and restores the tight guard.",
      vi: "oracle_v2 khóa biên độ lệch tối đa mỗi lần cập nhật (ví dụ 10%) để chống giá rác. Nếu thị trường trôi quá ngưỡng này trong thời gian bảo trì, Admin/Governance chỉ cần nới tạm UpdateFeedConfig, đẩy 1 round giá mới rồi khóa lại ngưỡng an toàn.",
    },
  },
  {
    question: {
      en: "Should I integrate against v1 or the v2 realms?",
      vi: "Dự án mới nên tích hợp theo bản cũ hay bộ hợp đồng v2 (oracle_v2 / bolt_v2 / demo_vault_v2)?",
    },
    answer: {
      en: "Always build against v2 (oracle_v2, bolt_v2, demo_vault_v2) and @astrooracle/sdk v0.2.0. v2 fixes same-block ErrReplayTimestamp panics via VerifyAndUpdateIfNewer, adds directional price protection, locks market orders during the settle window, and exposes clean adapter helpers.",
      vi: "Luôn sử dụng bộ v2 (oracle_v2, bolt_v2, demo_vault_v2) và @astrooracle/sdk v0.2.0. Bản v2 đã xử lý triệt để lỗi xung đột cùng block qua VerifyAndUpdateIfNewer, hỗ trợ trượt giá có hướng, khóa hủy lệnh trong cửa sổ khớp và cung cấp sẵn adapter cho ứng dụng khác.",
    },
  },
  {
    question: {
      en: "My Adena transaction fails or shows 'network mismatch' — how do I fix it?",
      vi: "Ví Adena báo lỗi sai mạng hoặc giao dịch thất bại thì xử lý thế nào?",
    },
    answer: {
      en: "Open Adena -> Settings -> Networks and confirm you are on onyx-1 (RPC: https://rpc.onyx.testnets.gno.land:443). Make sure you hold at least 0.1 GNOT for gas and refresh the page after switching networks.",
      vi: "Mở ví Adena -> Cài đặt -> Mạng (Networks) và chắc chắn bạn đang chọn onyx-1 (RPC: https://rpc.onyx.testnets.gno.land:443). Đảm bảo ví có ít nhất 0.1 GNOT để trả gas và tải lại trang nếu vừa đổi mạng.",
    },
  },
  {
    question: {
      en: "Can I query live on-chain contract state right here without opening a terminal?",
      vi: "Có thể kiểm tra trực tiếp dữ liệu thật trên smart contract mà không cần mở terminal không?",
    },
    answer: {
      en: "Yes! Scroll down to the 'Live Render Explorer' section at the bottom of this Docs page, pick oracle_v2, bolt_v2, demo_vault_v2, por, or registry, and execute live read-only vm/qrender queries against onyx-1.",
      vi: "Có! Bạn chỉ cần cuộn xuống mục 'Tra cứu Render()' (Live Render Explorer) ngay cuối trang Tài liệu này, chọn hợp đồng oracle_v2, bolt_v2, demo_vault_v2, por hoặc registry để đọc dữ liệu trực tiếp từ onyx-1.",
    },
  },
];
