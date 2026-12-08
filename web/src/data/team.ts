export interface TeamMember {
  id: string;
  name: string;
  role: string;
  titleTag: string;
  specialty: string;
  bio: string;
  avatar: string;
  githubUrl?: string;
  githubHandle?: string;
  featured?: boolean;
  isCutout?: boolean;
  highlights: string[];
}

export const FOUNDER_PROFILE: TeamMember = {
  id: "justinx",
  name: "JustinX",
  role: "Co-Founder & Lead Core Developer",
  titleTag: "CO-FOUNDER · PROTOCOL ARCHITECT",
  specialty: "GnoVM Architecture · Ed25519 Cryptography · Oracle Design",
  bio: "Architect of AstroOracle's Pull/Push hybrid verification core, deterministic U128 math engine, Astro Bolt 2-phase perp streams, and native Proof of Reserve mint guards on Gno.land.",
  avatar: "/team/justinx-noir.png",
  githubUrl: "https://github.com/JustinX2016",
  githubHandle: "github.com/JustinX2016",
  featured: true,
  isCutout: true,
  highlights: [
    "r/astrooracle/oracle Core",
    "Astro Bolt Perp Settlement",
    "Astro PoR Circuit Breaker",
    "@astrooracle/sdk Creator",
  ],
};

export const CORE_DEVELOPERS: TeamMember[] = [
  {
    id: "quang-phuc",
    name: "Quang Phuc",
    role: "Core Developer",
    titleTag: "GnoVM & SMART CONTRACTS",
    specialty: "Realm Security · RingBuffer · TWAP Guards",
    bio: "Designs deterministic GnoVM realm invariants, bounded storage structures, and CLMM pool sanity checks.",
    avatar: "/team/quang-phuc.png",
    highlights: ["RingBuffer Storage", "GnoSwap TWAP Guard"],
  },
  {
    id: "duc-ngo",
    name: "Duc Ngo",
    role: "Core Developer",
    titleTag: "OFF-CHAIN STREAMS & INFRA",
    specialty: "Go WebSocket Relay · Edge Pull · Relayer",
    bio: "Engineers low-latency multi-exchange ingestion pipelines, RFC 6455 stream servers, and gas-calibrated relayers.",
    avatar: "/team/duc-ngo.png",
    highlights: ["astro-bolt Gateway", "8-Venue Fetcher"],
  },
  {
    id: "lucas-dn",
    name: "LucasDN",
    role: "Core Developer",
    titleTag: "CRYPTOGRAPHY & FUZZING",
    specialty: "Ed25519 Quorum · PoR Attestation · Fuzz Suite",
    bio: "Builds M-of-N domain-separated Ed25519 verification codecs, PoR solvency proofs, and 4M+ fuzz test suites.",
    avatar: "/team/lucas-dn.png",
    highlights: ["ASTRO_POR_V1 Codec", "4.14M+ Fuzz Runs"],
  },
  {
    id: "yau0x",
    name: "Yau0x",
    role: "Core Developer",
    titleTag: "DeFi INTEGRATIONS & SDK",
    specialty: "@astrooracle/sdk · AstroDex Perps · Adena UX",
    bio: "Leads zero-dependency TypeScript SDK ergonomics, Adena transaction builders, and institutional UI telemetry.",
    avatar: "/team/yau0x.png",
    highlights: ["@astrooracle/sdk", "AstroDex Perp UI"],
  },
];
