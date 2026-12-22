import { ShoppingBag } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { I18N } from '../utils/i18n';

export type CustomerTab = 'home' | 'shop' | 'vouchers' | 'account' | 'checkout';

interface StoreHeaderProps {
  activeTab: CustomerTab;
  onNavigate: (tab: CustomerTab, category?: 'all' | 'men' | 'women' | 'unisex') => void;
}

export function StoreHeader({ activeTab, onNavigate }: StoreHeaderProps) {
  const { cartCount, setCartDrawerOpen, lang } = useApp();
  const t = I18N[lang];

  return (
    <header className="sticky top-0 z-30 h-[52px] border-b border-[#E4E4E0] bg-[#FFFFFF]/95 backdrop-blur-md md:h-16">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home', 'all')}
          className="font-display text-lg font-bold tracking-tight text-[#141413] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] md:text-xl"
        >
          SỢI Studio
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden items-center gap-7 text-sm font-medium md:flex" aria-label="Điều hướng chính">
          <button
            type="button"
            onClick={() => onNavigate('shop', 'all')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#141413] ${
              activeTab === 'shop' ? 'text-[#141413] underline underline-offset-8 decoration-2' : 'text-[#5C5C58]'
            }`}
          >
            {t.navShop}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('shop', 'men')}
            className="whitespace-nowrap shrink-0 text-[#5C5C58] transition-colors hover:text-[#141413]"
          >
            {t.navMen}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('shop', 'women')}
            className="whitespace-nowrap shrink-0 text-[#5C5C58] transition-colors hover:text-[#141413]"
          >
            {t.navWomen}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('vouchers')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#141413] ${
              activeTab === 'vouchers' ? 'text-[#141413] underline underline-offset-8 decoration-2' : 'text-[#5C5C58]'
            }`}
          >
            {t.navVouchers}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('account')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#141413] ${
              activeTab === 'account' ? 'text-[#141413] underline underline-offset-8 decoration-2' : 'text-[#5C5C58]'
            }`}
          >
            {t.navAccount}
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('vouchers')}
            className="inline-flex min-h-[40px] items-center rounded-lg border border-[#E4E4E0] px-3.5 text-xs font-semibold text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0 md:hidden"
          >
            {t.navVouchers}
          </button>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            aria-label={`Mở giỏ hàng (${cartCount} sản phẩm)`}
            className="hidden min-h-[40px] items-center gap-2 rounded-lg bg-[#141413] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 tabular-nums md:inline-flex"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{t.cartLabel} ({cartCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
}
