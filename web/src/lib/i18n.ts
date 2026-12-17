import type { ActiveTab } from "../types/oracle";

export type Locale = "en" | "vi";
export const LOCALE_STORAGE_KEY = "astrooracle_locale_v1";

export function readInitialLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY) === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
}

export interface UiCopyShape {
  sections: {
    platform: string;
    dataStreams: string;
    network: string;
  };
  brandSub: string;
  nav: Record<Exclude<ActiveTab, "product-detail">, string>;
  tabs: Record<ActiveTab, { label: string; sub: string }>;
  header: {
    connectAdena: string;
    getAdena: string;
    refreshTitle: string;
    configTitle: string;
    apiLive: string;
    checking: string;
    toggleLangTitle: string;
  };
  hero: {
    liveOn: string;
    titleGradient: string;
    titleRest: string;
    lead: string;
    ctaProducts: string;
    ctaFeeds: string;
    ctaPull: string;
    ctaDocs: string;
    pullLive: string;
  };
  dev: {
    eyebrow: string;
    title: string;
    sub: string;
    faucet: string;
    openGnoweb: string;
    contractsTitle: string;
    integrationTitle: string;
  };
}

export const UI_COPY: Record<Locale, UiCopyShape> = {
  en: {
    sections: {
      platform: "Platform",
      dataStreams: "Data & Streams",
      network: "Network",
    },
    brandSub: "Gno.land Oracle Suite",
    nav: {
      home: "Overview",
      products: "Products",
      roadmap: "Roadmap",
      feeds: "Markets",
      bolt: "Bolt Streams",
      por: "Proof of Reserve",
      vrf: "Astro VRF",
      functions: "Astro Functions",
      pull: "Pull Vault",
      signers: "Signers",
      status: "System Status",
      "become-signer": "Become a Signer",
      governance: "Governance",
      developers: "SDK & Docs",
    },
    tabs: {
      home: { label: "Overview", sub: "Institutional Oracle Network on Gno.land" },
      products: { label: "Products", sub: "Pull, Push, Bolt Streams & Proof of Reserve" },
      "product-detail": { label: "Product Architecture", sub: "Deep Technical Spec & SDK Code" },
      roadmap: { label: "Roadmap", sub: "16/16 Mainnet Live (gnoland-1) · Phases A–J" },
      feeds: { label: "Markets", sub: "On-Chain Spot & TWAP Guard Feeds" },
      bolt: { label: "Bolt Streams", sub: "AstroDex High-Freq Commit-Reveal" },
      por: { label: "Proof of Reserve", sub: "M-of-N Collateral Attestations & Mint Guard" },
      vrf: { label: "Astro VRF", sub: "Deterministic M-of-N Verifiable Randomness" },
      functions: { label: "Astro Functions", sub: "SSRF-Guarded HTTPS & JSONPath Attestations" },
      pull: { label: "Pull Vault", sub: "Atomic Ed25519 Collateral Evaluation" },
      signers: { label: "Signers", sub: "M-of-N Threshold Committee Health" },
      status: { label: "System Status", sub: "Mainnet (gnoland-1), Onyx (onyx-1), Keeper & Relayer SLA" },
      "become-signer": { label: "Become a Signer", sub: "Validator & Signer Onboarding Portal" },
      governance: { label: "Governance", sub: "Realm Parameters, Pause & Admin" },
      developers: { label: "SDK & Docs", sub: "@astrooracle/sdk & GnoVM Contracts" },
    },
    header: {
      connectAdena: "Connect Adena",
      getAdena: "Get Adena",
      refreshTitle: "Refresh chain & stream state",
      configTitle: "Configure RPC & Realm endpoints",
      apiLive: "API Live",
      checking: "Checking",
      toggleLangTitle: "Switch language (EN / VI)",
    },
    hero: {
      liveOn: "Live on",
      titleGradient: "Modular Pull & Push Oracle",
      titleRest: "Standard for Gno.land Finance",
      lead: "Institutional market data, OEV capital efficiency, and verifiable compute built natively for GnoVM — combining 8 multi-CEX venues, native Ed25519 verification, bounded RingBuffer deposits, and GnoSwap CLMM TWAP protection.",
      ctaProducts: "Explore Product Suite",
      ctaFeeds: "Explore Live Markets",
      ctaPull: "Pull Vault",
      ctaDocs: "SDK & Contracts",
      pullLive: "Pull-API Live",
    },
    dev: {
      eyebrow: "Live Contracts & SDK Reference",
      title: "Developers & Mainnet / Onyx Registry",
      sub: "Import verified packages on gnoland-1 (nym-astro000) or onyx-1, and inspect live Render() Markdown output over ABCI.",
      faucet: "Onyx Faucet",
      openGnoweb: "Open in GnoWeb",
      contractsTitle: "Verified On-Chain Deployments",
      integrationTitle: "Integration Reference",
    },
  },
  vi: {
    sections: {
      platform: "Nền tảng",
      dataStreams: "Dữ liệu & Streams",
      network: "Mạng lưới",
    },
    brandSub: "Hạ tầng Oracle trên Gno.land",
    nav: {
      home: "Tổng quan",
      products: "Sản phẩm",
      roadmap: "Lộ trình",
      feeds: "Thị trường",
      bolt: "Bolt Streams",
      por: "Proof of Reserve",
      vrf: "Astro VRF",
      functions: "Astro Functions",
      pull: "Pull Vault",
      signers: "Signers",
      status: "Trạng thái Hệ thống",
      "become-signer": "Đăng ký Signer",
      governance: "Quản trị",
      developers: "SDK & Tài liệu",
    },
    tabs: {
      home: { label: "Tổng quan", sub: "Mạng lưới Oracle Chuẩn Tổ chức trên Gno.land" },
      products: { label: "Sản phẩm", sub: "Pull, Push, Bolt Streams & Proof of Reserve" },
      "product-detail": { label: "Kiến trúc Sản phẩm", sub: "Đặc tả Kỹ thuật & Mã mẫu SDK" },
      roadmap: { label: "Lộ trình", sub: "16/16 Gói Live trên Mainnet (gnoland-1) · Giai đoạn A–J" },
      feeds: { label: "Thị trường", sub: "Dữ liệu Giá Spot & TWAP Guard On-Chain" },
      bolt: { label: "Bolt Streams", sub: "Khớp lệnh Commit-Reveal Tốc độ cao" },
      por: { label: "Proof of Reserve", sub: "Chứng thực Tài sản Bảo chứng M-of-N & Mint Guard" },
      vrf: { label: "Astro VRF", sub: "Ngẫu nhiên Xác minh M-of-N Ed25519" },
      functions: { label: "Astro Functions", sub: "Truy vấn HTTPS & JSONPath Chống SSRF" },
      pull: { label: "Pull Vault", sub: "Định giá Tài sản Thế chấp Ed25519 Nguyên tử" },
      signers: { label: "Mạng Signers", sub: "Giám sát Hội đồng Ký Ngưỡng M-of-N" },
      status: { label: "Trạng thái Hệ thống", sub: "Mainnet (gnoland-1), Onyx (onyx-1), Keeper & Relayer 24/7" },
      "become-signer": { label: "Đăng ký Signer", sub: "Cổng Đăng ký Validator & Signer" },
      governance: { label: "Quản trị", sub: "Tham số Realm, Tạm dừng & Admin" },
      developers: { label: "SDK & Tài liệu", sub: "@astrooracle/sdk & Hợp đồng GnoVM" },
    },
    header: {
      connectAdena: "Kết nối Adena",
      getAdena: "Cài Adena",
      refreshTitle: "Làm mới trạng thái chuỗi & stream",
      configTitle: "Cấu hình RPC & Realm endpoints",
      apiLive: "API Sẵn sàng",
      checking: "Đang kiểm tra",
      toggleLangTitle: "Chuyển ngôn ngữ (VI / EN)",
    },
    hero: {
      liveOn: "Đang chạy trên",
      titleGradient: "Chuẩn Oracle Pull & Push",
      titleRest: "Kiến trúc Mô-đun cho Tài chính Gno.land",
      lead: "Hạ tầng dữ liệu thị trường, tối ưu OEV và xác thực mật mã viết thuần GnoVM — kết hợp giá trung vị 8 sàn CEX, chữ ký Ed25519 gốc, bộ đệm RingBuffer giới hạn phí lưu trữ và bảo vệ TWAP từ GnoSwap CLMM.",
      ctaProducts: "Khám phá Sản phẩm",
      ctaFeeds: "Xem Thị trường Trực tiếp",
      ctaPull: "Thử Pull Vault",
      ctaDocs: "SDK & Hợp đồng",
      pullLive: "Pull-API Đang chạy",
    },
    dev: {
      eyebrow: "Hợp đồng Trực tiếp & Tài liệu SDK",
      title: "Nhà phát triển & Registry Mainnet / Onyx",
      sub: "Import trực tiếp các gói đã xác minh trên gnoland-1 (nym-astro000) hoặc onyx-1 và kiểm tra Markdown Render() qua ABCI.",
      faucet: "Onyx Faucet",
      openGnoweb: "Mở trên GnoWeb",
      contractsTitle: "Các gói Đã triển khai On-Chain",
      integrationTitle: "Mã mẫu Tích hợp",
    },
  },
};
