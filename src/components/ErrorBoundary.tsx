import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Wizard Chess ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-screen" role="alert">
          <div className="error-boundary-card">
            <div className="checkmate-ornament">✦ &nbsp; Sanctum Notice &nbsp; ✦</div>
            <h2 className="error-boundary-title">Connection Interrupted</h2>
            <p className="error-boundary-msg">{this.state.message}</p>
            <button
              type="button"
              className="checkmate-btn"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
            >
              Reload Sanctum
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
