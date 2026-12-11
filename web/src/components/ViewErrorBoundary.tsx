import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

interface ViewErrorBoundaryProps {
  children: ReactNode;
  viewName: string;
  onResetHome: () => void;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ViewErrorBoundary extends Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  state: ViewErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: unknown): ViewErrorBoundaryState {
    const raw =
      error instanceof Error ? error.message : typeof error === "string" ? error : "Unexpected UI error";
    const message = raw.length > 280 ? `${raw.slice(0, 277)}...` : raw;
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(`[ViewErrorBoundary:${this.props.viewName}]`, error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="card" style={{ padding: 28 }}>
        <div className="row-gap" style={{ gap: 10, marginBottom: 10 }}>
          <AlertTriangle size={18} color="var(--rose)" />
          <h2 style={{ margin: 0, fontSize: 17 }}>Unable to render {this.props.viewName}</h2>
        </div>
        <p className="muted small" style={{ marginTop: 0, marginBottom: 12 }}>
          An isolated rendering or payload parsing issue occurred in this panel. Other AstroOracle views remain unaffected.
        </p>
        <div className="codebox" style={{ marginBottom: 14 }}>
          {this.state.message || "Unknown render exception"}
        </div>
        <div className="row-gap">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => this.setState({ hasError: false, message: "" })}
          >
            <RotateCcw size={13} /> Retry View
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              this.setState({ hasError: false, message: "" });
              this.props.onResetHome();
            }}
          >
            <Home size={13} /> Back to Overview
          </button>
        </div>
      </div>
    );
  }
}
