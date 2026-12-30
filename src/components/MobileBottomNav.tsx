import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Home, LayoutGrid, ShoppingBag, User } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { CustomerTab } from './StoreHeader';

interface MobileBottomNavProps {
  activeTab: CustomerTab;
  onNavigate: (tab: CustomerTab, category?: 'all' | 'men' | 'women' | 'unisex') => void;
}

export function MobileBottomNav({ activeTab, onNavigate }: MobileBottomNavProps) {
  const { cartCount, setCartDrawerOpen, user, profile } = useApp();
  const accountLabel = user
    ? profile?.displayName?.trim() ||
      user.displayName?.trim() ||
      user.email?.split('@')[0]?.trim() ||
      'Tài khoản'
    : 'Tài khoản';
  const [popKey, setPopKey] = useState(0);
  const prevCountRef = useRef(cartCount);

  useEffect(() => {
    if (cartCount > prevCountRef.current) {
      setPopKey((k) => k + 1);
    }
    prevCountRef.current = cartCount;
  }, [cartCount]);

  const navContent = (
    <nav
      aria-label="Điều hướng di động"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E4E4E0] bg-white/95 pt-1.5 pb-[max(env(safe-area-inset-bottom,0px),12px)] backdrop-blur-md md:hidden"
    >
      <div className="grid min-h-[48px] grid-cols-4 items-center">
        <button
          type="button"
          onClick={() => onNavigate('home', 'all')}
          className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-[1.3] whitespace-nowrap ${
            activeTab === 'home' ? 'font-semibold text-[#1D4ED8]' : 'text-[#52525B]'
          }`}
        >
          {activeTab === 'home' && (
            <span aria-hidden="true" className="absolute -top-1.5 h-[2px] w-7 rounded-full bg-[#1D4ED8]" />
          )}
          <Home className="h-[18px] w-[18px]" strokeWidth={activeTab === 'home' ? 2.2 : 1.8} />
          <span className="leading-[1.35]">Trang chủ</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('shop', 'all')}
          className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-[1.3] whitespace-nowrap ${
            activeTab === 'shop' ? 'font-semibold text-[#1D4ED8]' : 'text-[#52525B]'
          }`}
        >
          {activeTab === 'shop' && (
            <span aria-hidden="true" className="absolute -top-1.5 h-[2px] w-7 rounded-full bg-[#1D4ED8]" />
          )}
          <LayoutGrid className="h-[18px] w-[18px]" strokeWidth={activeTab === 'shop' ? 2.2 : 1.8} />
          <span className="leading-[1.35]">Sản phẩm</span>
        </button>

        <button
          type="button"
          onClick={() => setCartDrawerOpen(true)}
          className="relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-[1.3] text-[#52525B] whitespace-nowrap"
        >
          <div className="relative">
            <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.8} />
            {cartCount > 0 && (
              <span
                key={popKey}
                className={`absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#1D4ED8] px-1 font-mono text-[9px] font-bold text-white tabular-nums ${
                  popKey > 0 ? 'soi-badge-pop' : ''
                }`}
              >
                {cartCount}
              </span>
            )}
          </div>
          <span className="leading-[1.35]">Giỏ hàng</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('account')}
          className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-[1.3] whitespace-nowrap ${
            activeTab === 'account' ? 'font-semibold text-[#1D4ED8]' : 'text-[#52525B]'
          }`}
        >
          {activeTab === 'account' && (
            <span aria-hidden="true" className="absolute -top-1.5 h-[2px] w-7 rounded-full bg-[#1D4ED8]" />
          )}
          <div className="relative">
            <User className="h-[18px] w-[18px]" strokeWidth={activeTab === 'account' ? 2.2 : 1.8} />
            {user ? (
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-1 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white"
              />
            ) : null}
          </div>
          <span className="max-w-[78px] truncate leading-[1.35]">{accountLabel}</span>
        </button>
      </div>
    </nav>
  );

  if (typeof document === 'undefined') return navContent;
  return createPortal(navContent, document.body);
}
