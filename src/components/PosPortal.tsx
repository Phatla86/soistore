import { Lock, LogOut, Shield, ShoppingBag, Store } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { canAccessAdminSection } from '../utils/commerce';
import { AdminPosTab } from './AdminPosTab';
import { PWAInstallButton } from './PWAControls';
import { ToastStack } from './ToastStack';

interface PosPortalProps {
  onExitToStore: () => void;
  onGoStaff: () => void;
  onGoAdmin: () => void;
}

export function PosPortal({ onExitToStore, onGoStaff, onGoAdmin }: PosPortalProps) {
  const {
    authReady,
    user,
    profile,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    adminAllowedSections,
    adminProducts,
    shopInfo,
    signInWithGoogle,
    logout,
    notify,
  } = useApp();

  const canUsePos =
    isAdmin && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'pos', adminAllowedSections);
  const canOpenAdmin = isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4 text-sm font-medium text-slate-600">
        Đang tải cổng bán hàng tại quầy (POS)...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#141413] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1C1C1A] p-7 shadow-2xl sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#D9FF00] text-[#141413]">
            <ShoppingBag className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#D9FF00]">
            /pos · Cổng bán hàng tại quầy
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
            SỢI STORE — POS
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Đăng nhập bằng tài khoản Google đã được cấp quyền quản lý hoặc thu ngân (POS) để tạo hóa đơn, trừ kho tự động và in phiếu K80/A6.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D9FF00] text-sm font-extrabold text-[#141413] transition-colors hover:bg-[#c8eb00]"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Đăng nhập Google Thu ngân / Quản lý
          </button>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
            <PWAInstallButton portal="pos" variant="dark" compact iconOnlyOnMobile={false} />
            <button
              type="button"
              onClick={onExitToStore}
              className="text-xs font-medium text-zinc-400 hover:text-white"
            >
              ← Về cửa hàng khách
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!canUsePos) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5F7] px-4 py-12 text-slate-900">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Shield className="mx-auto h-10 w-10 text-rose-500" aria-hidden="true" />
          <h1 className="mt-4 font-display text-xl font-bold">Chưa có quyền truy cập POS</h1>
          <p className="mt-2 text-sm text-slate-600">
            Tài khoản <strong>{user.email}</strong> chưa được Chủ shop cấp quyền bán hàng tại quầy (POS). Vui lòng liên hệ quản lý để mở quyền.
          </p>
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 break-all">
            UID: {user.uid}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={logout}
              className="h-10 flex-1 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white"
            >
              Đăng xuất
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-10 flex-1 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Về trang chủ
            </button>
          </div>
        </div>
      </div>
    );
  }

  const cashierName = profile?.displayName || user.displayName || user.email || 'Thu ngân';

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F4F5F7] text-slate-900">
      <ToastStack />
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#141413] pt-[env(safe-area-inset-top,0px)] text-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#D9FF00] text-[#141413]">
              <ShoppingBag className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-extrabold leading-tight tracking-tight text-white">
                {shopInfo.brandName || 'SỢI STORE'} · POS
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                Thu ngân: <span className="font-semibold text-zinc-200">{cashierName}</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PWAInstallButton portal="pos" variant="dark" compact />
            <button
              type="button"
              onClick={onGoStaff}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/15 sm:px-3"
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Staff</span>
            </button>
            {canOpenAdmin && (
              <button
                type="button"
                onClick={onGoAdmin}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/15 sm:px-3"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              aria-label="Đăng xuất cổng POS"
              title="Đăng xuất"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-300 transition-colors hover:bg-rose-600/20 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-5 lg:pb-8">
        <AdminPosTab
          products={adminProducts}
          shopInfo={shopInfo}
          adminName={cashierName}
          notify={notify}
          standalone
        />
      </main>
    </div>
  );
}
