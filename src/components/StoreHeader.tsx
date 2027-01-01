import { useEffect, useRef, useState } from 'react';
import { Award, LogOut, Menu, Search, ShoppingBag, Ticket, User, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useBranding } from '../contexts/BrandingContext';
import { useI18n } from '../contexts/LanguageContext';
import { hasCustomWhiteLabelLogo } from '../utils/branding';
import { hasVietnameseDiacritics } from '../utils/cmsLocalization';
import { BodyPortal } from './BodyPortal';
import { BrandLogo } from './BrandLogo';
import { CurrencyToggle } from './CurrencyToggle';
import { LanguageToggle } from './LanguageToggle';
import { StorefrontThemeToggle } from './PortalThemeToggle';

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
  const { cartCount, setCartDrawerOpen, shopInfo, user, profile, loyaltyStatus, logout } = useApp();
  const { branding } = useBranding();
  const { t, language } = useI18n();
  const brandName = branding.brandName || shopInfo.brandName || 'SỢI STORE';
  const customLogoUrl = hasCustomWhiteLabelLogo(branding.logoUrl) ? branding.logoUrl : undefined;
  const accountLabel = user
    ? profile?.displayName?.trim() ||
      user.displayName?.trim() ||
      user.email?.split('@')[0]?.trim() ||
      t('header.account')
    : t('header.account');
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
      label: t('header.home'),
      active: activeTab === 'home',
      onClick: () => onNavigate('home', 'all'),
    },
    {
      key: 'shop-all',
      label: t('header.collection'),
      active: activeTab === 'shop' && activeCategory === 'all',
      onClick: () => onNavigate('shop', 'all'),
    },
    {
      key: 'shop-men',
      label: t('header.men'),
      active: activeTab === 'shop' && activeCategory === 'men',
      onClick: () => onNavigate('shop', 'men'),
    },
    {
      key: 'shop-women',
      label: t('header.women'),
      active: activeTab === 'shop' && activeCategory === 'women',
      onClick: () => onNavigate('shop', 'women'),
    },
    {
      key: 'shop-unisex',
      label: t('header.unisex'),
      active: activeTab === 'shop' && activeCategory === 'unisex',
      onClick: () => onNavigate('shop', 'unisex'),
    },
    {
      key: 'vouchers',
      label: t('header.vouchers'),
      active: activeTab === 'vouchers',
      onClick: () => onNavigate('vouchers'),
    },
    ...(onOpenSuiteHub
      ? [
          {
            key: 'suite-hub',
            label: t('header.perks'),
            active: false,
            onClick: onOpenSuiteHub,
          },
        ]
      : []),
    {
      key: 'track-order',
      label: language === 'en' ? 'Track Order' : 'Tra cứu đơn',
      active: false,
      onClick: () => {
        if (typeof window !== 'undefined') {
          window.history.pushState({}, '', '/tra-cuu');
          window.dispatchEvent(new PopStateEvent('popstate'));
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      },
    },
  ];

  return (
    <>
      <header
        className={`sticky top-0 z-30 border-b pt-[env(safe-area-inset-top,0px)] backdrop-blur-md transition-colors duration-150 ${
          scrolled
            ? 'border-black/10 bg-[#FAFAF8]/95 dark:border-[#27272A] dark:bg-[#09090B]/95'
            : 'border-black/5 bg-[#FAFAF8] dark:border-[#27272A] dark:bg-[#09090B]'
        }`}
      >
        <div className="mx-auto flex min-h-[56px] max-w-[1680px] items-center justify-between gap-2 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:min-h-[64px] sm:gap-3 sm:px-6 lg:gap-4 xl:gap-6 lg:px-8 xl:px-12 2xl:px-16">
          {/* Zone 1: Mobile Hamburger + Dynamic Theme Brand Logo */}
          <div className="flex min-w-0 items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? t('header.closeMenuAria') : t('header.openMenuAria')}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#141414] transition-colors hover:bg-black/5 md:hidden dark:text-white dark:hover:bg-white/10"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" /> : <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('home', 'all');
              }}
              aria-label={`${t('header.home')} ${brandName}`}
              className="inline-flex items-center shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#141414]"
            >
              <BrandLogo brandName={brandName} logoUrl={customLogoUrl} size="default" />
            </button>
          </div>

          {/* Zone 2: Clean single-line editorial navigation */}
          <nav
            className="hidden md:flex items-center justify-center gap-2.5 lg:gap-3.5 xl:gap-5 text-[13px] font-medium whitespace-nowrap"
            aria-label={t('header.primaryNavAria')}
          >
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`relative py-2 px-0.5 whitespace-nowrap shrink-0 transition-colors duration-150 after:absolute after:bottom-1 after:left-0 after:right-0 after:h-[1px] after:origin-left after:transition-transform after:duration-150 ${
                  item.active
                    ? 'font-semibold text-[#141414] after:scale-x-100 after:bg-[#141414] dark:text-[#FAFAFA] dark:after:bg-[#FAFAFA]'
                    : 'text-[#66625C] hover:text-[#141414] after:scale-x-0 after:bg-[#141414]/40 hover:after:scale-x-100 dark:text-zinc-400 dark:hover:text-[#FAFAFA]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Language, Currency & Theme Switchers + Quick Search + Bag + Account */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <LanguageToggle compact className="hidden sm:inline-flex" />
            <CurrencyToggle compact className="hidden sm:inline-flex" />
            <StorefrontThemeToggle compact className="hidden sm:inline-flex" />

            {onOpenQuickSearch ? (
              <button
                type="button"
                onClick={onOpenQuickSearch}
                aria-label={t('header.searchAria')}
                title={t('header.searchTitle')}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#141414] transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#141414] dark:text-white dark:hover:bg-white/10"
              >
                <Search className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden="true" />
              </button>
            ) : null}

            <button
              key={popKey}
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={t('header.openBagAria', { count: cartCount })}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full bg-[#141414] px-2.5 sm:px-3.5 text-xs font-medium tracking-[0.01em] text-[#FAFAF8] opacity-100 transition-[background-color,color,transform] duration-150 hover:bg-[#2A2927] active:scale-[0.97] whitespace-nowrap shrink-0 tabular-nums dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200 ${
                popKey > 0 ? 'soi-badge-pop' : ''
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">{t('header.bag')} ({cartCount})</span>
              <span className="sm:hidden">{cartCount}</span>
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
                aria-label={user ? `${t('header.account')}: ${accountLabel}` : t('header.account')}
                aria-expanded={user ? accountMenuOpen : undefined}
                aria-haspopup={user ? 'menu' : undefined}
                aria-current={activeTab === 'account' ? 'page' : undefined}
                title={user ? accountLabel : t('header.account')}
                className="group inline-flex items-center gap-2 rounded-md shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#141414] focus-visible:ring-offset-2"
              >
                <span
                  className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors ${
                    activeTab === 'account' || accountMenuOpen
                      ? 'bg-black/8 text-[#141414] dark:bg-white/15 dark:text-white'
                      : user
                        ? 'border border-black/10 bg-white text-[#141414] group-hover:border-black/25 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white'
                        : 'text-[#141414] hover:bg-black/5 dark:text-white dark:hover:bg-white/10'
                  }`}
                >
                  {user && avatarPhoto && !avatarFailed ? (
                    <img
                      src={avatarPhoto}
                      alt={accountLabel}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-full w-full rounded-md object-cover"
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
                  <span className="hidden xl:inline-block max-w-[116px] truncate text-xs font-bold text-[#141413] transition-colors group-hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:group-hover:text-blue-400">
                    {accountLabel}
                  </span>
                ) : null}
              </button>

              {user && accountMenuOpen ? (
                <div
                  role="menu"
                  aria-label={t('header.account')}
                  className="soi-drop-in absolute right-0 top-[calc(100%+10px)] z-50 w-72 rounded-2xl border border-[#E3DDD2] bg-white p-3.5 shadow-xl dark:border-[#27272A] dark:bg-[#111113]"
                >
                  <div className="flex items-center gap-3 border-b border-[#E4E4E0] pb-3 dark:border-[#27272A]">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#1D4ED8]/30 bg-[#EFF6FF] text-sm font-bold text-[#1D4ED8] dark:border-blue-500/40 dark:bg-blue-950/60 dark:text-blue-300">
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
                      <p className="truncate font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
                        {accountLabel}
                      </p>
                      {user.email ? (
                        <p className="truncate text-[11px] text-[#52525B] dark:text-[#A1A1AA]">{user.email}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="my-2.5 grid grid-cols-2 gap-2 rounded-xl bg-[#FAF8F4] p-2.5 text-xs dark:bg-[#18181B]">
                    <div>
                      <p className="text-[10px] font-medium text-[#71717A] dark:text-[#A1A1AA]">{t('header.memberTier')}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-bold text-[#1D4ED8] dark:text-blue-400">
                        <Award className="h-3.5 w-3.5" aria-hidden="true" />
                        {loyaltyStatus.tier}
                      </p>
                    </div>
                    <div className="border-l border-[#E3DDD2] pl-2.5 dark:border-[#27272A]">
                      <p className="text-[10px] font-medium text-[#71717A] dark:text-[#A1A1AA]">{t('header.loyaltyPoints')}</p>
                      <p className="mt-0.5 font-mono font-bold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                        {loyaltyStatus.points.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US')} {t('header.pointsUnit')}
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
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-[#141413] transition-colors hover:bg-[#FAF8F4] hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:hover:bg-[#18181B] dark:hover:text-blue-400"
                    >
                      <User className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                      <span>{t('header.accountAndOrders')}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate('vouchers');
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-[#141413] transition-colors hover:bg-[#FAF8F4] hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:hover:bg-[#18181B] dark:hover:text-blue-400"
                    >
                      <Ticket className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                      <span>{t('header.voucherWallet')}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('common.signOut')}</span>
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
            aria-label={t('header.mobileNavAria')}
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 flex h-[100dvh] w-[82%] max-w-[320px] flex-col bg-white shadow-2xl dark:border-r dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="shrink-0 border-b border-[#E4E4E0] pt-[env(safe-area-inset-top,0px)] dark:border-[#27272A]">
                <div className="flex min-h-[56px] items-center justify-between gap-2 px-4 py-2.5">
                  <BrandLogo brandName={brandName} logoUrl={customLogoUrl} size="default" />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label={t('common.close')}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#141413] dark:border-[#27272A] dark:text-[#FAFAFA]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center gap-2 border-t border-[#E4E4E0] px-4 py-2.5 dark:border-[#27272A]">
                  <LanguageToggle compact />
                  <CurrencyToggle compact />
                  <StorefrontThemeToggle compact />
                </div>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label={t('header.mobileNavAria')}>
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
                        ? 'bg-[#141413] text-[#D9FF00] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                        : 'text-[#141413] hover:bg-[#FAF8F4] dark:text-[#E4E4E7] dark:hover:bg-[#18181B]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
              <div className="border-t border-[#E4E4E0] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] text-xs text-[#52525B] dark:border-[#27272A] dark:text-[#A1A1AA]">
                <p className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{brandName}</p>
                <p className="mt-0.5">
                  {language === 'en' && (!shopInfo.tagline || hasVietnameseDiacritics(shopInfo.tagline))
                    ? t('header.taglineDefault')
                    : shopInfo.tagline || t('header.taglineDefault')}
                </p>
              </div>
            </div>
          </div>
        </BodyPortal>
      )}
    </>
  );
}
