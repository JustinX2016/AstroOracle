import React from "react";

interface TokenAvatarProps {
  feedId: string;
  size?: "sm" | "md" | "lg";
}

interface TokenTheme {
  iconSrc?: string;
  bg: string;
  border: string;
  text: string;
  fallbackGlyph?: string;
}

function getTheme(base: string): TokenTheme {
  switch (base) {
    case "BTC":
    case "WBTC":
      return {
        iconSrc: "/tokens/btc.svg",
        bg: "rgba(247, 147, 26, 0.14)",
        border: "rgba(247, 147, 26, 0.42)",
        text: "#f7931a",
      };
    case "ETH":
      return {
        iconSrc: "/tokens/eth.svg",
        bg: "rgba(98, 126, 234, 0.16)",
        border: "rgba(98, 126, 234, 0.45)",
        text: "#627eea",
      };
    case "GNOT":
    case "STGNOT":
      return {
        iconSrc: "/tokens/gnot.svg",
        bg: "#090b10",
        border: "rgba(8, 71, 247, 0.45)",
        text: "#ffffff",
      };
    case "ATOM":
      return {
        iconSrc: "/tokens/atom.svg",
        bg: "rgba(80, 100, 187, 0.16)",
        border: "rgba(111, 130, 224, 0.42)",
        text: "#93c5fd",
      };
    case "USDC":
    case "WUSDC":
      return {
        iconSrc: "/tokens/usdc.svg",
        bg: "rgba(39, 117, 202, 0.16)",
        border: "rgba(39, 117, 202, 0.45)",
        text: "#2775ca",
      };
    case "USTB-RWA":
    case "USTB":
      return {
        bg: "linear-gradient(135deg, rgba(16,185,129,0.22), rgba(8,71,247,0.2))",
        border: "rgba(16,185,129,0.45)",
        text: "#10b981",
        fallbackGlyph: "TB",
      };
    default:
      return {
        bg: "linear-gradient(135deg, rgba(148,163,184,0.2), rgba(71,85,105,0.18))",
        border: "rgba(148,163,184,0.3)",
        text: "#cbd5e1",
        fallbackGlyph: base.slice(0, 2),
      };
  }
}

export const TokenAvatar: React.FC<TokenAvatarProps> = ({ feedId, size = "md" }) => {
  const base = (feedId.split("/")[0] || feedId).toUpperCase();
  const theme = getTheme(base);
  const dim =
    size === "sm"
      ? { box: 28, img: 18, radius: 999 }
      : size === "lg"
      ? { box: 40, img: 26, radius: 999 }
      : { box: 34, img: 22, radius: 999 };

  return (
    <span
      className="token-avatar"
      style={{
        width: dim.box,
        height: dim.box,
        borderRadius: dim.radius,
        background: theme.bg,
        borderColor: theme.border,
        color: theme.text,
      }}
      aria-hidden="true"
    >
      {theme.iconSrc ? (
        <img
          src={theme.iconSrc}
          alt={base}
          width={dim.img}
          height={dim.img}
          className="official-token-icon"
          loading="lazy"
        />
      ) : (
        <span style={{ fontWeight: 700, fontSize: size === "sm" ? 10 : 12 }}>
          {theme.fallbackGlyph}
        </span>
      )}
    </span>
  );
};
