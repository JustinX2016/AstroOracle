import React from "react";

interface TokenAvatarProps {
  feedId: string;
  size?: "sm" | "md" | "lg";
}

interface TokenTheme {
  bg: string;
  border: string;
  text: string;
  glyph: React.ReactNode;
}

function getTheme(base: string): TokenTheme {
  switch (base) {
    case "GNOT":
      return {
        bg: "linear-gradient(135deg, rgba(99,102,241,0.28), rgba(14,165,233,0.2))",
        border: "rgba(99,102,241,0.45)",
        text: "#a5b4fc",
        glyph: (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M12 3l7.5 4.5v9L12 21l-7.5-4.5v-9L12 3z" />
            <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
          </svg>
        ),
      };
    case "BTC":
      return {
        bg: "linear-gradient(135deg, rgba(245,158,11,0.28), rgba(217,119,6,0.14))",
        border: "rgba(245,158,11,0.45)",
        text: "#fcd34d",
        glyph: <span style={{ fontWeight: 700, fontSize: 13, lineHeight: 1 }}>₿</span>,
      };
    case "ETH":
      return {
        bg: "linear-gradient(135deg, rgba(139,92,246,0.28), rgba(99,102,241,0.14))",
        border: "rgba(139,92,246,0.45)",
        text: "#c4b5fd",
        glyph: (
          <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
            <path d="M12 2.5L6.5 12l5.5 3.2 5.5-3.2L12 2.5zm0 14.3L6.5 13.6 12 21.5l5.5-7.9-5.5 3.2z" />
          </svg>
        ),
      };
    case "USDC":
      return {
        bg: "linear-gradient(135deg, rgba(37,99,235,0.28), rgba(16,185,129,0.16))",
        border: "rgba(59,130,246,0.45)",
        text: "#93c5fd",
        glyph: <span style={{ fontWeight: 700, fontSize: 13, lineHeight: 1 }}>$</span>,
      };
    case "ATOM":
      return {
        bg: "linear-gradient(135deg, rgba(16,185,129,0.24), rgba(6,182,212,0.18))",
        border: "rgba(45,212,191,0.42)",
        text: "#5eead4",
        glyph: (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <ellipse cx="12" cy="12" rx="8" ry="3.2" transform="rotate(30 12 12)" />
            <ellipse cx="12" cy="12" rx="8" ry="3.2" transform="rotate(-30 12 12)" />
            <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
          </svg>
        ),
      };
    default:
      return {
        bg: "linear-gradient(135deg, rgba(148,163,184,0.2), rgba(71,85,105,0.18))",
        border: "rgba(148,163,184,0.3)",
        text: "#cbd5e1",
        glyph: <span style={{ fontWeight: 700, fontSize: 11 }}>{base.slice(0, 2)}</span>,
      };
  }
}

export const TokenAvatar: React.FC<TokenAvatarProps> = ({ feedId, size = "md" }) => {
  const base = (feedId.split("/")[0] || feedId).toUpperCase();
  const theme = getTheme(base);
  const dim =
    size === "sm"
      ? { width: 28, height: 28, radius: 8 }
      : size === "lg"
      ? { width: 40, height: 40, radius: 12 }
      : { width: 34, height: 34, radius: 10 };

  return (
    <span
      className="token-avatar"
      style={{
        width: dim.width,
        height: dim.height,
        borderRadius: dim.radius,
        background: theme.bg,
        borderColor: theme.border,
        color: theme.text,
      }}
      aria-hidden="true"
    >
      {theme.glyph}
    </span>
  );
};
