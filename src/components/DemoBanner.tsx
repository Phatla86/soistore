import { FlaskConical, LogOut, X } from 'lucide-react';
import { useDemoMode } from '../contexts/DemoContext';
import { useI18n } from '../contexts/LanguageContext';
import type { AppRoute } from '../utils/routing';

interface DemoBannerProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

const PORTAL_LINKS: ReadonlyArray<{ route: AppRoute; path: string; vi: string; en: string }> = [
  { route: 'store', path: '/', vi: 'Cửa hàng', en: 'Storefront' },
  { route: 'admin', path: '/admin', vi: 'Admin', en: 'Admin' },
  { route: 'staff', path: '/staff', vi: 'Staff', en: 'Staff' },
  { route: 'pos', path: '/pos', vi: 'POS', en: 'POS' },
  { route: 'attendance', path: '/cham-cong', vi: 'Chấm công', en: 'Attendance' },
  { route: 'affiliate', path: '/kol', vi: 'KOL', en: 'KOL' },
];

export function DemoBanner({ currentRoute, onNavigate }: DemoBannerProps) {
  const { isDemoMode, bannerDismissed, dismissBanner, exitDemoMode, demoToastMessage, clearDemoToast } =
    useDemoMode();
  const { tr } = useI18n();

  if (!isDemoMode) return null;

  return (
    <>
      {!bannerDismissed && (
        <div
          role="region"
          aria-label={tr('Thanh chế độ Demo tương tác', 'Interactive Demo Mode banner')}
          className="relative z-50 border-b border-zinc-800 bg-zinc-950 text-zinc-100 print:hidden"
        >
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px] sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-2">
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate font-medium">
                {tr(
                  'Chế độ Demo tương tác — Mọi thao tác được mô phỏng cục bộ, không ảnh hưởng dữ liệu thật',
                  'Interactive Demo Mode — Actions are simulated locally without modifying live data',
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              <nav
                className="flex flex-wrap items-center gap-1"
                aria-label={tr('Chuyển nhanh giữa 6 cổng Demo', 'Quick jump to all 6 portals')}
              >
                {PORTAL_LINKS.map((link) => {
                  const active = currentRoute === link.route;
                  return (
                    <a
                      key={link.route}
                      href={`${link.path}?demo=1`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(link.route);
                      }}
                      aria-current={active ? 'page' : undefined}
                      style={active ? { backgroundColor: '#fafafa', color: '#09090b' } : undefined}
                      className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] transition-colors ${
                        active
                          ? 'soi-demo-active-pill font-semibold shadow-sm'
                          : 'font-medium text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {tr(link.vi, link.en)}
                    </a>
                  );
                })}
              </nav>

              <span className="mx-1 hidden h-3 w-px bg-zinc-700 sm:inline-block" aria-hidden="true" />

              <button
                type="button"
                onClick={exitDemoMode}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-zinc-800 hover:text-amber-200"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                {tr('Thoát Demo', 'Exit Demo')}
              </button>

              <button
                type="button"
                onClick={dismissBanner}
                aria-label={tr('Ẩn thanh Demo', 'Dismiss Demo banner')}
                className="inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {demoToastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-[120] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-lg border border-zinc-700 bg-zinc-950/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-sm sm:bottom-6"
        >
          <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{demoToastMessage}</span>
          <button
            type="button"
            onClick={clearDemoToast}
            aria-label={tr('Đóng thông báo Demo', 'Dismiss Demo notification')}
            className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
