import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected runtime error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('NEXUS ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0C0E] text-[#E5E7E9] flex items-center justify-center p-6">
          <div className="nexus-glass rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#262A2E] flex items-center justify-center">
                <AlertTriangle size={20} className="text-[#FFFFFF]" />
              </div>
              <div>
                <h1 className="text-base font-semibold text-[#FFFFFF]">Surface Recovery</h1>
                <p className="text-xs font-mono text-[#777D84]">NEXUS Runtime Boundary</p>
              </div>
            </div>
            <p className="text-xs font-mono text-[#AEB3B9] bg-[#0B0F10] p-3 rounded-lg border border-[#303439] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 rounded-lg bg-[#FFFFFF] text-[#0B0C0E] text-xs font-mono font-semibold tracking-wider uppercase flex items-center justify-center gap-2 hover:bg-[#E5E7E9] transition-colors"
            >
              <RotateCcw size={14} />
              Reload Control Surface
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
