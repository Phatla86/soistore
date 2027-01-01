import { Lock, LogOut, Shield, ShoppingBag, Store } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { canAccessAdminSection } from '../utils/commerce';
import { AdminPosTab } from './AdminPosTab';
import { LanguageToggle } from './LanguageToggle';
import { PortalLoginView } from './PortalLoginView';
import { PortalThemeToggle } from './PortalThemeToggle';
import { PWAInstallButton } from './PWAControls';
import { ToastStack } from './ToastStack';

interface PosPortalProps {
  onExitToStore: () => void;
  onGoStaff: () => void;
  onGoAdmin: () => void;
}

export function PosPortal({ onExitToStore, onGoStaff, onGoAdmin }: PosPortalProps) {
  const { t, language } = useI18n();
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
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4 text-sm font-medium text-slate-600 dark:bg-zinc-950 dark:text-zinc-400">
        {t('common.loadingPage')}
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ToastStack />
        <PortalLoginView
          title={t('portal.posTitle')}
          subtitle={t('portal.posSubtitle')}
          brandName={shopInfo.brandName || 'SỢI STORE'}
          onExitToStore={onExitToStore}
          footerSlot={<PWAInstallButton portal="pos" variant="light" compact iconOnlyOnMobile={false} />}
        >
          <button
            type="button"
            onClick={signInWithGoogle}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
          >
            <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {t('common.signInWithGoogle')}
          </button>
        </PortalLoginView>
      </>
    );
  }

  if (!canUsePos) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5F7] px-4 py-12 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <Shield className="mx-auto h-10 w-10 text-rose-500" strokeWidth={1.5} aria-hidden="true" />
          <h1 className="mt-4 font-display text-xl font-bold">{t('portal.adminAccessDeniedTitle')}</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">
            {language === 'vi'
              ? `Tài khoản ${user.email} chưa được Chủ shop cấp quyền bán hàng tại quầy (POS). Vui lòng liên hệ quản lý để mở quyền.`
              : `Account ${user.email} does not have POS Terminal access yet. Please contact a manager.`}
          </p>
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 break-all dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
            UID: {user.uid}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={logout}
              className="h-10 flex-1 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
            >
              {t('common.signOut')}
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-10 flex-1 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {t('portal.backToHome')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const cashierName = profile?.displayName || user.displayName || user.email || t('receipt.cashier');

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F4F5F7] text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      <ToastStack />
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#141413] pt-[env(safe-area-inset-top,0px)] text-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#D9FF00] text-[#141413]">
              <ShoppingBag className="h-4.5 w-4.5" strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-extrabold leading-tight tracking-tight text-white">
                {shopInfo.brandName || 'SỢI STORE'} · {t('ops.pos')}
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {t('receipt.cashier')}: <span className="font-semibold text-zinc-200">{cashierName}</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageToggle compact tone="dark" />
            <PortalThemeToggle compact tone="dark-surface" />
            <PWAInstallButton portal="pos" variant="dark" compact />
            <button
              type="button"
              onClick={onGoStaff}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/15 sm:px-3"
            >
              <Store className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">{t('portal.staffTitle')}</span>
            </button>
            {canOpenAdmin && (
              <button
                type="button"
                onClick={onGoAdmin}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/15 sm:px-3"
              >
                <Shield className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              aria-label={t('common.signOut')}
              title={t('common.signOut')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-300 transition-colors hover:bg-rose-600/20 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] dark:bg-zinc-950 dark:text-zinc-100 sm:px-5 sm:py-5 lg:pb-8">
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
