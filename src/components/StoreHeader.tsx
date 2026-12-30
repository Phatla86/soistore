import { useEffect, useRef, useState } from 'react';
import { Award, LogOut, Menu, Search, ShoppingBag, Ticket, User, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { I18N } from '../utils/i18n';
import { BodyPortal } from './BodyPortal';
import { BrandLogo } from './BrandLogo';

export type CustomerTab = 'home' | 'shop' | 'vouchers' | 'account' | 'checkout';

interface StoreHeaderProps {
  activeTab: CustomerTab;
  activeCategory?: 'all' | 'men' | 'women' | 'unisex';
  onNavigate: (tab: CustomerTab, category?: 'all' | 'men' | 'women' | 'unisex') => void;
  onOpenQuickSearch?: () => void;
  onOpenSuiteHub?: () => void;
}

export function StoreHeader({
  activeTab,
  activeCategory = 'all',
  onNavigate,
  onOpenQuickSearch,
  onOpenSuiteHub,
}: StoreHeaderProps) {
  const { cartCount, setCartDrawerOpen, lang, shopInfo, user, profile, loyaltyStatus, logout } = useApp();
  const t = I18N[lang];
  const brandName = shopInfo.brandName || 'SỢI STORE';
  const accountLabel = user
    ? profile?.displayName?.trim() ||
      user.displayName?.trim() ||
      user.email?.split('@')[0]?.trim() ||
      t.navAccount
    : t.navAccount;
  const accountInitial = accountLabel.trim().charAt(0).toUpperCase() || 'U';
  const avatarPhoto = user ? (profile?.photoURL || user.photoURL || '').trim() : '';
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const prevCountRef = useRef(cartCount);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarPhoto]);

  useEffect(() => {
    if (!user) setAccountMenuOpen(false);
  }, [user]);

  useEffect(() => {
    if (!accountMenuOpen && !mobileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuOpen && accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [accountMenuOpen, mobileMenuOpen]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (cartCount > prevCountRef.current) {
      setPopKey((k) => k + 1);
    }
    prevCountRef.current = cartCount;
  }, [cartCount]);

  const navItems: Array<{
    key: string;
    label: string;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'home',
      label: lang === 'vi' ? 'Trang chủ' : 'Home',
      active: activeTab === 'home',
      onClick: () => onNavigate('home', 'all'),
    },
    {
      key: 'shop-all',
      label: t.navShop,
      active: activeTab === 'shop' && activeCategory === 'all',
      onClick: () => onNavigate('shop', 'all'),
    },
    {
      key: 'shop-men',
      label: t.navMen,
      active: activeTab === 'shop' && activeCategory === 'men',
      onClick: () => onNavigate('shop', 'men'),
    },
    {
      key: 'shop-women',
      label: t.navWomen,
      active: activeTab === 'shop' && activeCategory === 'women',
      onClick: () => onNavigate('shop', 'women'),
    },
    {
      key: 'shop-unisex',
      label: 'Unisex',
      active: activeTab === 'shop' && activeCategory === 'unisex',
      onClick: () => onNavigate('shop', 'unisex'),
    },
    {
      key: 'vouchers',
      label: t.navVouchers,
      active: activeTab === 'vouchers',
      onClick: () => onNavigate('vouchers'),
    },
    ...(onOpenSuiteHub
      ? [
          {
            key: 'suite-hub',
            label: lang === 'vi' ? 'Đặc quyền' : 'Perks',
            active: false,
            onClick: onOpenSuiteHub,
          },
        ]
      : []),
  ];

  return (
    <>
      <header
        className={`sticky top-0 z-30 border-b-2 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md transition-all duration-200 ${
          scrolled
            ? 'border-[#141413] bg-white/95 shadow-sm dark:border-zinc-700'
            : 'border-[#141413]/85 bg-white/95 dark:border-zinc-800'
        }`}
      >
        <div className="mx-auto flex min-h-[56px] max-w-[1680px] items-center justify-between gap-2 pl-[max(0.875rem,env(safe-area-inset-left,0px))] pr-[max(0.875rem,env(safe-area-inset-right,0px))] sm:min-h-[64px] sm:gap-3 sm:px-5 lg:gap-4 lg:px-10 xl:px-12 2xl:px-16">
          {/* Zone 1: Mobile Hamburger + Dynamic Theme Brand Logo */}
          <div className="flex min-w-0 items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-[#141413] bg-white text-[#141413] transition-colors hover:bg-[#D9FF00] md:hidden dark:border-zinc-600"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('home', 'all');
              }}
              aria-label={`Trang chủ ${brandName}`}
              className="inline-flex items-center shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <BrandLogo brandName={brandName} size="default" />
            </button>
          </div>

          {/* Zone 2: Clean flat inline navigation bar (no overlap with logo) */}
          <nav
            className="hidden md:flex items-center justify-center gap-1 lg:gap-2 text-[12px] font-semibold lg:text-[13px] min-w-0 overflow-x-auto no-scrollbar"
            aria-label="Điều hướng chính"
          >
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`relative border-b-2 px-2 py-1.5 lg:px-3 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  item.active
                    ? 'border-[#1D4ED8] font-extrabold text-[#141413] dark:border-[#D9FF00] dark:text-[#D9FF00]'
                    : 'border-transparent text-[#52525B] hover:border-[#141413]/40 hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Quick Search + Streetwear Cart CTA + Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-2.5 shrink-0">
            {onOpenQuickSearch ? (
              <button
                type="button"
                onClick={onOpenQuickSearch}
                aria-label="Tìm kiếm nhanh sản phẩm"
                title="Tìm nhanh (Ctrl/Cmd + K)"
                className="inline-flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg border-2 border-[#141413] bg-white text-[#141413] transition-colors hover:bg-[#D9FF00] hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:border-zinc-600"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}

            <button
              key={popKey}
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`Mở giỏ hàng (${cartCount} sản phẩm)`}
              className={`inline-flex h-9 lg:h-10 items-center gap-1.5 sm:gap-2 rounded-lg border-2 border-[#141413] bg-[#141413] px-2.5 sm:px-3 lg:px-4 text-xs font-bold text-white transition-colors hover:bg-[#1D4ED8] hover:border-[#1D4ED8] whitespace-nowrap shrink-0 tabular-nums dark:border-zinc-600 ${
                popKey > 0 ? 'soi-badge-pop' : ''
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#D9FF00]" aria-hidden="true" />
              <span>{t.cartLabel} ({cartCount})</span>
            </button>

            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  if (user) {
                    setAccountMenuOpen((prev) => !prev);
                  } else {
                    onNavigate('account');
                  }
                }}
                aria-label={user ? `${t.navAccount}: ${accountLabel}` : t.navAccount}
                aria-expanded={user ? accountMenuOpen : undefined}
                aria-haspopup={user ? 'menu' : undefined}
                aria-current={activeTab === 'account' ? 'page' : undefined}
                title={user ? accountLabel : t.navAccount}
                className="group inline-flex items-center gap-2 rounded-lg shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
              >
                <span
                  className={`relative inline-flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg border-2 transition-all ${
                    activeTab === 'account' || accountMenuOpen
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : user
                        ? 'border-[#141413] bg-[#EFF6FF] text-[#1D4ED8] group-hover:border-[#1D4ED8] dark:border-zinc-600'
                        : 'border-[#141413] bg-white text-[#141413] group-hover:bg-[#D9FF00] dark:border-zinc-600'
                  }`}
                >
                  {user && avatarPhoto && !avatarFailed ? (
                    <img
                      src={avatarPhoto}
                      alt={accountLabel}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-full w-full rounded-[6px] object-cover"
                    />
                  ) : user ? (
                    <span className="text-xs sm:text-sm font-bold leading-none" aria-hidden="true">
                      {accountInitial}
                    </span>
                  ) : (
                    <User className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                {user ? (
                  <span className="hidden xl:inline-block max-w-[116px] truncate text-xs font-bold text-[#141413] transition-colors group-hover:text-[#1D4ED8]">
                    {accountLabel}
                  </span>
                ) : null}
              </button>

              {user && accountMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Menu tài khoản thành viên"
                  className="soi-drop-in absolute right-0 top-[calc(100%+10px)] z-50 w-72 rounded-2xl border border-[#E3DDD2] bg-white p-3.5 shadow-xl"
                >
                  <div className="flex items-center gap-3 border-b border-[#E4E4E0] pb-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1D4ED8]/30 bg-[#EFF6FF] text-sm font-bold text-[#1D4ED8]">
                      {avatarPhoto && !avatarFailed ? (
                        <img
                          src={avatarPhoto}
                          alt={accountLabel}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        accountInitial
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold text-[#141413]">
                        {accountLabel}
                      </p>
                      {user.email ? (
                        <p className="truncate text-[11px] text-[#52525B]">{user.email}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="my-2.5 grid grid-cols-2 gap-2 rounded-xl bg-[#FAF8F4] p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] font-medium text-[#71717A]">Hạng thành viên</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-bold text-[#1D4ED8]">
                        <Award className="h-3.5 w-3.5" aria-hidden="true" />
                        {loyaltyStatus.tier}
                      </p>
                    </div>
                    <div className="border-l border-[#E3DDD2] pl-2.5">
                      <p className="text-[10px] font-medium text-[#71717A]">Điểm tích lũy</p>
                      <p className="mt-0.5 font-mono font-bold text-[#141413] tabular-nums">
                        {loyaltyStatus.points.toLocaleString('vi-VN')} điểm
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate('account');
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-[#141413] transition-colors hover:bg-[#FAF8F4] hover:text-[#1D4ED8]"
                    >
                      <User className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      <span>Trang tài khoản &amp; Đơn hàng</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate('vouchers');
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-[#141413] transition-colors hover:bg-[#FAF8F4] hover:text-[#1D4ED8]"
                    >
                      <Ticket className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      <span>Kho Voucher ưu đãi</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <BodyPortal>
          <div
            id="mobile-nav-drawer"
            data-drawer="edge"
            className="fixed inset-0 z-[60] flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng di động"
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 flex h-[100dvh] w-[82%] max-w-[320px] flex-col bg-white shadow-2xl">
              <div className="shrink-0 border-b border-[#E4E4E0] pt-[env(safe-area-inset-top,0px)]">
                <div className="flex min-h-[56px] items-center justify-between px-4 py-2.5">
                  <BrandLogo brandName={brandName} size="default" />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Đóng menu"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#141413]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Danh mục di động">
                {navItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      item.onClick();
                    }}
                    aria-current={item.active ? 'page' : undefined}
                    className={`flex h-11 w-full items-center justify-between rounded-xl px-3.5 text-left text-sm font-bold transition-colors ${
                      item.active
                        ? 'bg-[#141413] text-[#D9FF00]'
                        : 'text-[#141413] hover:bg-[#FAF8F4]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
              <div className="border-t border-[#E4E4E0] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] text-xs text-[#52525B]">
                <p className="font-semibold text-[#141413]">{brandName}</p>
                <p className="mt-0.5">{shopInfo.tagline || 'Áo thun cotton 280GSM chính hãng'}</p>
              </div>
            </div>
          </div>
        </BodyPortal>
      )}
    </>
  );
}
