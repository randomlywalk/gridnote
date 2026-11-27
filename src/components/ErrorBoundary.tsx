import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || '예기치 않은 오류가 발생했습니다.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F5] text-[#1C2127] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2DFD5] rounded-xl p-8">
            <h1 className="text-xl font-semibold mb-2">화면을 불러오는 중 문제가 발생했습니다</h1>
            <p className="text-sm text-[#57606A] mb-4 leading-relaxed">
              실시간 동기화 또는 수식 처리 중 오류가 감지되었습니다. 페이지를 새로고침하거나 다시 시도해 주세요.
            </p>
            <div className="bg-[#F3F1EA] rounded-lg p-3 text-xs font-mono text-[#57606A] mb-5 break-all">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[#1D4ED8] text-white text-sm font-medium rounded-lg hover:bg-[#1E40AF] transition-colors"
            >
              다시 불러오기
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
