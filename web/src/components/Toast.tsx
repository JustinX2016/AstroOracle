import type { ToastMessage } from "../types/oracle";

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast ${
            t.kind === "success" ? "toast-success" : t.kind === "error" ? "toast-error" : ""
          }`}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <strong>{t.title}</strong>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                padding: 0,
              }}
            >
              ×
            </button>
          </div>
          {t.detail && (
            <div className="small muted mono" style={{ marginTop: 4, wordBreak: "break-word" }}>
              {t.detail}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
