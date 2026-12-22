import { Home, LayoutGrid, ShoppingBag, User } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { CustomerTab } from './StoreHeader';

interface MobileBottomNavProps {
  activeTab: CustomerTab;
  onNavigate: (tab: CustomerTab, category?: 'all' | 'men' | 'women' | 'unisex') => void;
}

export function MobileBottomNav({ activeTab, onNavigate }: MobileBottomNavProps) {
  const { cartCount, setCartDrawerOpen } = useApp();

  return (
    <nav
      aria-label="Điều hướng di động"
      className="fixed bottom-0 left-0 right-0 z-30 h-[56px] border-t border-[#E4E4E0] bg-white/95 backdrop-blur-md pb-safe md:hidden"
    >
      <div className="grid h-full grid-cols-4 items-center">
        <button
          type="button"
          onClick={() => onNavigate('home', 'all')}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap ${
            activeTab === 'home' ? 'text-[#1D4ED8]' : 'text-[#5C5C58]'
          }`}
        >
          <Home className="h-5 w-5" strokeWidth={activeTab === 'home' ? 2.2 : 1.8} />
          <span>Trang chủ</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('shop', 'all')}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap ${
            activeTab === 'shop' ? 'text-[#1D4ED8]' : 'text-[#5C5C58]'
          }`}
        >
          <LayoutGrid className="h-5 w-5" strokeWidth={activeTab === 'shop' ? 2.2 : 1.8} />
          <span>Sản phẩm</span>
        </button>

        <button
          type="button"
          onClick={() => setCartDrawerOpen(true)}
          className="relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#5C5C58] whitespace-nowrap"
        >
          <div className="relative">
            <ShoppingBag className="h-5 w-5" strokeWidth={1.8} />
            {cartCount > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#1D4ED8] px-1 text-[9px] font-bold text-white tabular-nums">
                {cartCount}
              </span>
            )}
          </div>
          <span>Giỏ hàng</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('account')}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap ${
            activeTab === 'account' ? 'text-[#1D4ED8]' : 'text-[#5C5C58]'
          }`}
        >
          <User className="h-5 w-5" strokeWidth={activeTab === 'account' ? 2.2 : 1.8} />
          <span>Tài khoản</span>
        </button>
      </div>
    </nav>
  );
}
