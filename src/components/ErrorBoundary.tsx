import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  portalName?: string;
  onResetToStore?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[ErrorBoundary]', this.props.portalName || 'root', error);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      let isEn = false;
      try {
        isEn =
          window.localStorage.getItem('soi_store_lang') === 'en' ||
          document.documentElement.lang === 'en';
      } catch {
        isEn = false;
      }
      return (
        <div
          role="alert"
          className="flex min-h-screen items-center justify-center bg-[#FAFAF8] px-6 py-12 text-[#141414] dark:bg-[#09090B] dark:text-zinc-100"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E4E4E0] bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-[#111113]">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#66625C] dark:text-zinc-400">
              {this.props.portalName ? `${this.props.portalName.toUpperCase()} · ` : ''}
              {isEn ? 'RECOVERY MODE' : 'KHÔI PHỤC PHIÊN'}
            </p>
            <h1 className="mt-2 text-xl font-bold text-[#141413] dark:text-zinc-50">
              {isEn ? 'Unable to display this view' : 'Không thể hiển thị màn hình này'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5C5C58] dark:text-zinc-400">
              {isEn
                ? 'A temporary connection or rendering issue interrupted this workspace. Reload or return to the storefront to continue.'
                : 'Kết nối hoặc phiên hiển thị vừa gặp gián đoạn tạm thời. Vui lòng thử tải lại hoặc quay về trang cửa hàng.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleRetry}
                className="h-10 rounded-lg border border-[#D4D4CE] bg-white px-4 text-sm font-semibold text-[#141413] transition-colors hover:bg-[#F4F3EF] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                {isEn ? 'Try Again' : 'Thử lại'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-10 rounded-lg bg-[#141413] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#2a2a28] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                {isEn ? 'Reload Page' : 'Tải lại trang'}
              </button>
              {this.props.onResetToStore && (
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ hasError: false, message: '' });
                    this.props.onResetToStore?.();
                  }}
                  className="h-10 rounded-lg border border-transparent px-3 text-xs font-semibold text-[#5C5C58] underline-offset-4 hover:text-[#141413] hover:underline dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  {isEn ? 'Back to Storefront' : 'Về cửa hàng'}
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
