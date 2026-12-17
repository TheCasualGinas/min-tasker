import React, { Component, ErrorInfo, ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/plus-jakarta-sans/300.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import { App } from './App';
import { initNativeBridge } from './utils/nativeBridge';
import './index.css';

// Initialize Android Capacitor bridge before React mounts
initNativeBridge();

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Min Tasker crash caught by ErrorBoundary:', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    try {
      localStorage.clear();
      window.location.reload();
    } catch (e) {
      console.error(e);
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black text-white p-8 font-sans select-none text-center">
          <div className="max-w-[500px] border border-white/20 rounded-3xl p-8 bg-black">
            <h1 className="text-xl font-bold mb-3 tracking-tight text-white">Min Tasker Recovery</h1>
            <p className="text-xs text-white/60 mb-4 leading-relaxed">
              An unexpected error occurred during application startup.
            </p>
            <pre className="text-[11px] font-sans text-white/50 bg-white/[0.04] p-3 rounded-xl mb-6 text-left overflow-x-auto whitespace-pre-wrap max-h-[160px]">
              {this.state.error?.message || String(this.state.error)}
            </pre>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={this.handleReload}
                className="px-4 py-2 rounded-full border border-white/40 text-xs text-white hover:bg-white hover:text-black transition"
              >
                Reload
              </button>
              <button
                onClick={this.handleReset}
                className="px-4 py-2 rounded-full border border-red-500/50 text-xs text-red-400 hover:bg-red-500 hover:text-white transition"
              >
                Reset Data & Restart
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
