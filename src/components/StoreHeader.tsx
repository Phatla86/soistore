import { useEffect, useRef, useState } from 'react';
import { Award, LogOut, Search, ShoppingBag, Ticket, User } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { I18N } from '../utils/i18n';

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
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [accountMenuOpen]);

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
    <header
      className={`sticky top-0 z-30 h-14 sm:h-16 border-b backdrop-blur-md transition-all duration-200 ${
        scrolled
          ? 'border-[#E3DDD2] bg-white/95 shadow-sm'
          : 'border-[#E4E4E0] bg-white/95'
      }`}
    >
      <div className="mx-auto flex h-full max-w-[1680px] items-center justify-between gap-2 pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:gap-3 sm:px-5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:px-10 xl:px-12 2xl:px-16">
        {/* Zone 1: Studio Wordmark + subtle craft tag */}
        <div className="flex min-w-0 items-center gap-3 justify-self-start shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('home', 'all')}
            className="inline-flex items-center gap-1.5 font-display text-lg font-extrabold tracking-tight text-[#141413] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] sm:gap-2 sm:text-lg lg:text-2xl"
          >
            <span>{shopInfo.brandName}</span>
            <span className="h-1.5 w-1.5 rounded-full bg-[#1D4ED8]" aria-hidden="true" />
          </button>
          <span
            className="hidden xl:inline-block h-4 w-px bg-[#E3DDD2]"
            aria-hidden="true"
          />
          <span className="hidden xl:inline-block text-[11px] font-medium tracking-wide text-[#71717A] whitespace-nowrap">
            Heavyweight Cotton · 280GSM
          </span>
        </div>

        {/* Zone 2: Centered navigation bar (responsive for tablet md & desktop lg+) */}
        <nav
          className="hidden md:inline-flex justify-self-center items-center gap-0.5 rounded-full border border-[#E3DDD2] bg-[#F7F5F0] p-1 text-[11px] font-medium shadow-[0_1px_2px_rgba(20,20,19,0.03)] lg:text-[13px]"
          aria-label="Điều hướng chính"
        >
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`rounded-full px-2 py-1 text-[11px] lg:px-3.5 lg:py-1.5 lg:text-[13px] whitespace-nowrap shrink-0 transition-all duration-150 ${
                item.active
                  ? 'bg-white font-semibold text-[#1D4ED8] shadow-xs ring-1 ring-[#E3DDD2]/80'
                  : 'text-[#52525B] hover:bg-white/70 hover:text-[#141413]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Quick Search + Cart pill + circular Account button (with popover when signed in) */}
        <div className="flex items-center justify-self-end gap-1.5 sm:gap-2 lg:gap-2.5 shrink-0">
          {onOpenQuickSearch ? (
            <button
              type="button"
              onClick={onOpenQuickSearch}
              aria-label="Tìm kiếm nhanh sản phẩm"
              title="Tìm nhanh (Ctrl/Cmd + K)"
              className="inline-flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-full border border-[#E3DDD2] bg-white text-[#141413] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}

          <button
            key={popKey}
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            aria-label={`Mở giỏ hàng (${cartCount} sản phẩm)`}
            className={`inline-flex h-9 lg:h-10 items-center gap-1.5 sm:gap-2 rounded-full bg-[#141413] px-2.5 sm:px-3 lg:px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 tabular-nums ${
              popKey > 0 ? 'soi-badge-pop' : ''
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
              className="group inline-flex items-center gap-2 rounded-full shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
            >
              <span
                className={`relative inline-flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-full border transition-all ${
                  activeTab === 'account' || accountMenuOpen
                    ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] shadow-xs ring-2 ring-[#1D4ED8]/15'
                    : user
                      ? 'border-[#1D4ED8]/40 bg-[#EFF6FF] text-[#1D4ED8] group-hover:border-[#1D4ED8] group-hover:bg-[#1D4ED8]/10'
                      : 'border-[#E3DDD2] bg-white text-[#141413] group-hover:border-[#1D4ED8] group-hover:text-[#1D4ED8]'
                }`}
              >
                {user && avatarPhoto && !avatarFailed ? (
                  <img
                    src={avatarPhoto}
                    alt={accountLabel}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : user ? (
                  <span className="text-xs sm:text-sm font-bold leading-none" aria-hidden="true">
                    {accountInitial}
                  </span>
                ) : (
                  <User className="h-4 w-4" aria-hidden="true" />
                )}
                {user ? (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
                    title={user.email || 'Đã đăng nhập'}
                    aria-hidden="true"
                  />
                ) : null}
              </span>
              {user ? (
                <span className="hidden xl:inline-block max-w-[116px] truncate text-xs font-semibold text-[#141413] transition-colors group-hover:text-[#1D4ED8]">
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
  );
}
