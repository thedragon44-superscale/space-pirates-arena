// src/app/ErrorBoundary.tsx
// Root React ErrorBoundary preventing uncaught render/commit exceptions from blanking the screen.
import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
  componentStack: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null, componentStack: '' };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught UI render error:', error, info.componentStack);
    this.setState({ componentStack: info.componentStack ?? '' });
  }

  private handleRetry = (): void => {
    this.setState({ error: null, componentStack: '' });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    const { error, componentStack } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-screen w-full bg-[#06070a] text-slate-100 flex items-center justify-center p-6 font-mono">
        <div className="w-full max-w-2xl border-2 border-rose-500/70 bg-[#0b101d] p-5 flex flex-col gap-4 shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/35 pb-2.5">
            <span className="text-sm font-bold uppercase tracking-[0.14em] text-rose-400">
              Runtime Render Error Intercepted
            </span>
            <span className="text-[10px] uppercase tracking-wider text-slate-400">
              Fleet&apos;s Mercy Recovery Shell
            </span>
          </div>

          <div className="text-xs text-rose-200 bg-rose-950/40 border border-rose-500/40 p-3 break-words">
            {error.name}: {error.message || 'Unknown render exception'}
          </div>

          {(error.stack || componentStack) && (
            <details className="text-[11px] text-slate-300 border border-slate-700/80 bg-slate-950/75 p-2.5">
              <summary className="cursor-pointer uppercase tracking-wider text-[10px] text-amber-300 font-bold">
                Diagnostic Stack Trace
              </summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-[10px] text-slate-300">
                {[error.stack, componentStack].filter(Boolean).join('\n\n')}
              </pre>
            </details>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-3 py-1.5 border border-amber-400/70 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Retry Render
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-3 py-1.5 border border-cyan-400/70 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
