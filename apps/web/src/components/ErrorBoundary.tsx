import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected UI error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Zookd UI ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-wa-bg-panel text-wa-text-primary flex items-center justify-center p-6">
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl p-6 max-w-md w-full text-center shadow-2xl space-y-4">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="text-lg font-medium">Something went wrong</h2>
            <p className="text-xs text-wa-text-secondary">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-wa-green hover:bg-wa-green-dark text-white rounded-lg text-sm font-medium inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Zookd Messenger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
