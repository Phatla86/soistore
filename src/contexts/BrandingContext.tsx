import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useApp } from './AppContext';
import {
  DEFAULT_BRANDING,
  buildFallbackBrandingFromShopInfo,
  normalizeBrandingConfig,
  validateBrandingInput,
  type BrandingConfig,
} from '../utils/branding';
import { useDemoMode } from './DemoContext';

interface BrandingContextValue {
  branding: BrandingConfig;
  hasRemoteBranding: boolean;
  loadingBranding: boolean;
  saveBranding: (next: BrandingConfig) => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  hasRemoteBranding: false,
  loadingBranding: false,
  saveBranding: async () => {},
});

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const { shopInfo } = useApp();
  const { isDemoMode, notifyDemoSimulated } = useDemoMode();
  const [remoteBranding, setRemoteBranding] = useState<Partial<BrandingConfig> | null>(null);
  const [loadingBranding, setLoadingBranding] = useState(true);

  useEffect(() => {
    const ref = doc(db, 'siteConfig', 'branding');
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setRemoteBranding(snap.data() as Partial<BrandingConfig>);
        } else {
          setRemoteBranding(null);
        }
        setLoadingBranding(false);
      },
      () => {
        setRemoteBranding(null);
        setLoadingBranding(false);
      },
    );
    return () => unsubscribe();
  }, []);

  const fallbackBranding = useMemo(
    () => buildFallbackBrandingFromShopInfo(shopInfo),
    [shopInfo],
  );

  const branding = useMemo(
    () =>
      remoteBranding
        ? normalizeBrandingConfig(remoteBranding, fallbackBranding)
        : fallbackBranding,
    [remoteBranding, fallbackBranding],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--brand-accent', branding.accentColor);
  }, [branding.accentColor]);

  const saveBranding = useCallback(async (next: BrandingConfig) => {
    const normalized = normalizeBrandingConfig(next, DEFAULT_BRANDING);
    const validationError = validateBrandingInput(normalized);
    if (validationError) {
      throw new Error(validationError);
    }
    if (isDemoMode) {
      setRemoteBranding(normalized);
      notifyDemoSimulated();
      return;
    }
    const payload = {
      brandName: normalized.brandName,
      hotline: normalized.hotline,
      address: normalized.address,
      exchangeDays: normalized.exchangeDays,
      logoUrl: normalized.logoUrl,
      accentColor: normalized.accentColor,
      bankCode: normalized.bankCode,
      bankAccountNo: normalized.bankAccountNo,
      bankAccountName: normalized.bankAccountName,
      usdExchangeRate: normalized.usdExchangeRate,
      demoModeEnabled: normalized.demoModeEnabled,
      website: normalized.website || DEFAULT_BRANDING.website,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'siteConfig', 'branding'), payload, { merge: true });
    setRemoteBranding(normalized);
  }, [isDemoMode, notifyDemoSimulated]);

  const value = useMemo<BrandingContextValue>(
    () => ({
      branding,
      hasRemoteBranding: remoteBranding !== null,
      loadingBranding,
      saveBranding,
    }),
    [branding, remoteBranding, loadingBranding, saveBranding],
  );

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext);
}
