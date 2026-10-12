/** Error boundary — a panel crash must never blank the whole app. */

import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Panel name shown in the fallback. */
  name: string;
}

interface State {
  error: Error | null;
}

export class PanelErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the diagnostic in the console (no telemetry).
    console.error(`[tailwind-studio] ${this.props.name} crashed:`, error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="tw-panel-crash" role="alert">
          <div className="tw-panel-crash-title">{this.props.name} hit an error</div>
          <pre className="tw-panel-crash-message">{this.state.error.message}</pre>
          <button
            className="tw-button"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
