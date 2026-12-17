import { Component, type ErrorInfo, type ReactNode } from "react";
import type { AppId } from "./apps";
import { APP_LABELS } from "./apps";

type Props = {
  appId: AppId;
  children: ReactNode;
};

type State = {
  error: Error | null;
};

export class SubAppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[sandbox] ${this.props.appId} crashed`, error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="sandbox-crash">
          <p>「{APP_LABELS[this.props.appId]}」这一站暂时停了。</p>
          <p className="sandbox-crash-detail">{this.state.error.message}</p>
          <p>其他子应用仍可使用。数据仓彼此隔离，这里的故障不会清掉别处。</p>
          <button type="button" onClick={() => this.setState({ error: null })}>
            再试一次
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
