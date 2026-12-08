import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

interface RippleItem {
  id: number;
  x: number;
  y: number;
}

interface RippleButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
  size?: "sm" | "md";
  children: React.ReactNode;
}

/**
 * Tactile spring button with expanding click ripple inspired by `imskyleen/animate-ui` RippleButton.
 */
export const RippleButton: React.FC<RippleButtonProps> = ({
  variant = "primary",
  size = "md",
  className = "",
  children,
  onClick,
  disabled,
  type = "button",
  ...rest
}) => {
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const reduced = useReducedMotion();

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled && !reduced) {
      const rect = e.currentTarget.getBoundingClientRect();
      const id = Date.now() + Math.random();
      setRipples((prev) => [
        ...prev,
        { id, x: e.clientX - rect.left, y: e.clientY - rect.top },
      ]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 550);
    }
    onClick?.(e);
  };

  const cls = [
    "btn",
    "ripple-btn",
    variant === "primary" ? "btn-primary" : "",
    size === "sm" ? "btn-sm" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <motion.button
      type={type}
      disabled={disabled}
      className={cls}
      onClick={handleClick}
      whileHover={reduced || disabled ? undefined : { y: -1 }}
      whileTap={reduced || disabled ? undefined : { scale: 0.98 }}
      transition={{ type: "spring", stiffness: 420, damping: 28 }}
      {...(rest as Record<string, unknown>)}
    >
      <span className="ripple-label">{children}</span>
      <AnimatePresence>
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            aria-hidden="true"
            className="ripple-circle"
            style={{ left: r.x, top: r.y }}
            initial={{ width: 0, height: 0, opacity: 0.45, x: "-50%", y: "-50%" }}
            animate={{ width: 220, height: 220, opacity: 0, x: "-50%", y: "-50%" }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.52, ease: "easeOut" }}
          />
        ))}
      </AnimatePresence>
    </motion.button>
  );
};
