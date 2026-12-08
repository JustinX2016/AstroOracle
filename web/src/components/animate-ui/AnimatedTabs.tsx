import React from "react";
import { motion, useReducedMotion } from "motion/react";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

interface AnimatedTabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  layoutId: string;
  variant?: "nav" | "segmented";
  ariaLabel?: string;
}

/**
 * Reusable spring-gliding tab bar inspired by `imskyleen/animate-ui` Tabs + MotionHighlight.
 */
export function AnimatedTabs<T extends string>({
  items,
  value,
  onChange,
  layoutId,
  variant = "segmented",
  ariaLabel,
}: AnimatedTabsProps<T>) {
  const reduced = useReducedMotion();
  const containerClass = variant === "nav" ? "nav-center" : "segmented";
  const btnBase = variant === "nav" ? "nav-pill" : "seg-btn";
  const gliderClass = variant === "nav" ? "nav-glider" : "seg-glider";

  return (
    <div className={containerClass} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`${btnBase} animated-tab-btn ${active ? "active" : ""}`}
            onClick={() => onChange(item.id)}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className={gliderClass}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 420, damping: 34 }
                }
              />
            )}
            <span className="animated-tab-label">
              {item.icon}
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
