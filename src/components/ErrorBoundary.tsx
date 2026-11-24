import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { BrandJoistLogo } from './BrandJoistLogo';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error?.message || 'Something unexpected happened.';
    try {
      const parsed = JSON.parse(readable);
      if (parsed && typeof parsed.error === 'string') {
        readable = `Access or sync check stopped an action (${parsed.operationType || 'operation'} on ${parsed.path || 'cloud workspace'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D9D9E7] rounded-xl max-w-lg w-full p-6 space-y-4">
          <BrandJoistLogo size="sm" />
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#C22F2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1.5">
              <h1 className="font-display text-lg font-bold text-[#17163F]">
                We paused to keep your Brand Heart safe
              </h1>
              <p className="text-sm text-[#55547A] leading-relaxed">
                Your local Brand Heart progress stays saved in this browser. Reload to return to your workspace cleanly.
              </p>
              <p className="text-xs font-mono text-[#9E1C1C] bg-[#FDF2F2] border border-[#F1C6C6] rounded-lg p-3 break-words">
                {this.state.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reload BrandJoist
          </button>
        </div>
      </div>
    );
  }
}
