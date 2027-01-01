import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  formatFirestoreUserError,
  googleProvider,
  isFirestorePermissionError,
  logFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import { clearDriveAccessToken } from '../lib/googleDrive';
import { clearWorkspaceAccessToken } from '../lib/googleWorkspace';
import { syncHrEmployeesCloudBridge, syncHrWorkforceDataCloudBridge } from '../lib/hrFirestore';
import { syncAffiliatesCloudBridge } from '../lib/affiliateFirestore';
import {
  applyScopedThemeToDocument,
  STOREFRONT_DARK_STORAGE_KEY,
  STOREFRONT_THEME_EVENT,
} from '../components/PortalThemeToggle';
import { mergeChatMessages } from '../utils/chat';
import { shouldShowToast } from '../utils/toastDedupe';
import {
  calculateOrderTotals,
  canAccessAdminSection,
  computeLoyaltyStatus,
  computeOrderInventoryTransition,
  computePhoneLookupHash,
  countCartQuantity,
  evaluateVoucher,
  findBestVoucher,
  findOrdersForLookup,
  formatPaymentMethodLabel,
  formatVND,
  generateOrderCode,
  generateReferralCode,
  getOrderTimestampValue,
  getTierBenefits,
  getVariantStock,
  isSafeImageUrl,
  maskCustomerName,
  maskPhoneTail,
  normalizeAllowedSections,
  normalizePhoneForLookup,
  slugifyCartItemId,
  summarizeOrderItems,
  variantStockKey,
  type BestVoucherResult,
  type MembershipTierBenefits,
} from '../utils/commerce';
import { canDeleteStaffMember } from '../utils/features';
import type { LoyaltyTier } from '../types';
import type {
  AdminExpense,
  AdminExpenseCategory,
  AdminMember,
  AuditLog,
  CartItem,
  ChatMessage,
  ChatThreadSummary,
  CodRiskAssessment,
  CustomerInternalNote,
  CustomerNotificationEvent,
  CustomerNotificationLog,
  FlashSaleSettings,
  InAppNotification,
  InventoryLog,
  Lang,
  NotificationChannel,
  Order,
  OrderAttribution,
  OrderInternalMeta,
  OrderStatus,
  PaymentMethod,
  PaymentSessionResponse,
  PaymentStatus,
  Product,
  PublicOrderLookupItem,
  QuickReplyTemplate,
  RealtimeEvent,
  RestockAlert,
  ReturnRequest,
  ReturnRequestStatus,
  Review,
  RoleTitle,
  SavedAddress,
  ShippingCarrier,
  ShopInfo,
  SizeOption,
  StoredChatRoom,
  UniformPrintPosition,
  UniformRequest,
  UniformRequestStatus,
  UserProfile,
  Voucher,
} from '../types';
import { DEFAULT_SHOP_INFO, mergeShopInfo, validateShopInfoPayload } from '../utils/shopInfo';
import { buildDefaultQuickReplies, sanitizeQuickReplies } from '../utils/quickReplies';
import { sendOrderLifecycleEmailApi } from '../services/api';
import {
  captureSessionAttribution,
  ensurePixelsLoaded,
  formatAttributionLabel,
  sanitizeAttributionField,
  trackStorePixelEvent,
} from '../utils/attribution';
import { trackGa4AddToCart, trackGa4Purchase } from '../utils/analytics';
import { calculateCarrierShippingQuote, generateWaybillCode, normalizeCarrier } from '../utils/shipping';
import { sanitizeCustomerTags } from '../utils/adminOps';
import { useI18n } from './LanguageContext';
import { DEMO_MODE_STORAGE_KEY, useDemoMode } from './DemoContext';

function isDemoSessionActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const param = new URLSearchParams(window.location.search).get('demo');
    if (param === '1' || param === 'true') return true;
    if (param === '0' || param === 'false') return false;
    return window.sessionStorage.getItem(DEMO_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const ADMIN_GATE_STORAGE_KEY = 'soi_studio_admin_gate_v1';
const ADMIN_DEVICE_ID_KEY = 'soi_studio_admin_device_v1';

function getOrCreateAdminDeviceId(): string {
  try {
    let id = sessionStorage.getItem(ADMIN_DEVICE_ID_KEY) || '';
    if (!id) {
      id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(ADMIN_DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

function createFreshAdminDeviceId(): string {
  const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    sessionStorage.setItem(ADMIN_DEVICE_ID_KEY, id);
  } catch {
    // ignore storage error
  }
  return id;
}

const GUEST_CART_KEY = 'soi_studio_guest_cart_v1';
const GUEST_WISHLIST_KEY = 'soi_studio_wishlist_v1';
const RECENT_VIEWED_KEY = 'soi_studio_recent_v1';
const RESTOCK_SUBS_KEY = 'soi_studio_restock_subs_v1';
const ADMIN_SOUND_KEY = 'soi_studio_admin_sound_v1';
const CART_TS_KEY = 'soi_studio_cart_ts_v1';
const GIFT_STORAGE_KEY = 'soi_studio_gift_v1';

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isBootstrapAdmin: boolean;
  adminRoleTitle: RoleTitle;
  adminAllowedSections: string[] | null;
  adminRoleChecked: boolean;
  refreshAdminPermissions: () => Promise<void>;
  wsConnected: boolean;
  activeDevices: number;
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone'], durationMs?: number) => void;
  dismissToast: (id: string) => void;

  // Storefront preferences (Theme, Language, Abandoned cart)
  darkMode: boolean;
  toggleDarkMode: () => void;
  lang: Lang;
  setLang: (lang: Lang) => void;
  isCartAbandoned: boolean;
  dismissAbandonedBanner: () => void;

  // Catalog (public, live from Firestore)
  products: Product[];
  vouchers: Voucher[];
  reviews: Review[];
  catalogLoading: boolean;

  // Admin full collections (only populated when isAdmin === true)
  adminProducts: Product[];
  adminVouchers: Voucher[];
  adminOrders: Order[];
  adminReviews: Review[];
  adminMembers: AdminMember[];
  returnRequests: ReturnRequest[];
  inventoryLogs: InventoryLog[];
  auditLogs: AuditLog[];
  adminExpenses: AdminExpense[];
  orderInternalMetaMap: Record<string, OrderInternalMeta>;
  customerInternalNotesMap: Record<string, CustomerInternalNote>;
  storedChatRooms: StoredChatRoom[];
  uniformRequests: UniformRequest[];
  restockAlerts: RestockAlert[];
  customerNotifications: CustomerNotificationLog[];
  notifyServiceConfig: {
    zaloZnsConfigured: boolean;
    emailConfigured: boolean;
    emailProvider?: 'gmail' | 'resend' | 'none';
    resolvedFromEmail?: string;
    webhookConfigured: boolean;
  } | null;
  inAppNotifications: InAppNotification[];
  unreadInAppCount: number;
  markInAppNotificationsRead: (ids?: string[]) => Promise<void>;
  refreshAdminOpsData: () => Promise<void>;

  // Cart & Orders
  cart: CartItem[];
  cartCount: number;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  giftWrap: boolean;
  setGiftWrap: (enabled: boolean) => void;
  giftMessage: string;
  setGiftMessage: (message: string) => void;
  myOrders: Order[];
  myReturnRequests: ReturnRequest[];
  savedAddresses: SavedAddress[];
  appliedVoucherCode: string;
  appliedVoucher: Voucher | null;
  bestVoucher: BestVoucherResult;
  personalVouchers: Voucher[];
  loyaltyStatus: {
    totalSpent: number;
    points: number;
    tier: LoyaltyTier;
    nextTier: LoyaltyTier | null;
    remainingForNext: number;
    progressPct: number;
  };
  tierBenefits: MembershipTierBenefits & { qualifiesForFreeship: boolean };
  applyVoucherCode: (code: string) => { ok: boolean; message: string };
  applyBestVoucher: () => { ok: boolean; message: string };
  clearVoucher: () => void;
  refreshPersonalVouchers: () => Promise<void>;
  claimBirthdayGift: (birthDateOverride?: string) => Promise<{ ok: boolean; message: string; voucher?: Voucher }>;

  // Wishlist, Recently Viewed, Flash Sale, Support Chat, Alerts
  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  recentlyViewedIds: string[];
  markProductViewed: (productId: string) => void;
  flashSale: FlashSaleSettings | null;
  saveFlashSale: (settings: Omit<FlashSaleSettings, 'id' | 'updatedAt'>) => Promise<void>;
  shopInfo: ShopInfo;
  saveShopInfo: (next: Omit<ShopInfo, 'id' | 'updatedAt'>) => Promise<void>;
  quickReplies: QuickReplyTemplate[];
  saveQuickReplies: (items: QuickReplyTemplate[]) => Promise<void>;
  chatMessages: ChatMessage[];
  chatThreads: ChatThreadSummary[];
  activeChatRoom: string;
  joinChatRoom: (roomId: string, role: 'customer' | 'admin', name: string) => void;
  sendChatMessage: (roomId: string, text: string, senderRole: 'customer' | 'admin', senderName: string) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  unreadOrdersCount: number;
  clearUnreadOrders: () => void;
  notificationsEnabled: boolean;
  requestNotificationPermission: () => Promise<boolean>;

  // Auth actions
  signInWithGoogle: () => Promise<User | null>;
  logout: () => Promise<void>;
  saveUserProfile: (patch: { displayName: string; phone: string; address: string; birthDate?: string }) => Promise<void>;
  applyReferralCode: (code: string) => Promise<{ ok: boolean; message: string }>;

  // Address Book actions
  saveAddress: (addr: Omit<SavedAddress, 'updatedAt'>) => Promise<void>;
  deleteAddress: (addrId: string) => Promise<void>;
  setDefaultAddress: (addrId: string) => Promise<void>;

  // Customer actions
  addToCart: (product: Product, size: SizeOption, color: string, qty?: number, imageUrlOverride?: string) => Promise<void>;
  updateCartQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeFromCart: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  latestPaymentEvent: {
    paymentRef: string;
    status: string;
    transactionRef?: string;
    paidAt?: string;
  } | null;
  createPaymentSession: (
    paymentMethod: PaymentMethod,
    orderCode: string,
    shipping?: { shippingCarrier?: ShippingCarrier; shippingProvince?: string; giftWrap?: boolean },
  ) => Promise<PaymentSessionResponse>;
  placeOrder: (input: {
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    shippingAddress: string;
    shippingCarrier?: ShippingCarrier;
    shippingProvince?: string;
    shippingDistrict?: string;
    note: string;
    paymentMethod: PaymentMethod;
    paymentRef?: string;
    paymentStatus?: PaymentStatus;
    sessionToken?: string;
    orderCode?: string;
    referralCode?: string;
    giftWrap?: boolean;
    giftMessage?: string;
    pointsUsed?: number;
    pointsDiscount?: number;
    codDepositRequired?: number;
  }) => Promise<Order>;
  checkCodRisk: (
    phone: string,
    paymentMethod: PaymentMethod,
  ) => Promise<Pick<CodRiskAssessment, 'level' | 'openCodOrdersCount' | 'cancelledOrders' | 'requiresConfirmation' | 'reasons'>>;
  submitUniformRequest: (input: {
    requestType?: 'uniform' | 'custom_print';
    productId?: string;
    productName: string;
    color: string;
    printPosition: UniformPrintPosition;
    sizeBreakdown: Record<SizeOption, number>;
    unitPrice: number;
    logoUrl?: string;
    customText?: string;
    customTextColor?: string;
    customPrintScale?: number;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    organizationName?: string;
    note?: string;
  }) => Promise<UniformRequest>;
  subscribeRestockAlert: (input: {
    productId: string;
    productName: string;
    color: string;
    size: SizeOption;
    customerPhone?: string;
    customerEmail?: string;
  }) => Promise<{ alert: RestockAlert; duplicate?: boolean }>;
  restockSubscribedKeys: string[];
  lookupPublicOrders: (criteria: { orderCode?: string; phone?: string }) => Promise<PublicOrderLookupItem[]>;
  cancelOrder: (
    orderId: string,
    options?: { cancelReason?: string; orderCode?: string },
  ) => Promise<{ ok: boolean; currentStatus?: OrderStatus; trackingNote?: string; error?: string }>;
  submitReturnRequest: (input: {
    order: Order;
    type: 'exchange' | 'return';
    reason: string;
    requestedSize?: string;
    itemSummary?: string;
    imageUrl?: string;
  }) => Promise<void>;
  submitGuestReturnRequest: (input: {
    orderCode: string;
    customerPhone: string;
    customerName?: string;
    type: 'exchange' | 'return';
    reason: string;
    requestedSize?: string;
    itemSummary?: string;
    imageUrl?: string;
  }) => Promise<ReturnRequest>;
  submitReview: (input: {
    productId: string;
    rating: number;
    comment: string;
    sizePurchased: SizeOption;
    imageUrl?: string;
  }) => Promise<void>;

  // Admin actions
  saveProduct: (product: Omit<Product, 'createdAt' | 'updatedAt' | 'ratingAvg' | 'ratingCount'> & { ratingAvg?: number; ratingCount?: number }) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  recordInventoryAdjustment: (input: {
    productId: string;
    delta: number;
    type: 'restock' | 'adjust' | 'return' | 'sale';
    reason: string;
    variantKey?: string;
  }) => Promise<void>;
  updateOrderStatus: (orderId: string, status: OrderStatus, paymentStatus: PaymentStatus, trackingNote: string) => Promise<void>;
  attachOrderPackingProof: (orderId: string, packingProofUrl: string, packedBy?: string) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  createOrderWaybill: (order: Order, carrier?: ShippingCarrier) => Promise<string | null>;
  syncOrderWaybillStatus: (order: Order) => Promise<void>;
  updateReturnRequestStatus: (requestId: string, status: ReturnRequestStatus, adminNote: string) => Promise<void>;
  updateUniformRequestStatus: (id: string, status: UniformRequestStatus, adminNote: string) => Promise<void>;
  notifyRestockAlerts: (filter: { alertId?: string; productId?: string; color?: string; size?: SizeOption; force?: boolean }) => Promise<number>;
  deleteRestockAlert: (alertId: string) => Promise<void>;
  sendCustomerNotification: (input: {
    event: CustomerNotificationEvent;
    channel?: NotificationChannel;
    recipientPhone?: string;
    recipientEmail?: string;
    recipientName?: string;
    orderCode?: string;
    waybillCode?: string;
    productName?: string;
    total?: number;
  }) => Promise<CustomerNotificationLog | null>;
  saveVoucher: (voucher: Omit<Voucher, 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteVoucher: (voucherId: string) => Promise<void>;
  toggleReviewVisibility: (reviewId: string, visible: boolean) => Promise<void>;
  deleteReview: (reviewId: string) => Promise<void>;
  getAdminAuthHeaders: () => Promise<Record<string, string>>;
  adminDeviceId: string;
  rotateAdminDeviceId: () => string;
  addAdminMember: (member: {
    uid: string;
    email: string;
    displayName: string;
    roleTitle: RoleTitle;
    allowedSections?: string[];
  }) => Promise<void>;
  updateAdminMemberRole: (uid: string, roleTitle: RoleTitle, meta?: { email?: string; displayName?: string; prevRole?: RoleTitle }) => Promise<void>;
  removeAdminMember: (uid: string, meta?: { email?: string; displayName?: string }) => Promise<void>;
  addAdminExpense: (input: { date: string; category: AdminExpenseCategory; amount: number; note: string }) => Promise<void>;
  deleteAdminExpense: (expenseId: string) => Promise<void>;
  saveOrderInternalMeta: (input: { orderId: string; internalNote: string; internalPinned: boolean; followUpAt: string }) => Promise<void>;
  saveCustomerInternalNote: (input: { phoneKey: string; note: string; pinned: boolean; usualSize: string; tags: string[] }) => Promise<void>;
  sendDailyDigestAlert: (kind: 'daily_digest' | 'cod_risk' | 'low_stock', title: string, lines: string[]) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadGuestCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [587.33, 880];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.35);
    });
  } catch {
    // ignore autoplay restriction errors
  }
}

function showBrowserNotification(title: string, body: string) {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/pwa-192x192.png' });
    }
  } catch {
    // ignore unsupported contexts
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRoleTitle, setAdminRoleTitle] = useState<RoleTitle>('staff');
  const [adminAllowedSections, setAdminAllowedSections] = useState<string[] | null>(null);
  const [adminRoleChecked, setAdminRoleChecked] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STOREFRONT_DARK_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const { language: lang, setLanguage: setLang } = useI18n();
  const { isDemoMode, notifyDemoSimulated } = useDemoMode();
  const [abandonedDismissed, setAbandonedDismissed] = useState(false);

  const [publicProducts, setPublicProducts] = useState<Product[]>([]);
  const [publicVouchers, setPublicVouchers] = useState<Voucher[]>([]);
  const [publicReviews, setPublicReviews] = useState<Review[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminVouchers, setAdminVouchers] = useState<Voucher[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [guestOrders, setGuestOrders] = useState<Order[]>([]);
  const [adminReviews, setAdminReviews] = useState<Review[]>([]);
  const [adminMembers, setAdminMembers] = useState<AdminMember[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [serverReturnRequests, setServerReturnRequests] = useState<ReturnRequest[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [adminExpenses, setAdminExpenses] = useState<AdminExpense[]>([]);
  const [orderInternalMetaMap, setOrderInternalMetaMap] = useState<Record<string, OrderInternalMeta>>({});
  const [customerInternalNotesMap, setCustomerInternalNotesMap] = useState<Record<string, CustomerInternalNote>>({});
  const [storedChatRooms, setStoredChatRooms] = useState<StoredChatRoom[]>([]);
  const [uniformRequests, setUniformRequests] = useState<UniformRequest[]>([]);
  const [restockAlerts, setRestockAlerts] = useState<RestockAlert[]>([]);
  const [customerNotifications, setCustomerNotifications] = useState<CustomerNotificationLog[]>([]);
  const [inAppNotifications, setInAppNotifications] = useState<InAppNotification[]>([]);
  const [notifyServiceConfig, setNotifyServiceConfig] = useState<{
    zaloZnsConfigured: boolean;
    emailConfigured: boolean;
    emailProvider?: 'gmail' | 'resend' | 'none';
    resolvedFromEmail?: string;
    webhookConfigured: boolean;
  } | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => loadGuestCart());
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [giftWrap, setGiftWrapState] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(GIFT_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as { giftWrap?: boolean };
      return Boolean(parsed.giftWrap);
    } catch {
      return false;
    }
  });
  const [giftMessage, setGiftMessageState] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(GIFT_STORAGE_KEY);
      if (!raw) return '';
      const parsed = JSON.parse(raw) as { giftMessage?: string };
      return typeof parsed.giftMessage === 'string' ? parsed.giftMessage.slice(0, 200) : '';
    } catch {
      return '';
    }
  });
  const setGiftWrap = useCallback((enabled: boolean) => {
    setGiftWrapState(enabled);
  }, []);
  const setGiftMessage = useCallback((message: string) => {
    setGiftMessageState(message.slice(0, 200));
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(GIFT_STORAGE_KEY, JSON.stringify({ giftWrap, giftMessage }));
    } catch {
      // ignore storage error
    }
  }, [giftWrap, giftMessage]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [myReturnRequests, setMyReturnRequests] = useState<ReturnRequest[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');
  const [personalVouchers, setPersonalVouchers] = useState<Voucher[]>([]);

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => loadStringArray(GUEST_WISHLIST_KEY));
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => loadStringArray(RECENT_VIEWED_KEY));
  const [restockSubscribedKeys, setRestockSubscribedKeys] = useState<string[]>(() => loadStringArray(RESTOCK_SUBS_KEY));
  const [flashSale, setFlashSale] = useState<FlashSaleSettings | null>(null);
  const [shopInfo, setShopInfo] = useState<ShopInfo>(() => {
    if (typeof window !== 'undefined') {
      const bootBrand = (
        window as unknown as {
          __INITIAL_BRAND_SETTINGS__?: {
            brandName?: string;
            defaultTheme?: ShopInfo['defaultTheme'];
            allowCustomerThemeSwitch?: boolean;
          };
          __INITIAL_SHOP_THEME__?: ShopInfo['defaultTheme'];
        }
      ).__INITIAL_BRAND_SETTINGS__;
      const bootTheme = (window as unknown as { __INITIAL_SHOP_THEME__?: ShopInfo['defaultTheme'] })
        .__INITIAL_SHOP_THEME__;
      if (bootBrand || bootTheme) {
        return mergeShopInfo({
          ...DEFAULT_SHOP_INFO,
          ...(bootBrand?.brandName ? { brandName: bootBrand.brandName } : {}),
          ...(bootBrand?.defaultTheme || bootTheme
            ? { defaultTheme: bootBrand?.defaultTheme || bootTheme }
            : {}),
          ...(typeof bootBrand?.allowCustomerThemeSwitch === 'boolean'
            ? { allowCustomerThemeSwitch: bootBrand.allowCustomerThemeSwitch }
            : {}),
        });
      }
    }
    return { ...DEFAULT_SHOP_INFO };
  });
  const [storedQuickReplies, setStoredQuickReplies] = useState<QuickReplyTemplate[] | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatThreads, setChatThreads] = useState<ChatThreadSummary[]>([]);
  const [activeChatRoom, setActiveChatRoom] = useState('');

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ADMIN_SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [unreadOrdersCount, setUnreadOrdersCount] = useState(0);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    try {
      return typeof Notification !== 'undefined' && Notification.permission === 'granted';
    } catch {
      return false;
    }
  });

  const [wsConnected, setWsConnected] = useState(false);
  const [activeDevices, setActiveDevices] = useState(1);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const toastHistoryRef = useRef<Map<string, number>>(new Map());
  const [latestPaymentEvent, setLatestPaymentEvent] = useState<{
    paymentRef: string;
    status: string;
    transactionRef?: string;
    paidAt?: string;
  } | null>(null);
  const [adminDeviceId, setAdminDeviceId] = useState<string>(() => getOrCreateAdminDeviceId());
  const rotateAdminDeviceId = useCallback(() => {
    const next = createFreshAdminDeviceId();
    setAdminDeviceId(next);
    return next;
  }, []);
  const wsRef = useRef<WebSocket | null>(null);
  const userRef = useRef<User | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const isAdminRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  const activeChatRoomRef = useRef('');
  const restockSubsRef = useRef<string[]>(restockSubscribedKeys);
  const lastJoinRef = useRef<{ roomId: string; role: 'customer' | 'admin'; name: string } | null>(null);
  const adminOrderIdsRef = useRef<Set<string> | null>(null);
  const refreshAdminPermissionsRef = useRef<() => Promise<void>>(async () => {});
  const lastPermRefreshAtRef = useRef<number>(0);
  const lastCloudBridgeKeyRef = useRef<string>('');
  const lastCloudBridgeAtRef = useRef<number>(0);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(() => { isAdminRef.current = isAdmin; }, [isAdmin]);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);
  useEffect(() => { activeChatRoomRef.current = activeChatRoom; }, [activeChatRoom]);
  useEffect(() => { restockSubsRef.current = restockSubscribedKeys; }, [restockSubscribedKeys]);

  const isBootstrapAdmin = Boolean(
    user && user.emailVerified && (user.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL,
  );

  // Capture session marketing attribution & load marketing pixels when configured
  useEffect(() => {
    captureSessionAttribution();
  }, []);

  useEffect(() => {
    ensurePixelsLoaded(shopInfo);
  }, [shopInfo.facebookPixelId, shopInfo.tiktokPixelId]);

  const getAdminAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    const curUser = userRef.current;
    if (curUser) {
      try {
        headers.Authorization = `Bearer ${await curUser.getIdToken()}`;
      } catch {
        // ignore token fetch error
      }
    }
    try {
      const gateToken = sessionStorage.getItem(ADMIN_GATE_STORAGE_KEY) || '';
      if (gateToken) headers['X-Admin-Gate-Token'] = gateToken;
    } catch {
      // ignore sessionStorage error
    }
    headers['X-Admin-Device-Id'] = getOrCreateAdminDeviceId();
    return headers;
  }, []);

  const refreshGuestOrders = useCallback(async () => {
    if (!isAdminRef.current) return;
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/admin/guest-orders', { headers });
      if (!resp.ok) return;
      const data = (await resp.json()) as { orders?: Order[] };
      if (Array.isArray(data.orders)) {
        setGuestOrders(data.orders);
      }
    } catch {
      // ignore transient errors
    }
  }, [getAdminAuthHeaders]);

  const refreshInAppNotifications = useCallback(async () => {
    if (!isAdminRef.current) return;
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/notifications/in-app?limit=50', { headers });
      if (!resp.ok) return;
      const data = (await resp.json()) as { items?: InAppNotification[] };
      if (Array.isArray(data.items)) {
        setInAppNotifications(data.items);
      }
    } catch {
      // ignore transient network errors during background poll
    }
  }, [getAdminAuthHeaders]);

  const markInAppNotificationsRead = useCallback(
    async (ids?: string[]) => {
      if (!isAdminRef.current) return;
      setInAppNotifications((prev) =>
        prev.map((item) => (!ids || ids.length === 0 || ids.includes(item.id) ? { ...item, read: true } : item)),
      );
      try {
        const headers = await getAdminAuthHeaders();
        await fetch('/api/notifications/in-app/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(ids && ids.length > 0 ? { ids } : {}),
        });
      } catch {
        // optimistic update kept
      }
    },
    [getAdminAuthHeaders],
  );

  const refreshAdminOpsData = useCallback(async () => {
    if (!isAdminRef.current) return;
    try {
      const headers = await getAdminAuthHeaders();
      const [uRes, rRes, nRes, rmaRes, inAppRes] = await Promise.all([
        fetch('/api/uniform-requests', { headers }).catch(() => null),
        fetch('/api/restock-alerts', { headers }).catch(() => null),
        fetch('/api/notifications/customer', { headers }).catch(() => null),
        fetch('/api/return-requests', { headers }).catch(() => null),
        fetch('/api/notifications/in-app?limit=50', { headers }).catch(() => null),
      ]);
      if (uRes?.ok) {
        const d = (await uRes.json()) as { items?: UniformRequest[] };
        if (Array.isArray(d.items)) setUniformRequests(d.items);
      }
      if (rRes?.ok) {
        const d = (await rRes.json()) as { items?: RestockAlert[] };
        if (Array.isArray(d.items)) setRestockAlerts(d.items);
      }
      if (nRes?.ok) {
        const d = (await nRes.json()) as {
          items?: CustomerNotificationLog[];
          config?: {
            zaloZnsConfigured: boolean;
            emailConfigured: boolean;
            emailProvider?: 'gmail' | 'resend' | 'none';
            resolvedFromEmail?: string;
            webhookConfigured: boolean;
          };
        };
        if (Array.isArray(d.items)) setCustomerNotifications(d.items);
        if (d.config) setNotifyServiceConfig(d.config);
      }
      if (rmaRes?.ok) {
        const d = (await rmaRes.json()) as { items?: ReturnRequest[] };
        if (Array.isArray(d.items)) setServerReturnRequests(d.items);
      }
      if (inAppRes?.ok) {
        const d = (await inAppRes.json()) as { items?: InAppNotification[] };
        if (Array.isArray(d.items)) setInAppNotifications(d.items);
      }
    } catch {
      // ignore transient errors
    }
  }, [getAdminAuthHeaders]);

  // Lightweight 2-way auto-sync polling + visibilitychange / window focus for Telegram <-> Web sync
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setInAppNotifications([]);
      return;
    }
    let active = true;
    const syncNow = () => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshInAppNotifications();
      void refreshGuestOrders();
    };
    const intervalId = window.setInterval(syncNow, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    const handleFocus = () => syncNow();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [authReady, isAdmin, refreshInAppNotifications, refreshGuestOrders]);

  useEffect(() => {
    const syncStoreDark = () => {
      applyScopedThemeToDocument(window.location.pathname);
    };
    const onThemeEvent = (ev: Event) => {
      const next = (ev as CustomEvent<boolean>).detail;
      if (typeof next === 'boolean') {
        setDarkMode(next);
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STOREFRONT_DARK_STORAGE_KEY) {
        setDarkMode(ev.newValue === 'true');
      }
    };
    syncStoreDark();
    window.addEventListener('popstate', syncStoreDark);
    window.addEventListener(STOREFRONT_THEME_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('popstate', syncStoreDark);
      window.removeEventListener(STOREFRONT_THEME_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STOREFRONT_DARK_STORAGE_KEY, next ? 'true' : 'false');
      } catch {
        // ignore storage error
      }
      applyScopedThemeToDocument(window.location.pathname);
      window.dispatchEvent(new CustomEvent(STOREFRONT_THEME_EVENT, { detail: next }));
      return next;
    });
  }, []);

  // lang and setLang are managed by LanguageProvider to keep all portals synchronized.

  // Track cart freshness for gentle abandoned-cart reminder
  const [cartUpdatedAt, setCartUpdatedAt] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(CART_TS_KEY);
      return raw ? Number(raw) || Date.now() : Date.now();
    } catch {
      return Date.now();
    }
  });
  const isCartAbandoned = useMemo(() => {
    if (abandonedDismissed || cart.length === 0) return false;
    return Date.now() - cartUpdatedAt > 15 * 60 * 1000;
  }, [abandonedDismissed, cart.length, cartUpdatedAt]);

  const dismissAbandonedBanner = useCallback(() => {
    setAbandonedDismissed(true);
    const now = Date.now();
    setCartUpdatedAt(now);
    try {
      localStorage.setItem(CART_TS_KEY, String(now));
    } catch {
      // ignore storage error
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: ToastNotice['tone'] = 'info', durationMs = 2500) => {
    const now = Date.now();
    if (!shouldShowToast(toastHistoryRef.current, message, now)) return;
    const id = `t-${now}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, Math.max(800, durationMs));
  }, []);

  const emitWs = useCallback((type: RealtimeEvent['type'], payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload, timestamp: Date.now() }));
    }
  }, []);

  const writeAuditLog = useCallback(
    async (action: string, targetType: string, targetId: string, summary: string) => {
      if (!user || !isAdmin) return;
      const logId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'auditLogs', logId), {
          id: logId,
          actorEmail: (user.email || '').slice(0, 160),
          actorName: (profile?.displayName || user.displayName || 'Quản trị viên').slice(0, 80),
          action: action.slice(0, 60),
          targetType: targetType.slice(0, 40),
          targetId: targetId.slice(0, 128),
          summary: summary.slice(0, 300),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Could not write audit log:', err);
      }
    },
    [user, isAdmin, profile],
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(ADMIN_SOUND_KEY, next ? 'on' : 'off');
      } catch {
        // ignore storage error
      }
      if (next) playNewOrderChime();
      return next;
    });
  }, []);

  const clearUnreadOrders = useCallback(() => setUnreadOrdersCount(0), []);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      notify('Trình duyệt này không hỗ trợ thông báo đẩy.', 'error');
      return false;
    }
    try {
      const perm = await Notification.requestPermission();
      const ok = perm === 'granted';
      setNotificationsEnabled(ok);
      notify(ok ? 'Đã bật thông báo đơn hàng.' : 'Bạn đã từ chối quyền thông báo.', ok ? 'success' : 'info');
      return ok;
    } catch {
      notify('Không thể bật thông báo trình duyệt.', 'error');
      return false;
    }
  }, [notify]);

  const joinChatRoom = useCallback((roomId: string, role: 'customer' | 'admin', name: string) => {
    setActiveChatRoom(roomId);
    lastJoinRef.current = { roomId, role, name };
    emitWs('chat:join', { roomId, role, name });
  }, [emitWs]);

  const sendChatMessage = useCallback(
    (roomId: string, text: string, senderRole: 'customer' | 'admin', senderName: string) => {
      const clean = text.trim().slice(0, 500);
      if (!clean) return;
      const safeSenderName =
        senderName.trim().slice(0, 80) || (senderRole === 'admin' ? 'SỢI STORE' : 'Khách hàng');
      const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const ts = Date.now();
      emitWs('chat:send', { id: msgId, roomId, text: clean, senderRole, senderName: safeSenderName });

      // Persist signed-in customer chat rooms in Firestore for durability across server restarts
      if (user && roomId.startsWith('cust_') && (isAdmin || roomId === `cust_${user.uid}`)) {
        const customerName =
          senderRole === 'customer'
            ? safeSenderName
            : storedChatRooms.find((r) => r.roomId === roomId)?.customerName?.trim().slice(0, 80) || 'Khách hàng';
        setDoc(doc(db, 'chatRooms', roomId), {
          roomId,
          customerName,
          lastMessage: clean,
          lastTimestamp: ts,
          updatedAt: serverTimestamp(),
        }).catch((err) => console.warn('Chat room sync failed:', err));
        setDoc(doc(db, 'chatRooms', roomId, 'messages', msgId), {
          id: msgId,
          roomId,
          senderRole,
          senderName: safeSenderName,
          text: clean,
          timestamp: ts,
        }).catch((err) => console.warn('Chat message persist failed:', err));
      }
    },
    [emitWs, user, isAdmin, storedChatRooms],
  );

  // Test Firestore connectivity once on boot
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Real-time WebSocket connection across devices
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let reconnectAttempt = 0;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const connect = () => {
      if (closed) return;
      clearReconnectTimer();
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (closed || wsRef.current !== socket) return;
        reconnectAttempt = 0;
        setWsConnected(true);
        if (lastJoinRef.current) {
          socket.send(JSON.stringify({
            type: 'chat:join',
            payload: lastJoinRef.current,
            timestamp: Date.now(),
          }));
        }
      };
      socket.onclose = () => {
        if (closed || wsRef.current !== socket) return;
        setWsConnected(false);
        const delayMs = Math.min(6000, 1500 + reconnectAttempt * 1500);
        reconnectAttempt += 1;
        clearReconnectTimer();
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
      socket.onerror = () => {
        if (wsRef.current !== socket) return;
        try {
          socket.close();
        } catch {
          // ignore close error
        }
      };
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as RealtimeEvent;
          if ((msg.type === 'connected' || msg.type === 'presence') && typeof msg.payload.activeClients === 'number') {
            setActiveDevices(msg.payload.activeClients);
          } else if (msg.type === 'order:created') {
            const code = typeof msg.payload.orderCode === 'string' ? msg.payload.orderCode : '';
            if (code) {
              notify(`Đơn hàng mới ${code} vừa được đồng bộ.`, 'info');
              if (isAdminRef.current) {
                setUnreadOrdersCount((c) => c + 1);
                if (soundEnabledRef.current) playNewOrderChime();
                showBrowserNotification('SỢI STORE — Đơn hàng mới', `Mã đơn ${code} vừa được đặt.`);
                if (msg.payload.isGuest) {
                  void refreshGuestOrders();
                }
              }
            }
          } else if (msg.type === 'order:status_changed') {
            const code = typeof msg.payload.orderCode === 'string' ? msg.payload.orderCode : '';
            if (code) {
              notify(`Đơn ${code} đã cập nhật trạng thái.`, 'info');
              if (isAdminRef.current) {
                void refreshGuestOrders();
              } else {
                showBrowserNotification('SỢI STORE — Cập nhật đơn hàng', `Đơn ${code} vừa đổi trạng thái.`);
              }
            }
          } else if (msg.type === 'order:deleted') {
            if (isAdminRef.current) {
              void refreshGuestOrders();
            }
          } else if (msg.type === 'uniform:created') {
            if (isAdminRef.current) {
              void refreshAdminOpsData();
              const reqCode = typeof msg.payload.requestCode === 'string' ? msg.payload.requestCode : '';
              if (reqCode) {
                notify(
                  msg.payload.requestType === 'custom_print'
                    ? `Có đơn thiết kế in riêng mới (${reqCode}).`
                    : `Có yêu cầu đồng phục mới (${reqCode}).`,
                  'info',
                );
              }
            }
          } else if (msg.type === 'rma:created' || msg.type === 'rma:updated') {
            if (isAdminRef.current) {
              void refreshAdminOpsData();
              const code = typeof msg.payload.orderCode === 'string' ? msg.payload.orderCode : '';
              if (msg.type === 'rma:created' && code) {
                notify(`Khách vừa gửi yêu cầu đổi/trả cho đơn ${code}.`, 'info');
              }
            }
          } else if (msg.type === 'restock:updated') {
            if (isAdminRef.current) {
              void refreshAdminOpsData();
              const pName = typeof msg.payload.productName === 'string' ? msg.payload.productName : '';
              if (pName) notify(`Khách vừa đăng ký nhắc có hàng: ${pName}.`, 'info');
            }
          } else if (msg.type === 'restock:notified') {
            if (isAdminRef.current) {
              void refreshAdminOpsData();
            }
            const pId = typeof msg.payload.productId === 'string' ? msg.payload.productId : '';
            const pName = typeof msg.payload.productName === 'string' ? msg.payload.productName : '';
            const col = typeof msg.payload.color === 'string' ? msg.payload.color : '';
            const sz = typeof msg.payload.size === 'string' ? msg.payload.size : '';
            const subPhone = normalizePhoneForLookup(typeof msg.payload.customerPhone === 'string' ? msg.payload.customerPhone : '');
            const subEmail = typeof msg.payload.customerEmail === 'string' ? msg.payload.customerEmail.toLowerCase() : '';
            const varKey = `${pId}__${col}__${sz}`;
            const curPhone = normalizePhoneForLookup(profileRef.current?.phone || '');
            const curEmail = (profileRef.current?.email || userRef.current?.email || '').toLowerCase();
            const isMatchingCustomer =
              restockSubsRef.current.includes(varKey) ||
              (Boolean(subPhone) && Boolean(curPhone) && subPhone === curPhone) ||
              (Boolean(subEmail) && Boolean(curEmail) && subEmail === curEmail);

            if (isMatchingCustomer && pName) {
              notify(`Tin vui! Mẫu ${pName} (${col} · Size ${sz}) bạn chờ đã có hàng lại!`, 'success');
              showBrowserNotification(
                'SỢI STORE — Đã có hàng lại',
                `Mẫu ${pName} (${col} · Size ${sz}) vừa nhập kho trở lại.`,
              );
              setRestockSubscribedKeys((prev) => prev.filter((k) => k !== varKey));
            }
          } else if (
            msg.type === 'product:updated' &&
            (msg.payload.hrSync === 'employees' || msg.payload.hrSync === 'employeeLinked')
          ) {
            void refreshAdminPermissionsRef.current();
          } else if (msg.type === 'chat:history' && Array.isArray(msg.payload.messages)) {
            const roomId = typeof msg.payload.roomId === 'string' ? msg.payload.roomId : '';
            if (!roomId || roomId === activeChatRoomRef.current) {
              setChatMessages((prev) =>
                mergeChatMessages(prev, msg.payload.messages as ChatMessage[], roomId || undefined),
              );
            }
          } else if (msg.type === 'chat:message') {
            const rawMsg =
              msg.payload.message && typeof msg.payload.message === 'object'
                ? msg.payload.message
                : msg.payload;
            const chatMsg = rawMsg as unknown as ChatMessage;
            if (chatMsg && typeof chatMsg.id === 'string') {
              if (!activeChatRoomRef.current || chatMsg.roomId === activeChatRoomRef.current) {
                setChatMessages((prev) => mergeChatMessages(prev, [chatMsg]));
              }
              if (isAdminRef.current && chatMsg.senderRole === 'customer' && soundEnabledRef.current) {
                playNewOrderChime();
              }
            }
          } else if (msg.type === 'chat:threads' && Array.isArray(msg.payload.threads)) {
            setChatThreads(msg.payload.threads as ChatThreadSummary[]);
          } else if (msg.type === 'payment:status') {
            const paymentRef = typeof msg.payload.paymentRef === 'string' ? msg.payload.paymentRef : '';
            const status = typeof msg.payload.status === 'string' ? msg.payload.status : '';
            if (paymentRef && status) {
              setLatestPaymentEvent({
                paymentRef,
                status,
                transactionRef: typeof msg.payload.transactionRef === 'string' ? msg.payload.transactionRef : undefined,
                paidAt: typeof msg.payload.paidAt === 'string' ? msg.payload.paidAt : undefined,
              });
            }
          } else if (msg.type === 'admin:session_revoked') {
            const targetDevId = typeof msg.payload.deviceId === 'string' ? msg.payload.deviceId : '';
            if (targetDevId && targetDevId === getOrCreateAdminDeviceId()) {
              try {
                sessionStorage.removeItem(ADMIN_GATE_STORAGE_KEY);
              } catch {
                // ignore
              }
              const nextId = createFreshAdminDeviceId();
              setAdminDeviceId(nextId);
              notify('Phiên đăng nhập cổng quản trị trên thiết bị này đã bị đăng xuất từ xa.', 'error');
              window.dispatchEvent(new CustomEvent('soi:admin-session-revoked'));
              void signOut(auth).catch(() => {});
            }
          }
        } catch {
          // ignore malformed payload
        }
      };
    };

    const handleManualReconnect = () => {
      if (closed) return;
      reconnectAttempt = 0;
      clearReconnectTimer();
      try {
        if (wsRef.current && wsRef.current.readyState !== WebSocket.OPEN) {
          const prev = wsRef.current;
          wsRef.current = null;
          prev.close();
        }
      } catch {
        // ignore close error
      }
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        connect();
      }
    };

    const handleVisibilityReconnect = () => {
      if (document.visibilityState === 'visible' && (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN)) {
        handleManualReconnect();
      }
    };

    window.addEventListener('soi:ws-reconnect', handleManualReconnect);
    window.addEventListener('online', handleManualReconnect);
    document.addEventListener('visibilitychange', handleVisibilityReconnect);
    connect();
    return () => {
      closed = true;
      window.removeEventListener('soi:ws-reconnect', handleManualReconnect);
      window.removeEventListener('online', handleManualReconnect);
      document.removeEventListener('visibilitychange', handleVisibilityReconnect);
      clearReconnectTimer();
      wsRef.current?.close();
    };
  }, [notify, refreshGuestOrders, refreshAdminOpsData]);

  const refreshAdminPermissions = useCallback(async () => {
    const curUser = userRef.current;
    if (!curUser || !curUser.emailVerified) return;
    const isBoot = (curUser.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    if (isBoot) {
      setIsAdmin(true);
      setAdminRoleTitle('owner');
      setAdminAllowedSections(null);
      setAdminRoleChecked(true);
      return;
    }
    let roleAdmin = false;
    let resolvedRole: RoleTitle = 'staff';
    let resolvedSections: string[] | null = null;
    try {
      const snap = await getDoc(doc(db, 'admins', curUser.uid));
      if (snap.exists()) {
        roleAdmin = true;
        const data = snap.data() as AdminMember;
        resolvedRole = data.roleTitle || 'staff';
        if (resolvedRole !== 'owner' && Array.isArray(data.allowedSections) && data.allowedSections.length > 0) {
          resolvedSections = normalizeAllowedSections(data.allowedSections) || null;
        }
      }
    } catch {
      roleAdmin = false;
    }
    try {
      const idToken = await curUser.getIdToken();
      const meResp = await fetch('/api/hr/me', {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Device-Id': getOrCreateAdminDeviceId(),
        },
      });
      if (meResp.ok) {
        const me = (await meResp.json()) as {
          isAdmin?: boolean;
          locked?: boolean;
          roleTitle?: RoleTitle;
          allowedSections?: string[] | null;
        };
        if (me.locked || me.isAdmin === false) {
          roleAdmin = false;
          resolvedRole = 'staff';
          resolvedSections = null;
        } else if (me.isAdmin) {
          roleAdmin = true;
          if (resolvedRole !== 'owner' && me.roleTitle) {
            resolvedRole = me.roleTitle;
          }
          if (resolvedRole !== 'owner' && Array.isArray(me.allowedSections)) {
            resolvedSections = normalizeAllowedSections(me.allowedSections) || me.allowedSections;
          }
        }
      } else if (meResp.status === 401 || meResp.status === 403) {
        const errBody = (await meResp.json().catch(() => ({}))) as {
          locked?: boolean;
          revoked?: boolean;
          error?: string;
        };
        if (errBody.locked || errBody.revoked) {
          roleAdmin = false;
          resolvedRole = 'staff';
          resolvedSections = null;
          notify(errBody.error || 'Tài khoản nhân viên đã bị tạm khóa đăng nhập.', 'error');
        }
      }
    } catch {
      // keep Firestore fallback
    }
    setIsAdmin(roleAdmin);
    setAdminRoleTitle(resolvedRole);
    setAdminAllowedSections((prev) => {
      const nextKey = JSON.stringify(resolvedSections || null);
      const prevKey = JSON.stringify(prev || null);
      return nextKey === prevKey ? prev : resolvedSections;
    });
    setAdminRoleChecked(true);
  }, []);

  useEffect(() => {
    refreshAdminPermissionsRef.current = refreshAdminPermissions;
  }, [refreshAdminPermissions]);

  // Refresh permissions on window focus (throttled to 10s) for live multi-tab updates
  useEffect(() => {
    const onFocus = () => {
      const now = Date.now();
      if (now - lastPermRefreshAtRef.current < 10_000) return;
      lastPermRefreshAtRef.current = now;
      if (userRef.current) {
        void refreshAdminPermissionsRef.current();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Auth listener & role check
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAdminRoleChecked(false);
      if (!nextUser) {
        clearDriveAccessToken();
        clearWorkspaceAccessToken();
        setProfile(null);
        setIsAdmin(false);
        setAdminRoleTitle('staff');
        setAdminAllowedSections(null);
        setAdminRoleChecked(true);
        setAuthReady(true);
        setMyOrders([]);
        setMyReturnRequests([]);
        setSavedAddresses([]);
        setCart(loadGuestCart());
        setWishlistIds(loadStringArray(GUEST_WISHLIST_KEY));
        return;
      }

      const isBoot = Boolean(
        nextUser.emailVerified && (nextUser.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL,
      );
      let roleAdmin = isBoot;
      let resolvedRole: RoleTitle = isBoot ? 'owner' : 'staff';
      let resolvedSections: string[] | null = null;
      if (!roleAdmin && nextUser.emailVerified) {
        try {
          const snap = await getDoc(doc(db, 'admins', nextUser.uid));
          if (snap.exists()) {
            roleAdmin = true;
            const data = snap.data() as AdminMember;
            resolvedRole = data.roleTitle || 'staff';
            if (resolvedRole !== 'owner' && Array.isArray(data.allowedSections) && data.allowedSections.length > 0) {
              resolvedSections = normalizeAllowedSections(data.allowedSections) || null;
            }
          }
        } catch {
          roleAdmin = false;
        }
        // Also resolve live employee permissions assigned by email in HR & Permissions (auto-links Google UID)
        try {
          const idToken = await nextUser.getIdToken();
          const meResp = await fetch('/api/hr/me', {
            headers: {
              Authorization: `Bearer ${idToken}`,
              'X-Admin-Device-Id': getOrCreateAdminDeviceId(),
            },
          });
          if (meResp.ok) {
            const me = (await meResp.json()) as {
              isAdmin?: boolean;
              locked?: boolean;
              roleTitle?: RoleTitle;
              allowedSections?: string[] | null;
            };
            if (me.locked || me.isAdmin === false) {
              roleAdmin = false;
              resolvedRole = 'staff';
              resolvedSections = null;
            } else if (me.isAdmin) {
              roleAdmin = true;
              if (resolvedRole !== 'owner' && me.roleTitle) {
                resolvedRole = me.roleTitle;
              }
              if (resolvedRole !== 'owner' && Array.isArray(me.allowedSections)) {
                resolvedSections = normalizeAllowedSections(me.allowedSections) || me.allowedSections;
              }
            }
          } else if (meResp.status === 401 || meResp.status === 403) {
            const errBody = (await meResp.json().catch(() => ({}))) as {
              locked?: boolean;
              revoked?: boolean;
              error?: string;
            };
            if (errBody.locked || errBody.revoked) {
              roleAdmin = false;
              resolvedRole = 'staff';
              resolvedSections = null;
            }
          }
        } catch {
          // ignore transient backend HR lookup errors
        }
      }
      setIsAdmin(roleAdmin);
      setAdminRoleTitle(resolvedRole);
      setAdminAllowedSections(resolvedSections);
      setAdminRoleChecked(true);
      setAuthReady(true);

      // Ensure user profile exists on first sign-in (skip all writes in Demo Mode)
      if (nextUser.emailVerified && !isDemoSessionActive()) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const existingSnap = await getDoc(userRef);
          if (!existingSnap.exists()) {
            const initial: UserProfile = {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'Khách hàng').slice(0, 80),
              email: (nextUser.email || 'user@soistudio.vn').trim().slice(0, 160),
              phone: '',
              address: '',
              photoURL: (nextUser.photoURL || '').slice(0, 500),
              bonusPoints: 0,
              referralCode: generateReferralCode(nextUser.uid),
              referredBy: '',
            };
            await setDoc(userRef, {
              ...initial,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setProfile(initial);
          } else {
            const loaded = existingSnap.data() as UserProfile;
            if (!loaded.referralCode) {
              const refCode = generateReferralCode(nextUser.uid);
              updateDoc(userRef, { referralCode: refCode, updatedAt: serverTimestamp() }).catch(() => {});
              loaded.referralCode = refCode;
            }
            setProfile(loaded);
          }
        } catch (err) {
          logFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
        }

        // Sync any guest cart items into Firestore cartItems
        const guestItems = loadGuestCart();
        if (guestItems.length > 0) {
          try {
            const batch = writeBatch(db);
            for (const item of guestItems.slice(0, 20)) {
              const ref = doc(db, 'users', nextUser.uid, 'cartItems', item.id);
              batch.set(ref, {
                id: item.id,
                productId: item.productId,
                name: item.name.slice(0, 120),
                price: item.price,
                imageUrl: item.imageUrl,
                size: item.size,
                color: item.color.slice(0, 40),
                quantity: Math.min(200, Math.max(1, item.quantity)),
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
            localStorage.removeItem(GUEST_CART_KEY);
          } catch (err) {
            console.warn('Could not merge guest cart:', err);
          }
        }
      }
    });
    return () => unsub();
  }, []);

  // Public real-time catalog listeners
  useEffect(() => {
    const prodQ = query(collection(db, 'products'), where('active', '==', true), limit(60));
    const unsubProd = onSnapshot(
      prodQ,
      (snap) => {
        setPublicProducts(snap.docs.map((d) => d.data() as Product));
        setCatalogLoading(false);
      },
      (err) => {
        console.warn('Public products read error:', err);
        setCatalogLoading(false);
      },
    );

    const vouchQ = query(collection(db, 'vouchers'), where('active', '==', true), limit(30));
    const unsubVouch = onSnapshot(
      vouchQ,
      (snap) => setPublicVouchers(snap.docs.map((d) => d.data() as Voucher)),
      (err) => console.warn('Public vouchers read error:', err),
    );

    const revQ = query(collection(db, 'reviews'), where('visible', '==', true), limit(100));
    const unsubRev = onSnapshot(
      revQ,
      (snap) => setPublicReviews(snap.docs.map((d) => d.data() as Review)),
      (err) => console.warn('Public reviews read error:', err),
    );

    const unsubFlash = onSnapshot(
      doc(db, 'settings', 'store'),
      (snap) => {
        if (snap.exists()) setFlashSale(snap.data() as FlashSaleSettings);
        else setFlashSale(null);
      },
      (err) => console.warn('Store settings read error:', err),
    );

    const unsubShop = onSnapshot(
      doc(db, 'settings', 'shop'),
      (snap) => {
        if (snap.exists()) setShopInfo(mergeShopInfo(snap.data() as Partial<ShopInfo>));
        else setShopInfo({ ...DEFAULT_SHOP_INFO });
      },
      (err) => console.warn('Shop info read error:', err),
    );

    return () => {
      unsubProd();
      unsubVouch();
      unsubRev();
      unsubFlash();
      unsubShop();
    };
  }, []);

  // Signed-in customer real-time cart & own orders
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const cartPath = `users/${uid}/cartItems`;
    const unsubCart = onSnapshot(
      query(collection(db, cartPath), limit(40)),
      (snap) => {
        setCart(snap.docs.map((d) => d.data() as CartItem));
      },
      (err) => logFirestoreError(err, OperationType.LIST, cartPath),
    );

    const ordersQ = query(collection(db, 'orders'), where('userId', '==', uid), limit(50));
    const unsubOrders = onSnapshot(
      ordersQ,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Order);
        rows.sort((a, b) => {
          const am = typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
            ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
          const bm = typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
            ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
          return bm - am;
        });
        setMyOrders(rows);
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'orders'),
    );

    const unsubWishlist = onSnapshot(
      query(collection(db, `users/${uid}/wishlist`), limit(60)),
      (snap) => setWishlistIds(snap.docs.map((d) => d.id)),
      (err) => console.warn('Wishlist read error:', err),
    );

    const unsubAddresses = onSnapshot(
      query(collection(db, `users/${uid}/addresses`), limit(20)),
      (snap) => setSavedAddresses(snap.docs.map((d) => d.data() as SavedAddress)),
      (err) => console.warn('Addresses read error:', err),
    );

    const unsubMyReturns = onSnapshot(
      query(collection(db, 'returnRequests'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as ReturnRequest);
        rows.sort((a, b) => {
          const am = typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
            ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
          const bm = typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
            ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
          return bm - am;
        });
        setMyReturnRequests(rows);
      },
      (err) => console.warn('My returns read error:', err),
    );

    return () => {
      unsubCart();
      unsubOrders();
      unsubWishlist();
      unsubAddresses();
      unsubMyReturns();
    };
  }, [authReady, uid]);

  const refreshPersonalVouchers = useCallback(async () => {
    if (!uid) {
      setPersonalVouchers([]);
      return;
    }
    try {
      const resp = await fetch(`/api/features/redemptions/${encodeURIComponent(uid)}`);
      if (!resp.ok) return;
      const data = (await resp.json()) as { personalVouchers?: Voucher[] };
      if (Array.isArray(data.personalVouchers)) {
        setPersonalVouchers(data.personalVouchers);
      }
    } catch {
      // ignore transient network errors
    }
  }, [uid]);

  useEffect(() => {
    void refreshPersonalVouchers();
  }, [refreshPersonalVouchers]);

  // Firestore real-time history listener for active persisted chat room (cust_*)
  useEffect(() => {
    if (!uid || !activeChatRoom || !activeChatRoom.startsWith('cust_')) return;
    if (!isAdmin && activeChatRoom !== `cust_${uid}`) return;
    const unsub = onSnapshot(
      query(collection(db, 'chatRooms', activeChatRoom, 'messages'), limit(80)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as ChatMessage);
        if (rows.length > 0) {
          setChatMessages((prev) => mergeChatMessages(prev, rows, activeChatRoom));
        }
      },
      (err) => console.warn('Chat room messages listener error:', err),
    );
    return () => unsub();
  }, [uid, isAdmin, activeChatRoom]);

  // Admin-only real-time streams
  useEffect(() => {
    if (!authReady || !isAdmin || !uid) {
      setAdminProducts([]);
      setAdminVouchers([]);
      setAdminOrders([]);
      setGuestOrders([]);
      setAdminReviews([]);
      setAdminMembers([]);
      setReturnRequests([]);
      setServerReturnRequests([]);
      setInventoryLogs([]);
      setAuditLogs([]);
      setAdminExpenses([]);
      setOrderInternalMetaMap({});
      setCustomerInternalNotesMap({});
      setStoredChatRooms([]);
      setUniformRequests([]);
      setRestockAlerts([]);
      setCustomerNotifications([]);
      setNotifyServiceConfig(null);
      setStoredQuickReplies(null);
      return;
    }

    void refreshGuestOrders();
    void refreshAdminOpsData();

    const u1 = onSnapshot(
      query(collection(db, 'products'), limit(100)),
      (s) => setAdminProducts(s.docs.map((d) => d.data() as Product)),
      (err) => logFirestoreError(err, OperationType.LIST, 'products'),
    );
    const u2 = onSnapshot(
      query(collection(db, 'vouchers'), limit(60)),
      (s) => setAdminVouchers(s.docs.map((d) => d.data() as Voucher)),
      (err) => logFirestoreError(err, OperationType.LIST, 'vouchers'),
    );
    const u3 = onSnapshot(
      query(collection(db, 'orders'), limit(150)),
      (s) => {
        const rows = s.docs.map((d) => d.data() as Order);
        rows.sort((a, b) => {
          const am = typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
            ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
          const bm = typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
            ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
          return bm - am;
        });
        const nextIds = new Set(rows.map((r) => r.id));
        if (adminOrderIdsRef.current !== null) {
          let added = 0;
          for (const r of rows) {
            if (!adminOrderIdsRef.current.has(r.id)) added += 1;
          }
          if (added > 0) {
            setUnreadOrdersCount((c) => c + added);
            if (soundEnabledRef.current) playNewOrderChime();
          }
        }
        adminOrderIdsRef.current = nextIds;
        setAdminOrders(rows);
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'orders'),
    );
    const u4 = onSnapshot(
      query(collection(db, 'reviews'), limit(150)),
      (s) => setAdminReviews(s.docs.map((d) => d.data() as Review)),
      (err) => logFirestoreError(err, OperationType.LIST, 'reviews'),
    );
    const u5 = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (s) => setAdminMembers(s.docs.map((d) => d.data() as AdminMember)),
      (err) => logFirestoreError(err, OperationType.LIST, 'admins'),
    );
    const u6 = onSnapshot(
      query(collection(db, 'returnRequests'), limit(100)),
      (s) => {
        const rows = s.docs.map((d) => d.data() as ReturnRequest);
        rows.sort((a, b) => {
          const am = typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
            ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
          const bm = typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
            ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
          return bm - am;
        });
        setReturnRequests(rows);
      },
      (err) => console.warn('Return requests read error:', err),
    );
    const u7 = onSnapshot(
      query(collection(db, 'inventoryLogs'), orderBy('createdAt', 'desc'), limit(120)),
      (s) => {
        const rows = s.docs.map((d) => d.data() as InventoryLog);
        rows.sort((a, b) => {
          const am = typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
            ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
          const bm = typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
            ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
          return bm - am;
        });
        setInventoryLogs(rows);
      },
      (err) => console.warn('Inventory logs read error:', err),
    );
    const u8 = onSnapshot(
      query(collection(db, 'chatRooms'), limit(60)),
      (s) => {
        const rows = s.docs.map((d) => d.data() as StoredChatRoom);
        rows.sort((a, b) => b.lastTimestamp - a.lastTimestamp);
        setStoredChatRooms(rows);
      },
      (err) => console.warn('Chat rooms read error:', err),
    );
    let u9: (() => void) | null = null;
    if (canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'audit', adminAllowedSections)) {
      u9 = onSnapshot(
        query(collection(db, 'auditLogs'), limit(150)),
        (s) => {
          const rows = s.docs.map((d) => d.data() as AuditLog);
          rows.sort((a, b) => {
            const am = typeof a.createdAt === 'object' && a.createdAt && 'toMillis' in a.createdAt
              ? (a.createdAt as { toMillis: () => number }).toMillis() : 0;
            const bm = typeof b.createdAt === 'object' && b.createdAt && 'toMillis' in b.createdAt
              ? (b.createdAt as { toMillis: () => number }).toMillis() : 0;
            return bm - am;
          });
          setAuditLogs(rows);
        },
        (err) => console.warn('Audit logs read error:', err),
      );
    } else {
      setAuditLogs([]);
    }

    const u10 = onSnapshot(
      doc(db, 'settings', 'quickReplies'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: unknown };
          setStoredQuickReplies(sanitizeQuickReplies(data.items));
        } else {
          setStoredQuickReplies(null);
        }
      },
      (err) => console.warn('Quick replies read error:', err),
    );

    let u11: (() => void) | null = null;
    if (canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'analytics', adminAllowedSections)) {
      u11 = onSnapshot(
        query(collection(db, 'adminExpenses'), limit(150)),
        (s) => {
          const rows = s.docs.map((d) => d.data() as AdminExpense);
          rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          setAdminExpenses(rows);
        },
        (err) => console.warn('Admin expenses read error:', err),
      );
    } else {
      setAdminExpenses([]);
    }

    const u12 = onSnapshot(
      query(collection(db, 'orderInternalMeta'), limit(200)),
      (s) => {
        const next: Record<string, OrderInternalMeta> = {};
        for (const d of s.docs) {
          const row = d.data() as OrderInternalMeta;
          next[row.orderId || d.id] = row;
        }
        setOrderInternalMetaMap(next);
      },
      (err) => console.warn('Order internal meta read error:', err),
    );

    const u13 = onSnapshot(
      query(collection(db, 'customerInternalNotes'), limit(200)),
      (s) => {
        const next: Record<string, CustomerInternalNote> = {};
        for (const d of s.docs) {
          const row = d.data() as CustomerInternalNote;
          next[row.phoneKey || d.id] = row;
        }
        setCustomerInternalNotesMap(next);
      },
      (err) => console.warn('Customer internal notes read error:', err),
    );

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
      u7();
      u8();
      u9?.();
      u10();
      u11?.();
      u12();
      u13();
    };
  }, [authReady, isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, uid, refreshGuestOrders, refreshAdminOpsData]);

  // Auto-hydrate HR workforce & KOL accounts from Firestore after rebuilds for Owner, Manager, and KOL Staff
  useEffect(() => {
    if (!authReady || !adminRoleChecked || !isAdmin || !user?.emailVerified) return;
    const isOwnerOrBoot = isBootstrapAdmin || adminRoleTitle === 'owner';
    const isMgrOrOwner = isOwnerOrBoot || adminRoleTitle === 'manager';
    const canKol = canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'kol', adminAllowedSections);
    if (!isMgrOrOwner && !canKol) return;

    const bridgeKey = `${user.uid}:${adminRoleTitle}:${isMgrOrOwner ? 'hr' : ''}:${canKol ? 'kol' : ''}`;
    const now = Date.now();
    if (lastCloudBridgeKeyRef.current === bridgeKey && now - lastCloudBridgeAtRef.current < 15_000) {
      return;
    }
    lastCloudBridgeKeyRef.current = bridgeKey;
    lastCloudBridgeAtRef.current = now;

    let cancelled = false;
    void (async () => {
      try {
        const headers = await getAdminAuthHeaders();
        if (cancelled) return;
        const tasks: Array<Promise<unknown>> = [];
        if (isMgrOrOwner) {
          const callerRole = isOwnerOrBoot ? 'owner' : 'manager';
          tasks.push(
            syncHrEmployeesCloudBridge({
              headers,
              isOwner: isOwnerOrBoot,
              isManagerOrOwner: true,
              callerRole,
            }),
            syncHrWorkforceDataCloudBridge({
              headers,
              isManagerOrOwner: true,
            }),
          );
        }
        if (canKol) {
          tasks.push(
            syncAffiliatesCloudBridge({
              headers,
              canAccessKol: true,
            }),
          );
        }
        await Promise.allSettled(tasks);
      } catch {
        // non-fatal background cloud hydration
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    adminRoleChecked,
    isAdmin,
    user,
    isBootstrapAdmin,
    adminRoleTitle,
    adminAllowedSections,
    getAdminAuthHeaders,
  ]);

  // Persist guest cart & wishlist locally
  useEffect(() => {
    if (!uid) {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cart));
    }
  }, [cart, uid]);

  useEffect(() => {
    if (!uid) {
      localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(wishlistIds));
    }
  }, [wishlistIds, uid]);

  useEffect(() => {
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(recentlyViewedIds));
  }, [recentlyViewedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(RESTOCK_SUBS_KEY, JSON.stringify(restockSubscribedKeys));
    } catch {
      // ignore storage error
    }
  }, [restockSubscribedKeys]);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const exists = wishlistIds.includes(productId);
      if (!user || isDemoMode) {
        setWishlistIds((prev) =>
          exists ? prev.filter((id) => id !== productId) : [productId, ...prev.slice(0, 39)],
        );
        if (isDemoMode) {
          notifyDemoSimulated();
        } else {
          notify(exists ? 'Đã bỏ khỏi danh sách yêu thích.' : 'Đã lưu vào Yêu thích.', 'info');
        }
        return;
      }
      const path = `users/${user.uid}/wishlist/${productId}`;
      try {
        if (exists) {
          await deleteDoc(doc(db, path));
          notify('Đã bỏ khỏi danh sách yêu thích.', 'info');
        } else {
          await setDoc(doc(db, path), {
            productId,
            addedAt: serverTimestamp(),
          });
          notify('Đã lưu vào Yêu thích.', 'success');
        }
      } catch (err) {
        logFirestoreError(err, exists ? OperationType.DELETE : OperationType.CREATE, path);
        notify(formatFirestoreUserError(err, 'Không thể cập nhật danh sách yêu thích.'), 'error');
      }
    },
    [wishlistIds, user, notify],
  );

  const markProductViewed = useCallback((productId: string) => {
    setRecentlyViewedIds((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 8));
  }, []);

  const saveFlashSale = useCallback(
    async (settings: Omit<FlashSaleSettings, 'id' | 'updatedAt'>) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'vouchers', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền chỉnh cấu hình Flash Sale.', 'error');
        return;
      }
      const payload = {
        id: 'store',
        enabled: settings.enabled,
        title: settings.title.trim().slice(0, 120),
        voucherCode: settings.voucherCode.trim().toUpperCase().slice(0, 32),
        discountLabel: settings.discountLabel.trim().slice(0, 40),
        endsAt: settings.endsAt.trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      };
      try {
        try {
          await setDoc(doc(db, 'settings', 'store'), payload);
        } catch (firstErr) {
          if (isFirestorePermissionError(firstErr) && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(doc(db, 'settings', 'store'), payload);
          } else {
            throw firstErr;
          }
        }
        emitWs('flashsale:updated', { enabled: settings.enabled, title: settings.title });
        await writeAuditLog('flashsale.update', 'settings', 'store', `${settings.enabled ? 'Bật' : 'Tắt'} Flash Sale: ${settings.title}`);
        notify('Đã cập nhật cấu hình Flash Sale.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, 'settings/store');
        notify(formatFirestoreUserError(err, 'Không thể cập nhật cấu hình Flash Sale.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, emitWs, writeAuditLog, notify],
  );

  const saveShopInfo = useCallback(
    async (next: Omit<ShopInfo, 'id' | 'updatedAt'>) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'shop', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền sửa thông tin shop.', 'error');
        return;
      }
      const sanitized = mergeShopInfo({ ...next, id: 'shop' });
      if (
        !sanitized.enableVietQR &&
        !sanitized.enableSecondaryBank &&
        !sanitized.enableCard &&
        !sanitized.enableCOD
      ) {
        throw new Error('Cần bật ít nhất một phương thức thanh toán.');
      }
      const basePayload = {
        id: 'shop' as const,
        brandName: sanitized.brandName.trim(),
        tagline: sanitized.tagline.trim(),
        description: sanitized.description.trim(),
        heroBadge: sanitized.heroBadge.trim(),
        hotline: sanitized.hotline.trim(),
        email: sanitized.email.trim(),
        address: sanitized.address.trim(),
        workingHours: sanitized.workingHours.trim(),
        zaloPhone: sanitized.zaloPhone.trim(),
        facebookUrl: sanitized.facebookUrl.trim(),
        instagramUrl: sanitized.instagramUrl.trim(),
        tiktokUrl: sanitized.tiktokUrl.trim(),
        bankName: sanitized.bankName.trim(),
        bankCode: sanitized.bankCode.trim(),
        accountNumber: sanitized.accountNumber.trim(),
        accountName: sanitized.accountName.trim(),
        transferPrefix: sanitized.transferPrefix.trim() || 'SOI',
        enableVietQR: sanitized.enableVietQR,
        enableCard: sanitized.enableCard,
        enableCOD: sanitized.enableCOD,
        useLiveVietQR: sanitized.useLiveVietQR,
        paymentNote: sanitized.paymentNote.trim(),
        enableSecondaryBank: sanitized.enableSecondaryBank,
        secondaryBankLabel: sanitized.secondaryBankLabel.trim(),
        secondaryBankName: sanitized.secondaryBankName.trim(),
        secondaryBankCode: sanitized.secondaryBankCode.trim(),
        secondaryAccountNumber: sanitized.secondaryAccountNumber.trim(),
        secondaryAccountName: sanitized.secondaryAccountName.trim(),
        secondaryTransferPrefix: sanitized.secondaryTransferPrefix.trim() || 'SOI2',
        secondaryUseLiveVietQR: sanitized.secondaryUseLiveVietQR,
        secondaryPaymentNote: sanitized.secondaryPaymentNote.trim(),
        shippingFee: sanitized.shippingFee,
        freeShipThreshold: sanitized.freeShipThreshold,
        shippingNote: sanitized.shippingNote.trim(),
        enableCarrierShipping: sanitized.enableCarrierShipping,
        defaultCarrier: sanitized.defaultCarrier,
        enableOrderAlerts: sanitized.enableOrderAlerts,
        alertOnNewOrder: sanitized.alertOnNewOrder,
        alertOnPaymentConfirmed: sanitized.alertOnPaymentConfirmed,
        alertOnReturnRequest: sanitized.alertOnReturnRequest,
        telegramChatId: sanitized.telegramChatId.trim(),
        facebookPixelId: sanitized.facebookPixelId.trim(),
        tiktokPixelId: sanitized.tiktokPixelId.trim(),
        gaMeasurementId: (sanitized.gaMeasurementId || '').trim(),
        combo2DiscountPct: sanitized.combo2DiscountPct,
        combo3DiscountPct: sanitized.combo3DiscountPct,
        wholesale5DiscountPct: sanitized.wholesale5DiscountPct,
        wholesale10DiscountPct: sanitized.wholesale10DiscountPct,
        wholesale20DiscountPct: sanitized.wholesale20DiscountPct,
        enableAutoCustomerNotify: sanitized.enableAutoCustomerNotify,
        notifyViaEmail: sanitized.notifyViaEmail,
        notifyViaZaloZns: sanitized.notifyViaZaloZns,
        returnDays: sanitized.returnDays,
        returnPolicy: sanitized.returnPolicy.trim(),
        invoiceFooter: sanitized.invoiceFooter.trim(),
        defaultTheme: sanitized.defaultTheme || 'y2k',
        allowCustomerThemeSwitch: sanitized.allowCustomerThemeSwitch !== false,
        codDepositThreshold: sanitized.codDepositThreshold ?? 0,
        codDepositPct: sanitized.codDepositPct ?? 20,
      };
      const validationError = validateShopInfoPayload(basePayload);
      if (validationError) {
        throw new Error(validationError);
      }
      const payload = {
        ...basePayload,
        updatedAt: serverTimestamp(),
      };
      try {
        try {
          await setDoc(doc(db, 'settings', 'shop'), payload);
        } catch (firstErr) {
          if (isFirestorePermissionError(firstErr) && auth.currentUser) {
            await auth.currentUser.reload().catch(() => {});
            await auth.currentUser.getIdToken(true);
            await setDoc(doc(db, 'settings', 'shop'), payload);
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, 'settings/shop');
        if (isFirestorePermissionError(err)) {
          const curUser = auth.currentUser;
          if (!curUser) {
            throw new Error('Phiên đăng nhập Google chưa sẵn sàng. Vui lòng đăng nhập lại.');
          }
          let diag = '';
          try {
            const tokenResult = await curUser.getIdTokenResult(false);
            const claims = tokenResult.claims as Record<string, unknown>;
            const claimEmail = typeof claims.email === 'string' ? claims.email : 'missing';
            const claimVerified = String(claims.email_verified);
            const claimProvider = tokenResult.signInProvider || 'unknown';
            const claimAud = typeof claims.aud === 'string' ? claims.aud : 'unknown';
            const claimInfo = {
              email: claimEmail,
              email_verified: claimVerified,
              provider: claimProvider,
              aud: claimAud,
              uid: curUser.uid,
              payloadKeyCount: Object.keys(basePayload).length,
            };
            console.error('ShopInfo permission diagnostics:', JSON.stringify(claimInfo));
            diag = ` [email=${claimEmail}, verified=${claimVerified}, provider=${claimProvider}, aud=${claimAud}]`;
          } catch {
            diag = ` [uid=${curUser.uid}]`;
          }
          if (!curUser.emailVerified) {
            throw new Error(`Tài khoản ${curUser.email || ''} chưa xác minh email. Vui lòng đăng nhập lại bằng Google.${diag}`);
          }
          if ((curUser.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
            throw new Error(
              `Firestore vẫn từ chối quyền ghi settings/shop (${curUser.email}).${diag}`,
            );
          }
          throw new Error(
            `Tài khoản ${curUser.email || 'hiện tại'} (${adminRoleTitle}) chưa có quyền sửa thông tin shop.${diag}`,
          );
        }
        throw new Error(formatFirestoreUserError(err, 'Không thể lưu thông tin shop.'));
      }
      // Immediately refresh server-side RAM theme cache so next page load has Zero-FOUC
      try {
        const headers = await getAdminAuthHeaders();
        await fetch('/api/system/refresh-theme-cache', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ shopInfo: basePayload }),
        });
      } catch {
        // non-blocking cache refresh
      }
      emitWs('shop:updated', { brandName: payload.brandName });
      await writeAuditLog('shop.update', 'settings', 'shop', `Cập nhật thông tin shop (${payload.brandName})`);
      notify('Đã lưu và đồng bộ thông tin shop.', 'success');
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, getAdminAuthHeaders, emitWs, writeAuditLog, notify],
  );

  const quickReplies = useMemo(
    () => (storedQuickReplies !== null ? storedQuickReplies : buildDefaultQuickReplies(shopInfo)),
    [storedQuickReplies, shopInfo],
  );

  const saveQuickReplies = useCallback(
    async (items: QuickReplyTemplate[]) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'support', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền sửa mẫu tin nhắn nhanh.', 'error');
        return;
      }
      const clean = sanitizeQuickReplies(items);
      const payload = {
        id: 'quickReplies',
        items: clean,
        updatedAt: serverTimestamp(),
      };
      try {
        try {
          await setDoc(doc(db, 'settings', 'quickReplies'), payload);
        } catch (firstErr) {
          if (isFirestorePermissionError(firstErr) && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(doc(db, 'settings', 'quickReplies'), payload);
          } else {
            throw firstErr;
          }
        }
        await writeAuditLog('quickReplies.update', 'settings', 'quickReplies', `Cập nhật ${clean.length} mẫu tin nhắn nhanh`);
        notify(`Đã lưu ${clean.length} mẫu tin nhắn nhanh.`, 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, 'settings/quickReplies');
        notify(formatFirestoreUserError(err, 'Không thể lưu mẫu tin nhắn nhanh.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, writeAuditLog, notify],
  );

  const products = publicProducts;
  const vouchers = publicVouchers;
  const reviews = publicReviews;

  const loyaltyStatus = useMemo(
    () => computeLoyaltyStatus(user ? myOrders : [], profile?.bonusPoints || 0),
    [user, myOrders, profile?.bonusPoints],
  );

  const cartSubtotal = useMemo(() => cart.reduce((s, i) => s + i.price * i.quantity, 0), [cart]);

  const tierBenefits = useMemo(
    () => getTierBenefits(user ? loyaltyStatus.tier : 'Thành viên', cartSubtotal),
    [user, loyaltyStatus.tier, cartSubtotal],
  );

  const syncedVouchers = useMemo(() => {
    return vouchers.map((v) => {
      if (v.code.toUpperCase() === 'FREESHIP' && shopInfo.freeShipThreshold > 0) {
        const label =
          lang === 'en'
            ? `Free shipping over ${formatVND(shopInfo.freeShipThreshold, 'en')}`
            : `Freeship đơn từ ${formatVND(shopInfo.freeShipThreshold, 'vi')}`;
        return {
          ...v,
          title: label,
          minOrderAmount: shopInfo.freeShipThreshold,
          description: label,
        };
      }
      return v;
    });
  }, [vouchers, shopInfo.freeShipThreshold, lang]);

  const syncedAdminVouchers = useMemo(() => {
    return adminVouchers.map((v) => {
      if (v.code.toUpperCase() === 'FREESHIP' && shopInfo.freeShipThreshold > 0) {
        const label =
          lang === 'en'
            ? `Free shipping over ${formatVND(shopInfo.freeShipThreshold, 'en')}`
            : `Freeship đơn từ ${formatVND(shopInfo.freeShipThreshold, 'vi')}`;
        return {
          ...v,
          title: label,
          minOrderAmount: shopInfo.freeShipThreshold,
          description: label,
        };
      }
      return v;
    });
  }, [adminVouchers, shopInfo.freeShipThreshold, lang]);

  const allUsableVouchers = useMemo(() => {
    const byCode = new Map<string, Voucher>();
    const normalizeVoucher = (v: Voucher): Voucher => {
      if (v.code.toUpperCase() === 'FREESHIP' && shopInfo.freeShipThreshold > 0) {
        const label =
          lang === 'en'
            ? `Free shipping over ${formatVND(shopInfo.freeShipThreshold, 'en')}`
            : `Freeship đơn từ ${formatVND(shopInfo.freeShipThreshold, 'vi')}`;
        return {
          ...v,
          title: label,
          minOrderAmount: shopInfo.freeShipThreshold,
          description: label,
        };
      }
      return v;
    };
    for (const v of syncedVouchers) byCode.set(v.code.toUpperCase(), v);
    for (const pv of personalVouchers) byCode.set(pv.code.toUpperCase(), normalizeVoucher(pv));
    return Array.from(byCode.values());
  }, [syncedVouchers, personalVouchers, shopInfo.freeShipThreshold, lang]);

  const appliedVoucher = useMemo(() => {
    if (!appliedVoucherCode) return null;
    const upper = appliedVoucherCode.toUpperCase();
    return allUsableVouchers.find((v) => v.code.toUpperCase() === upper) || null;
  }, [appliedVoucherCode, allUsableVouchers]);

  const bestVoucher = useMemo<BestVoucherResult>(() => {
    if (cartSubtotal <= 0) return { voucher: null, discount: 0, shippingDiscount: 0, totalSavings: 0 };
    const effectiveShip =
      tierBenefits.qualifiesForFreeship || (shopInfo.freeShipThreshold > 0 && cartSubtotal >= shopInfo.freeShipThreshold)
        ? 0
        : shopInfo.shippingFee;
    return findBestVoucher(allUsableVouchers, cartSubtotal, Date.now(), effectiveShip);
  }, [cartSubtotal, allUsableVouchers, tierBenefits.qualifiesForFreeship, shopInfo.shippingFee, shopInfo.freeShipThreshold]);

  const applyVoucherCode = useCallback(
    (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) {
        return {
          ok: false,
          message: lang === 'en' ? 'Please enter a promo code.' : 'Vui lòng nhập mã giảm giá.',
        };
      }
      const match = allUsableVouchers.find((v) => v.code.toUpperCase() === normalized);
      const userUsageCount = myOrders.filter(
        (o) => o.status !== 'cancelled' && (o.voucherCode || '').toUpperCase() === normalized,
      ).length;
      const cartItemsCtx = cart.map((item) => {
        const prod = publicProducts.find((p) => p.id === item.productId);
        return { productId: item.productId, category: prod?.category };
      });
      const check = evaluateVoucher(
        match,
        cartSubtotal,
        Date.now(),
        shopInfo.shippingFee,
        {
          userUsageCount,
          cartItems: cartItemsCtx,
        },
        lang,
      );
      if (!check.valid) {
        return {
          ok: false,
          message: check.reason || (lang === 'en' ? 'Invalid promo code.' : 'Mã giảm giá không hợp lệ.'),
        };
      }
      setAppliedVoucherCode(normalized);
      return {
        ok: true,
        message: lang === 'en' ? `Applied code ${normalized}.` : `Đã áp dụng mã ${normalized}.`,
      };
    },
    [cartSubtotal, allUsableVouchers, shopInfo.shippingFee, myOrders, cart, publicProducts, lang],
  );

  const applyBestVoucher = useCallback(() => {
    if (!bestVoucher.voucher || bestVoucher.totalSavings <= 0) {
      return {
        ok: false,
        message:
          lang === 'en'
            ? 'No eligible voucher for this order yet.'
            : 'Hiện chưa có voucher phù hợp cho đơn hàng này.',
      };
    }
    setAppliedVoucherCode(bestVoucher.voucher.code.toUpperCase());
    return {
      ok: true,
      message:
        lang === 'en'
          ? `Best voucher applied: ${bestVoucher.voucher.code} (save ${formatVND(bestVoucher.totalSavings, 'en')}).`
          : `Đã tự động chọn mã lợi nhất: ${bestVoucher.voucher.code} (tiết kiệm ${formatVND(bestVoucher.totalSavings, 'vi')}).`,
    };
  }, [bestVoucher, lang]);

  const clearVoucher = useCallback(() => setAppliedVoucherCode(''), []);

  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      notify(
        lang === 'en'
          ? `Welcome, ${cred.user.displayName || cred.user.email}.`
          : `Xin chào, ${cred.user.displayName || cred.user.email}.`,
        'success',
      );
      return cred.user;
    } catch (err) {
      console.error('Sign in failed:', err);
      notify(
        lang === 'en'
          ? 'Google sign-in was not completed. Please try again.'
          : 'Đăng nhập Google chưa hoàn tất. Vui lòng thử lại.',
        'error',
      );
      return null;
    }
  }, [notify, lang]);

  const logout = useCallback(async () => {
    clearDriveAccessToken();
    clearWorkspaceAccessToken();
    await signOut(auth);
    setAppliedVoucherCode('');
    setPersonalVouchers([]);
    notify(lang === 'en' ? 'Signed out securely.' : 'Đã đăng xuất an toàn.', 'info');
  }, [notify, lang]);

  const saveUserProfile = useCallback(
    async (patch: { displayName: string; phone: string; address: string; birthDate?: string }) => {
      if (!user) throw new Error('Vui lòng đăng nhập.');
      const ref = doc(db, 'users', user.uid);
      const birthClean = typeof patch.birthDate === 'string' ? patch.birthDate.trim().slice(0, 16) : undefined;
      try {
        await updateDoc(ref, {
          displayName: patch.displayName.trim().slice(0, 80),
          phone: patch.phone.trim().slice(0, 20),
          address: patch.address.trim().slice(0, 260),
          ...(birthClean !== undefined ? { birthDate: birthClean, birthday: birthClean } : {}),
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                displayName: patch.displayName.trim().slice(0, 80),
                phone: patch.phone.trim().slice(0, 20),
                address: patch.address.trim().slice(0, 260),
                ...(birthClean !== undefined ? { birthDate: birthClean, birthday: birthClean } : {}),
              }
            : null,
        );
        notify('Đã cập nhật thông tin tài khoản.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        throw new Error(formatFirestoreUserError(err, 'Không thể lưu thông tin tài khoản.'));
      }
    },
    [user, notify],
  );

  const claimBirthdayGift = useCallback(
    async (birthDateOverride?: string): Promise<{ ok: boolean; message: string; voucher?: Voucher }> => {
      if (!user) {
        return { ok: false, message: 'Vui lòng đăng nhập Google để nhận quà sinh nhật.' };
      }
      const birthDate = (birthDateOverride || profile?.birthDate || '').trim();
      if (!birthDate) {
        return { ok: false, message: 'Vui lòng lưu ngày sinh trước khi nhận quà sinh nhật.' };
      }
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/features/birthday-gift', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          userId: user.uid,
          userEmail: user.email || '',
          birthDate,
          tier: loyaltyStatus.tier,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        voucher?: Voucher;
        alreadyClaimed?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.voucher) {
        return { ok: false, message: data.error || 'Chưa đến tháng sinh nhật hoặc chưa đủ điều kiện.' };
      }
      const year = new Date().getFullYear();
      updateDoc(doc(db, 'users', user.uid), {
        birthdayClaimedYear: year,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setProfile((prev) => (prev ? { ...prev, birthdayClaimedYear: year } : prev));
      await refreshPersonalVouchers();
      const msg = data.alreadyClaimed
        ? `Mã quà sinh nhật năm nay của bạn là ${data.voucher.code} (-${data.voucher.discountValue.toLocaleString('vi-VN')}₫).`
        : `Chúc mừng sinh nhật! Đã tặng mã ${data.voucher.code} (-${data.voucher.discountValue.toLocaleString('vi-VN')}₫) cho hạng ${loyaltyStatus.tier}.`;
      notify(msg, 'success');
      return { ok: true, message: msg, voucher: data.voucher };
    },
    [user, profile?.birthDate, loyaltyStatus.tier, refreshPersonalVouchers, notify],
  );

  const applyReferralCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; message: string }> => {
      if (!user || !profile) return { ok: false, message: 'Vui lòng đăng nhập Google trước.' };
      const code = rawCode.trim().toUpperCase();
      if (!/^SOI-REF-[A-Z0-9]{4,12}$/.test(code)) {
        return { ok: false, message: 'Mã giới thiệu chưa đúng định dạng (VD: SOI-REF-AB12CD).' };
      }
      if (code === profile.referralCode) {
        return { ok: false, message: 'Bạn không thể tự áp dụng mã của chính mình.' };
      }
      if (profile.referredBy) {
        return { ok: false, message: `Tài khoản đã áp dụng mã ${profile.referredBy}.` };
      }
      if (isDemoMode) {
        setProfile((prev) =>
          prev ? { ...prev, referredBy: code, bonusPoints: (prev.bonusPoints || 0) + 20 } : null,
        );
        notifyDemoSimulated();
        return {
          ok: true,
          message: lang === 'en' ? 'Demo Mode: referral simulated locally.' : 'Chế độ Demo: đã mô phỏng mã giới thiệu.',
        };
      }
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          referredBy: code,
          bonusPoints: increment(20),
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev ? { ...prev, referredBy: code, bonusPoints: (prev.bonusPoints || 0) + 20 } : null,
        );
        notify('Đã áp dụng mã giới thiệu (+20 điểm thưởng).', 'success');
        return { ok: true, message: 'Áp dụng thành công! Bạn nhận được +20 điểm thưởng.' };
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        return { ok: false, message: formatFirestoreUserError(err, 'Không thể áp dụng mã giới thiệu lúc này.') };
      }
    },
    [user, profile, notify],
  );

  const saveAddress = useCallback(
    async (addr: Omit<SavedAddress, 'updatedAt'>) => {
      if (!user) throw new Error('Vui lòng đăng nhập.');
      if (isDemoMode) {
        notifyDemoSimulated();
        return;
      }
      const addrId = addr.id || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        const batch = writeBatch(db);
        if (addr.isDefault) {
          for (const existing of savedAddresses) {
            if (existing.id !== addrId && existing.isDefault) {
              batch.update(doc(db, 'users', user.uid, 'addresses', existing.id), {
                isDefault: false,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        batch.set(doc(db, 'users', user.uid, 'addresses', addrId), {
          id: addrId,
          label: addr.label.trim().slice(0, 40) || 'Nhà riêng',
          recipientName: addr.recipientName.trim().slice(0, 80),
          phone: addr.phone.replace(/\s+/g, '').slice(0, 20),
          address: addr.address.trim().slice(0, 280),
          isDefault: addr.isDefault || savedAddresses.length === 0,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        notify('Đã lưu địa chỉ giao hàng.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `users/${user.uid}/addresses/${addrId}`);
        throw new Error(formatFirestoreUserError(err, 'Không thể lưu địa chỉ giao hàng.'));
      }
    },
    [user, savedAddresses, notify],
  );

  const deleteAddress = useCallback(
    async (addrId: string) => {
      if (!user) return;
      if (isDemoMode) {
        setSavedAddresses((prev) => prev.filter((a) => a.id !== addrId));
        notifyDemoSimulated();
        return;
      }
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'addresses', addrId));
        notify('Đã xóa địa chỉ.', 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `users/${user.uid}/addresses/${addrId}`);
        notify(formatFirestoreUserError(err, 'Không thể xóa địa chỉ lúc này.'), 'error');
      }
    },
    [user, notify, isDemoMode, notifyDemoSimulated],
  );

  const setDefaultAddress = useCallback(
    async (addrId: string) => {
      if (!user) return;
      if (isDemoMode) {
        setSavedAddresses((prev) => prev.map((a) => ({ ...a, isDefault: a.id === addrId })));
        notifyDemoSimulated();
        return;
      }
      try {
        const batch = writeBatch(db);
        for (const a of savedAddresses) {
          batch.update(doc(db, 'users', user.uid, 'addresses', a.id), {
            isDefault: a.id === addrId,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        notify('Đã đặt làm địa chỉ mặc định.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/addresses/${addrId}`);
        notify(formatFirestoreUserError(err, 'Không thể đặt địa chỉ mặc định.'), 'error');
      }
    },
    [user, savedAddresses, notify],
  );

  const addToCart = useCallback(
    async (product: Product, size: SizeOption, color: string, qty = 1, imageUrlOverride?: string) => {
      const id = slugifyCartItemId(product.id, size, color);
      const chosenImg = imageUrlOverride || product.imageUrl;
      const previousCart = cart;
      const existingItem = cart.find((i) => i.id === id);
      const nextQty = Math.min(200, (existingItem?.quantity || 0) + Math.max(1, qty));
      const optimisticCart: CartItem[] = existingItem
        ? cart.map((i) => (i.id === id ? { ...i, quantity: nextQty, imageUrl: chosenImg } : i))
        : [
            ...cart,
            {
              id,
              productId: product.id,
              name: product.name,
              price: product.price,
              imageUrl: chosenImg,
              size,
              color,
              quantity: nextQty,
            },
          ];

      // 0ms optimistic UI update
      setCart(optimisticCart);

      if (!user || isDemoMode) {
        if (isDemoMode) {
          notifyDemoSimulated();
        } else {
          trackStorePixelEvent(shopInfo, 'AddToCart', {
            value: product.price * Math.max(1, qty),
            contentName: product.name,
          });
          trackGa4AddToCart(shopInfo, product, { color, size, quantity: Math.max(1, qty) });
          notify(lang === 'en' ? 'Added to bag.' : 'Đã thêm vào giỏ hàng.', 'success', 2000);
        }
        return;
      }

      const now = Date.now();
      setCartUpdatedAt(now);
      setAbandonedDismissed(false);
      try { localStorage.setItem(CART_TS_KEY, String(now)); } catch { /* ignore */ }
      notify(lang === 'en' ? 'Added to bag.' : 'Đã thêm vào giỏ hàng.', 'success', 2000);

      const itemPath = `users/${user.uid}/cartItems/${id}`;
      try {
        if (existingItem) {
          await updateDoc(doc(db, itemPath), {
            quantity: nextQty,
            price: product.price,
            name: product.name.slice(0, 120),
            imageUrl: chosenImg,
            size,
            color: color.slice(0, 40),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, itemPath), {
            id,
            productId: product.id,
            name: product.name.slice(0, 120),
            price: product.price,
            imageUrl: chosenImg,
            size,
            color: color.slice(0, 40),
            quantity: nextQty,
            updatedAt: serverTimestamp(),
          });
        }
        trackStorePixelEvent(shopInfo, 'AddToCart', {
          value: product.price * Math.max(1, qty),
          contentName: product.name,
        });
        trackGa4AddToCart(shopInfo, product, { color, size, quantity: Math.max(1, qty) });
      } catch (err) {
        setCart(previousCart);
        logFirestoreError(err, OperationType.WRITE, itemPath);
        notify(
          formatFirestoreUserError(
            err,
            lang === 'en' ? 'Could not add item to bag.' : 'Không thể thêm sản phẩm vào giỏ hàng.',
          ),
          'error',
        );
      }
    },
    [cart, user, shopInfo, notify, lang, isDemoMode, notifyDemoSimulated],
  );

  const updateCartQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      const previousCart = cart;
      if (quantity <= 0) {
        setCart((prev) => prev.filter((i) => i.id !== itemId));
        if (!user || isDemoMode) {
          if (isDemoMode) notifyDemoSimulated();
          return;
        }
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'cartItems', itemId));
        } catch (err) {
          setCart(previousCart);
          logFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cartItems/${itemId}`);
          notify(formatFirestoreUserError(err, 'Không thể xóa sản phẩm khỏi giỏ.'), 'error');
        }
        return;
      }
      const clamped = Math.min(200, quantity);
      setCart((prev) => prev.map((i) => (i.id === itemId ? { ...i, quantity: clamped } : i)));
      if (!user || isDemoMode) {
        if (isDemoMode) notifyDemoSimulated();
        return;
      }
      try {
        await updateDoc(doc(db, 'users', user.uid, 'cartItems', itemId), {
          quantity: clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        setCart(previousCart);
        logFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/cartItems/${itemId}`);
        notify(formatFirestoreUserError(err, 'Không thể cập nhật số lượng giỏ hàng.'), 'error');
      }
    },
    [cart, user, notify, isDemoMode, notifyDemoSimulated],
  );

  const removeFromCart = useCallback(
    async (itemId: string) => {
      await updateCartQuantity(itemId, 0);
    },
    [updateCartQuantity],
  );

  const clearCart = useCallback(async () => {
    if (!user || isDemoMode) {
      setCart([]);
      if (!isDemoMode) {
        localStorage.removeItem(GUEST_CART_KEY);
      } else {
        notifyDemoSimulated();
      }
      return;
    }
    try {
      const batch = writeBatch(db);
      for (const item of cart) {
        batch.delete(doc(db, 'users', user.uid, 'cartItems', item.id));
      }
      await batch.commit();
    } catch (err) {
      logFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cartItems`);
      notify(formatFirestoreUserError(err, 'Không thể xóa giỏ hàng.'), 'error');
    }
  }, [user, cart, notify, isDemoMode, notifyDemoSimulated]);

  const createPaymentSession = useCallback(
    async (
      paymentMethod: PaymentMethod,
      orderCode: string,
      shipping?: { shippingCarrier?: ShippingCarrier; shippingProvince?: string; giftWrap?: boolean },
    ): Promise<PaymentSessionResponse> => {
      const useGiftWrap = shipping?.giftWrap ?? giftWrap;
      const resp = await fetch('/api/payments/create-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((i) => ({ productId: i.productId, price: i.price, quantity: i.quantity })),
          voucher: appliedVoucher,
          paymentMethod,
          orderCode,
          giftWrap: useGiftWrap,
          ...(user ? {
            memberTier: loyaltyStatus.tier,
            memberDiscountPct: tierBenefits.discountPct,
            memberFreeship: tierBenefits.qualifiesForFreeship,
          } : {}),
          ...(shipping?.shippingCarrier ? { shippingCarrier: shipping.shippingCarrier } : {}),
          ...(shipping?.shippingProvince ? { shippingProvince: shipping.shippingProvince } : {}),
        }),
      });
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Không thể tạo phiên thanh toán.');
      }
      return resp.json() as Promise<PaymentSessionResponse>;
    },
    [cart, appliedVoucher, giftWrap, user, loyaltyStatus.tier, tierBenefits],
  );

  const placeOrder = useCallback(
    async (input: {
      customerName: string;
      customerPhone: string;
      customerEmail?: string;
      shippingAddress: string;
      shippingCarrier?: ShippingCarrier;
      shippingProvince?: string;
      shippingDistrict?: string;
      note: string;
      paymentMethod: PaymentMethod;
      paymentRef?: string;
      paymentStatus?: PaymentStatus;
      sessionToken?: string;
      orderCode?: string;
      referralCode?: string;
      giftWrap?: boolean;
      giftMessage?: string;
      pointsUsed?: number;
      pointsDiscount?: number;
      codDepositRequired?: number;
    }): Promise<Order> => {
      if (cart.length === 0) {
        throw new Error('Giỏ hàng đang trống.');
      }

      const rawAttribution = captureSessionAttribution();
      const attribution: OrderAttribution = {
        utmSource: sanitizeAttributionField(rawAttribution.utmSource) || 'direct',
        utmMedium: sanitizeAttributionField(rawAttribution.utmMedium) || 'none',
        utmCampaign: sanitizeAttributionField(rawAttribution.utmCampaign, 80),
        referrer: sanitizeAttributionField(rawAttribution.referrer),
      };

      const carrier = normalizeCarrier(input.shippingCarrier || shopInfo.defaultCarrier);
      const shippingProvince = (input.shippingProvince || 'TP. Hồ Chí Minh').trim().slice(0, 80);
      const shippingDistrict = (input.shippingDistrict || '').trim().slice(0, 80);
      const useGiftWrap = input.giftWrap ?? giftWrap;
      const cleanGiftMsg = useGiftWrap
        ? (input.giftMessage ?? giftMessage).trim().slice(0, 200)
        : '';
      const resolveCostPrice = (productId: string) => {
        const p = publicProducts.find((item) => item.id === productId);
        return typeof p?.costPrice === 'number' && p.costPrice > 0 ? Math.round(p.costPrice) : undefined;
      };

      if (isDemoMode) {
        const simTotals = calculateOrderTotals(cart, appliedVoucher, Date.now(), {
          shippingFee: shopInfo.shippingFee,
          freeShipThreshold: shopInfo.freeShipThreshold,
          combo2DiscountPct: shopInfo.combo2DiscountPct,
          combo3DiscountPct: shopInfo.combo3DiscountPct,
          wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
          wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
          wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
          giftWrap: useGiftWrap,
        });
        const simOrderCode = `SOI-DEMO-${Math.floor(1000 + Math.random() * 9000)}`;
        const simOrder: Order = {
          id: `demo-ord-${Date.now()}`,
          orderCode: simOrderCode,
          userId: user?.uid || 'demo-guest',
          customerName: input.customerName.trim().slice(0, 80) || 'Demo Buyer',
          customerEmail: input.customerEmail?.trim() || 'demo@soistore.id.vn',
          customerPhone: input.customerPhone.replace(/\s+/g, '').slice(0, 20) || '0900000088',
          shippingAddress: input.shippingAddress.trim().slice(0, 280),
          note: input.note.trim().slice(0, 300),
          items: cart.slice(0, 20).map((i) => ({
            productId: i.productId,
            name: i.name.slice(0, 120),
            price: i.price,
            imageUrl: i.imageUrl,
            size: i.size,
            color: i.color.slice(0, 40),
            quantity: i.quantity,
          })),
          subtotal: simTotals.subtotal,
          comboDiscount: simTotals.comboDiscount,
          wholesaleDiscount: simTotals.wholesaleDiscount,
          discount: simTotals.discount,
          shippingFee: simTotals.shippingFee,
          giftWrap: useGiftWrap,
          giftFee: simTotals.giftFee,
          total: simTotals.total,
          voucherCode: appliedVoucher && !simTotals.voucherError ? appliedVoucher.code : '',
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentMethod === 'cod' ? 'unpaid' : 'paid',
          paymentRef: input.paymentMethod === 'cod' ? '' : `SOI-DEMO-PAY`,
          status: 'pending',
          trackingNote:
            lang === 'en'
              ? 'Demo Mode: order simulated locally.'
              : 'Chế độ Demo: đơn hàng được mô phỏng cục bộ.',
          isGuest: !user,
          shippingCarrier: carrier,
          shippingProvince,
          ...(shippingDistrict ? { shippingDistrict } : {}),
          attribution,
        };
        setMyOrders((prev) => [simOrder, ...prev]);
        setCart([]);
        setAppliedVoucherCode('');
        setGiftWrapState(false);
        setGiftMessageState('');
        notifyDemoSimulated(simOrderCode);
        return simOrder;
      }

      // Guest Checkout (no Google sign-in required)
      if (!user || !user.emailVerified) {
        const resp = await fetch('/api/orders/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: input.customerName,
            customerPhone: input.customerPhone,
            ...(input.customerEmail ? { customerEmail: input.customerEmail.trim().slice(0, 160) } : {}),
            shippingAddress: input.shippingAddress,
            shippingCarrier: carrier,
            shippingProvince,
            shippingDistrict,
            note: input.note,
            items: cart.slice(0, 20).map((i) => {
              const unitCost = resolveCostPrice(i.productId);
              return {
                productId: i.productId,
                name: i.name.slice(0, 120),
                price: i.price,
                ...(unitCost !== undefined ? { costPrice: unitCost } : {}),
                imageUrl: i.imageUrl,
                size: i.size,
                color: i.color.slice(0, 40),
                quantity: i.quantity,
              };
            }),
            voucher: appliedVoucher,
            referralCode: input.referralCode,
            paymentMethod: input.paymentMethod,
            paymentRef: input.paymentRef,
            sessionToken: input.sessionToken,
            orderCode: input.orderCode,
            giftWrap: useGiftWrap,
            ...(cleanGiftMsg ? { giftMessage: cleanGiftMsg } : {}),
            attribution,
          }),
        });
        const payload = (await resp.json().catch(() => ({}))) as { order?: Order; error?: string };
        if (!resp.ok || !payload.order) {
          throw new Error(payload.error || 'Không thể tạo đơn hàng.');
        }
        await clearCart();
        setAppliedVoucherCode('');
        setGiftWrapState(false);
        setGiftMessageState('');
        trackStorePixelEvent(shopInfo, 'Purchase', {
          value: payload.order.total,
          orderCode: payload.order.orderCode,
          contentName: summarizeOrderItems(payload.order.items),
        });
        trackGa4Purchase(shopInfo, payload.order);
        notify(`Đặt hàng ${payload.order.orderCode} thành công!`, 'success');
        return payload.order;
      }

      const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const orderCode = input.orderCode || generateOrderCode();
      const rawSubtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
      let shippingFeeOverride: number | undefined;
      if (shopInfo.enableCarrierShipping) {
        const quote = calculateCarrierShippingQuote({
          subtotal: rawSubtotal,
          carrier,
          province: shippingProvince,
          baseShippingFee: shopInfo.shippingFee,
          freeShipThreshold: shopInfo.freeShipThreshold,
          voucher: appliedVoucher,
        });
        shippingFeeOverride = quote.rawFee;
      }
      const totals = calculateOrderTotals(cart, appliedVoucher, Date.now(), {
        shippingFee: shopInfo.shippingFee,
        ...(shippingFeeOverride !== undefined ? { shippingFeeOverride } : {}),
        freeShipThreshold: shopInfo.freeShipThreshold,
        combo2DiscountPct: shopInfo.combo2DiscountPct,
        combo3DiscountPct: shopInfo.combo3DiscountPct,
        wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
        wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
        wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
        memberTier: loyaltyStatus.tier,
        memberDiscountPct: tierBenefits.discountPct,
        memberFreeship: tierBenefits.qualifiesForFreeship,
        giftWrap: useGiftWrap,
      });
      const cleanRef = (input.referralCode || '').trim().toUpperCase().slice(0, 32);
      const waybillCode = shopInfo.enableCarrierShipping ? generateWaybillCode(carrier, orderCode) : '';
      const formattedAddress = shippingDistrict
        ? `${input.shippingAddress.trim().slice(0, 180)} (${shippingDistrict}, ${shippingProvince})`.slice(0, 280)
        : input.shippingAddress.trim().slice(0, 280);

      const safePointsUsed = Math.max(
        0,
        Math.min(loyaltyStatus.points || 0, Math.round(Number(input.pointsUsed) || 0)),
      );
      const maxPointsDiscount = Math.min(totals.total, Math.round(totals.subtotal * 0.3));
      const safePointsDiscount = Math.max(
        0,
        Math.min(maxPointsDiscount, safePointsUsed * 1000, Math.round(Number(input.pointsDiscount) || 0)),
      );
      const finalTotal = Math.max(0, totals.total - safePointsDiscount);
      const safeCodDeposit =
        input.paymentMethod === 'cod' && (input.codDepositRequired || 0) > 0
          ? Math.min(finalTotal, Math.round(Number(input.codDepositRequired) || 0))
          : 0;

      const orderData: Order = {
        id: orderId,
        orderCode,
        userId: user.uid,
        customerName: input.customerName.trim().slice(0, 80),
        customerEmail: (input.customerEmail?.trim() || user.email || 'guest@soistore.vn').slice(0, 160),
        customerPhone: input.customerPhone.replace(/\s+/g, '').slice(0, 20),
        shippingAddress: formattedAddress,
        note: input.note.trim().slice(0, 300),
        items: cart.slice(0, 20).map((i) => {
          const unitCost = resolveCostPrice(i.productId);
          return {
            productId: i.productId,
            name: i.name.slice(0, 120),
            price: i.price,
            ...(unitCost !== undefined ? { costPrice: unitCost } : {}),
            imageUrl: i.imageUrl,
            size: i.size,
            color: i.color.slice(0, 40),
            quantity: i.quantity,
          };
        }),
        subtotal: totals.subtotal,
        comboDiscount: totals.comboDiscount,
        wholesaleDiscount: totals.wholesaleDiscount,
        ...(loyaltyStatus.tier ? { memberTier: loyaltyStatus.tier } : {}),
        ...(totals.memberDiscount > 0 ? { memberDiscount: totals.memberDiscount } : {}),
        ...(safePointsUsed > 0 ? { pointsUsed: safePointsUsed } : {}),
        ...(safePointsDiscount > 0 ? { pointsDiscount: safePointsDiscount } : {}),
        ...(safeCodDeposit > 0 ? { codDepositRequired: safeCodDeposit } : {}),
        discount: totals.discount,
        shippingFee: totals.shippingFee,
        giftWrap: useGiftWrap,
        giftFee: totals.giftFee,
        ...(cleanGiftMsg ? { giftMessage: cleanGiftMsg } : {}),
        total: finalTotal,
        voucherCode: appliedVoucher && !totals.voucherError ? appliedVoucher.code : '',
        ...(cleanRef ? { referralCode: cleanRef } : {}),
        paymentMethod: input.paymentMethod,
        paymentStatus: 'unpaid',
        paymentRef:
          input.paymentMethod === 'cod'
            ? ''
            : /^SOI-PAY-[A-Z0-9]+$/.test((input.paymentRef || '').trim())
              ? (input.paymentRef || '').trim().slice(0, 80)
              : `SOI-PAY-${orderCode.replace(/[^A-Z0-9]/g, '')}`,
        status: 'pending',
        trackingNote: (
          input.paymentMethod === 'cod'
            ? `Thanh toán khi nhận hàng (COD)${safeCodDeposit > 0 ? ` · Cần cọc ${safeCodDeposit.toLocaleString('vi-VN')}₫` : ''}${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`
            : `Chờ đối soát chuyển khoản trực tuyến${waybillCode ? ` · Mã vận đơn ${waybillCode}` : ''}`
        ).slice(0, 200),
        isGuest: false,
        shippingCarrier: carrier,
        shippingProvince,
        ...(shippingDistrict ? { shippingDistrict } : {}),
        ...(waybillCode ? { waybillCode } : {}),
        attribution,
      };

      const phoneHash = await computePhoneLookupHash(orderData.customerPhone);
      const trackerDoc = phoneHash
        ? {
            orderId: orderData.id,
            orderCode: orderData.orderCode,
            userId: orderData.userId,
            phoneHash,
            maskedName: maskCustomerName(orderData.customerName),
            maskedPhone: maskPhoneTail(orderData.customerPhone),
            itemSummary: summarizeOrderItems(orderData.items),
            total: orderData.total,
            paymentMethod: orderData.paymentMethod,
            paymentStatus: orderData.paymentStatus,
            status: orderData.status,
            trackingNote: orderData.trackingNote.slice(0, 200),
            shippingCarrier: carrier,
            ...(waybillCode ? { waybillCode } : {}),
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        : null;

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'orders', orderId), {
          ...orderData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (trackerDoc) {
          batch.set(doc(db, 'orderCodeIndex', orderCode), trackerDoc);
          batch.set(doc(db, 'phoneOrderIndex', phoneHash, 'entries', orderId), trackerDoc);
        }
        await batch.commit();
        await clearCart();
        setAppliedVoucherCode('');
        setGiftWrapState(false);
        setGiftMessageState('');
        emitWs('order:created', { orderCode, total: orderData.total });
        if (cleanRef) {
          fetch('/api/features/affiliates/conversion', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: cleanRef,
              orderCode: orderData.orderCode,
              orderTotal: orderData.total,
              status: 'pending',
              paymentStatus: orderData.paymentStatus,
              customerPhone: orderData.customerPhone,
              customerEmail: orderData.customerEmail,
            }),
          }).catch(() => {});
        }
        const notifyIdToken = await user.getIdToken().catch(() => '');
        fetch('/api/notifications/order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(notifyIdToken ? { Authorization: `Bearer ${notifyIdToken}` } : {}),
          },
          body: JSON.stringify({
            kind: 'new_order',
            orderId,
            orderCode: orderData.orderCode,
            customerName: orderData.customerName,
            customerPhone: orderData.customerPhone,
            customerEmail: orderData.customerEmail,
            shippingAddress: orderData.shippingAddress,
            itemsSummary: summarizeOrderItems(orderData.items),
            total: orderData.total,
            paymentMethod: orderData.paymentMethod,
            paymentStatus: orderData.paymentStatus,
            carrier,
            attributionLabel: formatAttributionLabel(attribution),
          }),
        }).catch(() => {});
        if (shopInfo.enableAutoCustomerNotify) {
          fetch('/api/notifications/customer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'order_confirmed',
              recipientPhone: orderData.customerPhone,
              recipientEmail: orderData.customerEmail,
              recipientName: orderData.customerName,
              orderCode: orderData.orderCode,
              waybillCode: orderData.waybillCode,
              total: orderData.total,
              shippingAddress: orderData.shippingAddress,
              paymentMethodLabel: formatPaymentMethodLabel(orderData.paymentMethod),
              items: orderData.items.map((it) => ({
                name: it.name,
                color: it.color,
                size: it.size,
                quantity: it.quantity,
                price: it.price,
              })),
            }),
          }).catch(() => {});
        }
        trackStorePixelEvent(shopInfo, 'Purchase', {
          value: orderData.total,
          orderCode: orderData.orderCode,
          contentName: summarizeOrderItems(orderData.items),
        });
        trackGa4Purchase(shopInfo, orderData);
        notify(`Đặt hàng ${orderCode} thành công!`, 'success');
        return orderData;
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
        throw new Error(formatFirestoreUserError(err, 'Không thể tạo đơn hàng lúc này.'));
      }
    },
    [user, cart, appliedVoucher, shopInfo, publicProducts, giftWrap, giftMessage, loyaltyStatus.tier, tierBenefits, clearCart, emitWs, notify],
  );

  const checkCodRisk = useCallback(
    async (phone: string, paymentMethod: PaymentMethod) => {
      const cleanPhone = normalizePhoneForLookup(phone);
      if (cleanPhone.length < 8) {
        return {
          level: 'low' as const,
          openCodOrdersCount: 0,
          cancelledOrders: 0,
          requiresConfirmation: false,
          reasons: [],
        };
      }
      try {
        const resp = await fetch('/api/orders/cod-risk-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customerPhone: cleanPhone, paymentMethod }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as Pick<
            CodRiskAssessment,
            'level' | 'openCodOrdersCount' | 'cancelledOrders' | 'requiresConfirmation' | 'reasons'
          >;
          // Also combine with signed-in customer's local myOrders history if logged in
          const localMatch = myOrders.filter((o) => normalizePhoneForLookup(o.customerPhone) === cleanPhone);
          const localOpenCod = localMatch.filter(
            (o) => o.paymentMethod === 'cod' && (o.status === 'pending' || o.status === 'confirmed' || o.status === 'shipping'),
          ).length;
          const localCancels = localMatch.filter((o) => o.status === 'cancelled').length;
          const totalOpenCod = data.openCodOrdersCount + localOpenCod;
          const totalCancels = data.cancelledOrders + localCancels;
          const level: CodRiskAssessment['level'] =
            totalCancels >= 2 || totalOpenCod >= 2
              ? 'high'
              : totalCancels >= 1 || (paymentMethod === 'cod' && totalOpenCod >= 1)
                ? 'medium'
                : data.level;
          const reasons = [...data.reasons];
          if (localOpenCod > 0 && reasons.length === 0) {
            reasons.push(`Bạn đang có ${localOpenCod} đơn COD chưa giao.`);
          }
          if (localCancels > 0 && reasons.length === 0) {
            reasons.push(`Tài khoản có ${localCancels} đơn đã hủy trước đây.`);
          }
          return {
            level,
            openCodOrdersCount: totalOpenCod,
            cancelledOrders: totalCancels,
            requiresConfirmation: paymentMethod === 'cod' && (level === 'high' || totalOpenCod >= 1),
            reasons,
          };
        }
      } catch {
        // fallback cleanly
      }
      return {
        level: 'low' as const,
        openCodOrdersCount: 0,
        cancelledOrders: 0,
        requiresConfirmation: false,
        reasons: [],
      };
    },
    [myOrders],
  );

  const submitUniformRequest = useCallback(
    async (input: {
      requestType?: 'uniform' | 'custom_print';
      productId?: string;
      productName: string;
      color: string;
      printPosition: UniformPrintPosition;
      sizeBreakdown: Record<SizeOption, number>;
      unitPrice: number;
      logoUrl?: string;
      customText?: string;
      customTextColor?: string;
      customPrintScale?: number;
      customerName: string;
      customerPhone: string;
      customerEmail?: string;
      organizationName?: string;
      note?: string;
    }): Promise<UniformRequest> => {
      const resp = await fetch('/api/uniform-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await resp.json().catch(() => ({}))) as { request?: UniformRequest; error?: string };
      if (!resp.ok || !data.request) {
        throw new Error(data.error || 'Không thể gửi yêu cầu đặt in / đồng phục.');
      }
      if (isAdminRef.current) {
        void refreshAdminOpsData();
      }
      notify(
        input.requestType === 'custom_print'
          ? `Đã gửi thiết kế áo in riêng ${data.request.requestCode}. Shop sẽ xác nhận sớm!`
          : `Đã gửi yêu cầu đồng phục ${data.request.requestCode}. Shop sẽ liên hệ báo giá sớm!`,
        'success',
      );
      return data.request;
    },
    [notify, refreshAdminOpsData],
  );

  const subscribeRestockAlert = useCallback(
    async (input: {
      productId: string;
      productName: string;
      color: string;
      size: SizeOption;
      customerPhone?: string;
      customerEmail?: string;
    }): Promise<{ alert: RestockAlert; duplicate?: boolean }> => {
      const resp = await fetch('/api/restock-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await resp.json().catch(() => ({}))) as { alert?: RestockAlert; duplicate?: boolean; error?: string };
      if (!resp.ok || !data.alert) {
        throw new Error(data.error || 'Không thể đăng ký nhắc có hàng lại.');
      }
      const key = `${input.productId}__${input.color}__${input.size}`;
      setRestockSubscribedKeys((prev) => (prev.includes(key) ? prev : [key, ...prev.slice(0, 29)]));
      if (isAdminRef.current) {
        void refreshAdminOpsData();
      }
      notify(
        data.duplicate
          ? 'Bạn đã đăng ký nhận thông báo cho mẫu này trước đó rồi.'
          : 'Đã lưu đăng ký! Shop sẽ báo ngay khi size này có hàng trở lại.',
        'success',
      );
      return { alert: data.alert, duplicate: data.duplicate };
    },
    [notify, refreshAdminOpsData],
  );

  const syncedTrackerIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const pool = isAdmin ? adminOrders : myOrders;
    const pendingSync = pool.filter((o) => !syncedTrackerIdsRef.current.has(o.id)).slice(0, 8);
    if (pendingSync.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const order of pendingSync) {
        if (cancelled) break;
        syncedTrackerIdsRef.current.add(order.id);
        try {
          const codeRef = doc(db, 'orderCodeIndex', order.orderCode);
          const existing = await getDoc(codeRef);
          if (existing.exists()) continue;
          const phoneHash = await computePhoneLookupHash(order.customerPhone);
          if (!phoneHash) continue;
          const payload = {
            orderId: order.id,
            orderCode: order.orderCode,
            userId: order.userId,
            phoneHash,
            maskedName: maskCustomerName(order.customerName),
            maskedPhone: maskPhoneTail(order.customerPhone),
            itemSummary: summarizeOrderItems(order.items),
            total: order.total,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            status: order.status,
            trackingNote: (order.trackingNote || '').slice(0, 200),
            createdAtMs: getOrderTimestampValue(order),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          const batch = writeBatch(db);
          batch.set(codeRef, payload);
          batch.set(doc(db, 'phoneOrderIndex', phoneHash, 'entries', order.id), payload);
          await batch.commit();
        } catch {
          // Best-effort silent backfill for legacy orders
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, isAdmin, myOrders, adminOrders]);

  const lookupPublicOrders = useCallback(
    async (criteria: { orderCode?: string; phone?: string }): Promise<PublicOrderLookupItem[]> => {
      const codeNorm = (criteria.orderCode || '').trim().toUpperCase();
      const phoneNorm = normalizePhoneForLookup(criteria.phone || '');
      if (!codeNorm && !phoneNorm) return [];

      const byOrderId = new Map<string, PublicOrderLookupItem>();

      // Local lookup when signed-in customer/admin already has orders in memory
      if (user) {
        const pool = isAdmin ? [...adminOrders, ...guestOrders] : myOrders;
        const localMatches = findOrdersForLookup(pool, { orderCode: codeNorm, phone: phoneNorm });
        for (const order of localMatches) {
          byOrderId.set(order.id, {
            orderId: order.id,
            orderCode: order.orderCode,
            userId: order.userId,
            phoneHash: await computePhoneLookupHash(order.customerPhone),
            maskedName: order.customerName,
            maskedPhone: order.customerPhone,
            itemSummary: summarizeOrderItems(order.items),
            total: order.total,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            status: order.status,
            trackingNote: order.trackingNote,
            shippingCarrier: order.shippingCarrier,
            waybillCode: order.waybillCode,
            ...(order.packingProofUrl ? { packingProofUrl: order.packingProofUrl } : {}),
            ...(order.packingProofAt ? { packingProofAt: order.packingProofAt } : {}),
            ...(order.packedBy ? { packedBy: order.packedBy } : {}),
            createdAtMs: getOrderTimestampValue(order),
          });
        }
      }

      const phoneHash = phoneNorm.length >= 8 ? await computePhoneLookupHash(phoneNorm) : '';

      // Direct order code getDoc (works without login, zero collection list)
      if (codeNorm && /^[a-zA-Z0-9_-]{4,32}$/.test(codeNorm)) {
        try {
          const snap = await getDoc(doc(db, 'orderCodeIndex', codeNorm));
          if (snap.exists()) {
            const item = snap.data() as PublicOrderLookupItem;
            if (!phoneHash || item.phoneHash === phoneHash) {
              byOrderId.set(item.orderId, item);
            }
          }
        } catch {
          // ignore read error when code doesn't match rules
        }
      }

      // Phone lookup via isolated SHA-256 phoneHash subcollection (works without login)
      if (phoneHash) {
        try {
          const snap = await getDocs(query(collection(db, 'phoneOrderIndex', phoneHash, 'entries'), limit(20)));
          for (const d of snap.docs) {
            const item = d.data() as PublicOrderLookupItem;
            const itemCode = item.orderCode.trim().toUpperCase();
            if (!codeNorm || itemCode === codeNorm || (codeNorm.length >= 4 && itemCode.endsWith(codeNorm))) {
              byOrderId.set(item.orderId, item);
            }
          }
        } catch {
          // ignore if empty/denied
        }
      }

      // Guest orders lookup via server API (works without login)
      try {
        const params = new URLSearchParams();
        if (codeNorm) params.set('orderCode', codeNorm);
        if (phoneNorm) params.set('phone', phoneNorm);
        const resp = await fetch(`/api/orders/guest-lookup?${params.toString()}`);
        if (resp.ok) {
          const payload = (await resp.json()) as { items?: PublicOrderLookupItem[] };
          if (Array.isArray(payload.items)) {
            for (const item of payload.items) {
              if (!byOrderId.has(item.orderId)) {
                byOrderId.set(item.orderId, item);
              }
            }
          }
        }
      } catch {
        // ignore network errors during lookup
      }

      return Array.from(byOrderId.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    },
    [user, isAdmin, adminOrders, guestOrders, myOrders],
  );

  const cancelOrder = useCallback(
    async (
      orderId: string,
      options?: { cancelReason?: string; orderCode?: string },
    ): Promise<{ ok: boolean; currentStatus?: OrderStatus; trackingNote?: string; error?: string }> => {
      const target = myOrders.find((o) => o.id === orderId) || adminOrders.find((o) => o.id === orderId);
      const syncLocalOrderStatus = (nextStatus: OrderStatus, nextTrackingNote?: string) => {
        setMyOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: nextStatus,
                  ...(nextTrackingNote ? { trackingNote: nextTrackingNote } : {}),
                }
              : o,
          ),
        );
        setAdminOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: nextStatus,
                  ...(nextTrackingNote ? { trackingNote: nextTrackingNote } : {}),
                }
              : o,
          ),
        );
      };

      const lockedFallbackMsg =
        'Đơn hàng đã được xác nhận nên không thể tự hủy. Vui lòng liên hệ SỢI STORE để được hỗ trợ.';

      try {
        if (isDemoMode) {
          syncLocalOrderStatus('cancelled', lang === 'en' ? 'Demo Mode: cancellation simulated.' : 'Chế độ Demo: đã mô phỏng hủy đơn.');
          notifyDemoSimulated();
          return { ok: true, currentStatus: 'cancelled' as OrderStatus };
        }
        if (!user) {
          const errMsg = 'Vui lòng đăng nhập tài khoản để hủy đơn hàng.';
          notify(errMsg, 'error');
          return { ok: false, error: errMsg };
        }

        const idToken = await user.getIdToken();
        const resp = await fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            orderCode: target?.orderCode || options?.orderCode || '',
            cancelReason: options?.cancelReason || '',
          }),
        });

        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          persistedToFirestore?: boolean;
          status?: OrderStatus;
          currentStatus?: OrderStatus;
          trackingNote?: string;
          error?: string;
        };

        const latestStatus = data.currentStatus || data.status;

        if (!resp.ok || !data.ok) {
          if (latestStatus) {
            syncLocalOrderStatus(latestStatus, data.trackingNote);
          }
          const errMsg = data.error || (resp.status === 403 ? lockedFallbackMsg : 'Không thể hủy đơn hàng lúc này.');
          notify(errMsg, 'error');
          return {
            ok: false,
            currentStatus: latestStatus,
            trackingNote: data.trackingNote,
            error: errMsg,
          };
        }

        if (!data.persistedToFirestore) {
          try {
            await updateDoc(doc(db, 'orders', orderId), {
              status: 'cancelled',
              updatedAt: serverTimestamp(),
            });
            if (target) {
              const phoneHash = await computePhoneLookupHash(target.customerPhone);
              updateDoc(doc(db, 'orderCodeIndex', target.orderCode), {
                status: 'cancelled',
                updatedAt: serverTimestamp(),
              }).catch(() => {});
              if (phoneHash) {
                updateDoc(doc(db, 'phoneOrderIndex', phoneHash, 'entries', orderId), {
                  status: 'cancelled',
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
            }
          } catch (fsErr) {
            if (isFirestorePermissionError(fsErr)) {
              let freshStatus: OrderStatus = 'confirmed';
              let freshNote = target?.trackingNote;
              try {
                const liveSnap = await getDocFromServer(doc(db, 'orders', orderId));
                if (liveSnap.exists()) {
                  const liveData = liveSnap.data() as { status?: OrderStatus; trackingNote?: string };
                  if (liveData.status) freshStatus = liveData.status;
                  if (liveData.trackingNote) freshNote = liveData.trackingNote;
                }
              } catch {
                // fallback to confirmed
              }
              syncLocalOrderStatus(freshStatus, freshNote);
              notify(lockedFallbackMsg, 'error');
              return { ok: false, currentStatus: freshStatus, trackingNote: freshNote, error: lockedFallbackMsg };
            }
            throw fsErr;
          }
        }

        if (target) {
          fetch('/api/features/affiliates/conversion', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: target.referralCode || '',
              orderCode: target.orderCode,
              orderTotal: target.total,
              status: 'cancelled',
              paymentStatus: target.paymentStatus,
              customerPhone: target.customerPhone,
              customerEmail: target.customerEmail,
            }),
          }).catch(() => {});
        }

        const nextTrackingNote = data.trackingNote || 'Khách tự hủy đơn khi đang chờ xác nhận';
        syncLocalOrderStatus('cancelled', nextTrackingNote);
        emitWs('order:status_changed', { orderCode: target?.orderCode || orderId, status: 'cancelled' });
        notify('Đã hủy đơn hàng.', 'info');
        return { ok: true, currentStatus: 'cancelled', trackingNote: nextTrackingNote };
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
        const errMsg = formatFirestoreUserError(err, 'Không thể hủy đơn hàng lúc này.');
        notify(errMsg, 'error');
        return { ok: false, error: errMsg };
      }
    },
    [myOrders, adminOrders, user, emitWs, notify],
  );

  const submitReturnRequest = useCallback(
    async (input: {
      order: Order;
      type: 'exchange' | 'return';
      reason: string;
      requestedSize?: string;
      itemSummary?: string;
      imageUrl?: string;
    }) => {
      if (isDemoMode) {
        notifyDemoSimulated();
        return;
      }
      if (!user || !user.emailVerified) {
        throw new Error('Vui lòng đăng nhập Google để gửi yêu cầu.');
      }
      const reqId = `rma-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'returnRequests', reqId), {
          id: reqId,
          orderId: input.order.id,
          orderCode: input.order.orderCode,
          userId: user.uid,
          customerName: input.order.customerName.slice(0, 80),
          customerPhone: input.order.customerPhone.slice(0, 20),
          type: input.type,
          reason: input.reason.trim().slice(0, 500),
          ...(input.requestedSize ? { requestedSize: input.requestedSize.trim().slice(0, 16) } : {}),
          ...(input.itemSummary ? { itemSummary: input.itemSummary.trim().slice(0, 220) } : {}),
          ...(input.imageUrl ? { imageUrl: input.imageUrl.trim().slice(0, 500) } : {}),
          status: 'pending',
          adminNote: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        emitWs('rma:created', { orderCode: input.order.orderCode, isGuest: false });
        const rmaIdToken = await user.getIdToken().catch(() => '');
        fetch('/api/notifications/order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(rmaIdToken ? { Authorization: `Bearer ${rmaIdToken}` } : {}),
          },
          body: JSON.stringify({
            kind: 'return_request',
            requestId: reqId,
            orderCode: input.order.orderCode,
            customerName: input.order.customerName,
            customerPhone: input.order.customerPhone,
            total: input.order.total,
            returnType: input.type,
            requestedSize: input.requestedSize || '',
            itemsSummary: input.itemSummary || summarizeOrderItems(input.order.items),
            reason: input.reason.trim().slice(0, 240),
          }),
        }).catch(() => {});
        notify(`Đã gửi yêu cầu ${input.type === 'exchange' ? 'đổi size' : 'trả hàng'} cho đơn ${input.order.orderCode}.`, 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `returnRequests/${reqId}`);
        throw new Error(formatFirestoreUserError(err, 'Không thể gửi yêu cầu đổi/trả hàng.'));
      }
    },
    [user, emitWs, notify],
  );

  const submitGuestReturnRequest = useCallback(
    async (input: {
      orderCode: string;
      customerPhone: string;
      customerName?: string;
      type: 'exchange' | 'return';
      reason: string;
      requestedSize?: string;
      itemSummary?: string;
      imageUrl?: string;
    }): Promise<ReturnRequest> => {
      const resp = await fetch('/api/return-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await resp.json().catch(() => ({}))) as { request?: ReturnRequest; error?: string };
      if (!resp.ok || !data.request) {
        throw new Error(data.error || 'Không thể gửi yêu cầu đổi/trả hàng.');
      }
      if (isAdminRef.current) {
        void refreshAdminOpsData();
      }
      notify(`Đã gửi yêu cầu ${input.type === 'exchange' ? 'đổi size' : 'trả hàng'} cho đơn ${data.request.orderCode}.`, 'success');
      return data.request;
    },
    [notify, refreshAdminOpsData],
  );

  const submitReview = useCallback(
    async (input: { productId: string; rating: number; comment: string; sizePurchased: SizeOption; imageUrl?: string }) => {
      if (isDemoMode) {
        notifyDemoSimulated();
        return;
      }
      if (!user || !user.emailVerified) {
        throw new Error('Vui lòng đăng nhập Google để gửi đánh giá.');
      }
      const reviewId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const prod = publicProducts.find((p) => p.id === input.productId);
      const productName = (prod?.name || input.productId).slice(0, 140);
      const userName = (profile?.displayName || user.displayName || 'Khách hàng').slice(0, 80);
      const rating = Math.min(5, Math.max(1, Math.round(input.rating)));
      const comment = input.comment.trim().slice(0, 600);
      try {
        await setDoc(doc(db, 'reviews', reviewId), {
          id: reviewId,
          productId: input.productId,
          productName,
          userId: user.uid,
          userName,
          rating,
          comment,
          sizePurchased: input.sizePurchased,
          ...(input.imageUrl ? { imageUrl: input.imageUrl.trim().slice(0, 500) } : {}),
          visible: false,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        // Award +20 loyalty bonus points per review
        updateDoc(doc(db, 'users', user.uid), {
          bonusPoints: increment(20),
          updatedAt: serverTimestamp(),
        }).then(() => {
          setProfile((prev) => (prev ? { ...prev, bonusPoints: (prev.bonusPoints || 0) + 20 } : null));
        }).catch(() => {});
        const reviewIdToken = await user.getIdToken().catch(() => '');
        fetch('/api/reviews/notify-pending', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(reviewIdToken ? { Authorization: `Bearer ${reviewIdToken}` } : {}),
          },
          body: JSON.stringify({
            reviewId,
            productId: input.productId,
            productName,
            userName,
            rating,
            sizePurchased: input.sizePurchased,
            comment,
          }),
        }).catch(() => {});
        emitWs('review:created', { productId: input.productId, pending: true });
        notify('Cảm ơn bạn! Đánh giá đã được gửi và sẽ hiển thị sau khi shop duyệt.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
        throw new Error(formatFirestoreUserError(err, 'Không thể gửi đánh giá sản phẩm.'));
      }
    },
    [user, profile, publicProducts, emitWs, notify],
  );

  const saveProduct = useCallback(
    async (input: Omit<Product, 'createdAt' | 'updatedAt' | 'ratingAvg' | 'ratingCount'> & { ratingAvg?: number; ratingCount?: number }) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'products', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền chỉnh sửa sản phẩm.', 'error');
        return;
      }
      const ref = doc(db, 'products', input.id);
      const prevProduct = adminProducts.find((p) => p.id === input.id);
      const exists = Boolean(prevProduct);
      const rawSku = (input.sku || prevProduct?.sku || 'SOI-ITEM').trim().slice(0, 40);
      const cleanSku = rawSku.length >= 2 ? rawSku : 'SOI-ITEM';
      const rawName = (input.name || prevProduct?.name || 'Sản phẩm').trim().slice(0, 120);
      const cleanName = rawName.length >= 2 ? rawName : 'Sản phẩm';
      const cleanPrice = Math.min(50000000, Math.max(1000, Math.round(Number(input.price) || prevProduct?.price || 1000)));
      const cleanCostPrice = typeof input.costPrice === 'number' && Number.isFinite(input.costPrice) && input.costPrice >= 0
        ? Math.min(50000000, Math.round(input.costPrice))
        : Math.min(50000000, Math.max(0, Math.round(prevProduct?.costPrice || 0)));
      const rawCompareAt = input.compareAtPrice !== undefined ? input.compareAtPrice : (prevProduct?.compareAtPrice ?? 0);
      const cleanCompareAtPrice = Number.isFinite(rawCompareAt) && rawCompareAt >= 0
        ? Math.min(50000000, Math.round(rawCompareAt))
        : 0;
      const cleanDesc = (input.description ?? prevProduct?.description ?? '').trim().slice(0, 1200);
      const cleanMaterial = (input.material || prevProduct?.material || '100% Cotton').trim().slice(0, 160) || '100% Cotton';
      const cleanFit = (input.fit || prevProduct?.fit || 'Relaxed').trim().slice(0, 80) || 'Relaxed';
      const cleanImageUrl = (input.imageUrl || prevProduct?.imageUrl || '').trim().slice(0, 500);
      const cleanSecondaryUrl = input.secondaryImageUrl !== undefined
        ? input.secondaryImageUrl.trim().slice(0, 500)
        : undefined;
      const cleanColors = (input.colors.length > 0 ? input.colors : prevProduct?.colors || [{ name: 'Đen', hex: '#232325' }])
        .slice(0, 8)
        .map((c) => ({
          name: (c.name || 'Mặc định').trim().slice(0, 40) || 'Mặc định',
          hex: c.hex || '#232325',
          ...(c.imageUrl && c.imageUrl.trim().length <= 500 ? { imageUrl: c.imageUrl.trim() } : {}),
        }));
      const cleanSizes = (input.sizes.length > 0 ? input.sizes : prevProduct?.sizes || ['M', 'L']).slice(0, 6);
      const cleanStock = Math.min(100000, Math.max(0, Math.floor(Number(input.stock) || 0)));
      const cleanVariantStock: Record<string, number> = {};
      if (input.variantStock) {
        for (const [k, v] of Object.entries(input.variantStock).slice(0, 48)) {
          if (Number.isFinite(v) && v >= 0) cleanVariantStock[k] = Math.min(100000, Math.floor(v));
        }
      }
      const hasVariantStock = Object.keys(cleanVariantStock).length > 0;
      const cleanRatingAvg = Math.min(5, Math.max(0, Number(input.ratingAvg ?? 5) || 0));
      const cleanRatingCount = Math.min(1000000, Math.max(0, Math.floor(Number(input.ratingCount ?? 0) || 0)));

      const cleanModelInfo =
        input.modelInfo !== undefined
          ? input.modelInfo.trim().slice(0, 180)
          : prevProduct?.modelInfo?.trim().slice(0, 180);
      const cleanVideoUrl =
        input.videoUrl !== undefined
          ? input.videoUrl.trim().slice(0, 500)
          : prevProduct?.videoUrl?.trim().slice(0, 500);

      const writeProduct = async () => {
        if (exists) {
          await updateDoc(ref, {
            sku: cleanSku,
            name: cleanName,
            category: input.category,
            price: cleanPrice,
            costPrice: cleanCostPrice,
            compareAtPrice: cleanCompareAtPrice,
            description: cleanDesc,
            material: cleanMaterial,
            fit: cleanFit,
            imageUrl: cleanImageUrl,
            ...(cleanSecondaryUrl !== undefined ? { secondaryImageUrl: cleanSecondaryUrl } : {}),
            ...(cleanModelInfo !== undefined ? { modelInfo: cleanModelInfo } : {}),
            ...(cleanVideoUrl !== undefined ? { videoUrl: cleanVideoUrl } : {}),
            colors: cleanColors,
            sizes: cleanSizes,
            stock: cleanStock,
            variantStock: hasVariantStock ? cleanVariantStock : deleteField(),
            featured: input.featured,
            active: input.active,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: input.id,
            sku: cleanSku,
            name: cleanName,
            category: input.category,
            price: cleanPrice,
            costPrice: cleanCostPrice,
            compareAtPrice: cleanCompareAtPrice,
            description: cleanDesc,
            material: cleanMaterial,
            fit: cleanFit,
            imageUrl: cleanImageUrl,
            ...(cleanSecondaryUrl !== undefined ? { secondaryImageUrl: cleanSecondaryUrl } : {}),
            ...(cleanModelInfo ? { modelInfo: cleanModelInfo } : {}),
            ...(cleanVideoUrl ? { videoUrl: cleanVideoUrl } : {}),
            colors: cleanColors,
            sizes: cleanSizes,
            stock: cleanStock,
            ...(hasVariantStock ? { variantStock: cleanVariantStock } : {}),
            ratingAvg: cleanRatingAvg,
            ratingCount: cleanRatingCount,
            featured: input.featured,
            active: input.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      };

      try {
        try {
          await writeProduct();
        } catch (firstErr) {
          if (isFirestorePermissionError(firstErr) && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await writeProduct();
          } else {
            throw firstErr;
          }
        }
        emitWs('product:updated', { productId: input.id });
        await writeAuditLog(exists ? 'product.update' : 'product.create', 'product', input.id, `${exists ? 'Cập nhật' : 'Tạo'} sản phẩm ${cleanName} (${cleanPrice.toLocaleString('vi-VN')}₫)`);
        notify(exists ? 'Đã cập nhật sản phẩm.' : 'Đã thêm sản phẩm mới.', 'success');

        // Auto-notify waiting restock alerts for variants that transitioned 0 -> >0 (server checks all waiting alerts)
        if (exists && prevProduct && cleanStock > 0) {
          const nextProductSnapshot: Product = {
            ...prevProduct,
            ...input,
            sku: cleanSku,
            name: cleanName,
            price: cleanPrice,
            costPrice: cleanCostPrice,
            compareAtPrice: cleanCompareAtPrice,
            description: cleanDesc,
            material: cleanMaterial,
            fit: cleanFit,
            imageUrl: cleanImageUrl,
            colors: cleanColors,
            sizes: cleanSizes,
            stock: cleanStock,
            variantStock: hasVariantStock ? cleanVariantStock : undefined,
          };
          const restockedVariants: Array<{ color: string; size: SizeOption }> = [];
          const candidateColors = cleanColors.length > 0 ? cleanColors : prevProduct.colors;
          const candidateSizes = cleanSizes.length > 0 ? cleanSizes : prevProduct.sizes;
          for (const col of candidateColors) {
            for (const sz of candidateSizes) {
              const oldVarStock = getVariantStock(prevProduct, col.name, sz);
              const newVarStock = getVariantStock(nextProductSnapshot, col.name, sz);
              if (oldVarStock === 0 && newVarStock > 0) {
                restockedVariants.push({ color: col.name, size: sz });
              }
            }
          }
          if (restockedVariants.length > 0 || prevProduct.stock === 0) {
            const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
            const r = await fetch('/api/restock-alerts/notify', {
              method: 'POST',
              headers,
              body: JSON.stringify(
                restockedVariants.length > 0
                  ? {
                      productId: input.id,
                      variants: restockedVariants,
                      productImageUrl: nextProductSnapshot.imageUrl,
                      productPrice: nextProductSnapshot.price,
                    }
                  : {
                      productId: input.id,
                      productImageUrl: nextProductSnapshot.imageUrl,
                      productPrice: nextProductSnapshot.price,
                    },
              ),
            }).catch(() => null);
            const notifyRes = r && r.ok
              ? ((await r.json().catch(() => ({}))) as { notifiedCount?: number })
              : null;
            if (notifyRes && Number(notifyRes.notifiedCount || 0) > 0) {
              void refreshAdminOpsData();
              notify(`Đã tự động báo có hàng lại tới ${notifyRes.notifiedCount} khách hàng đang chờ!`, 'success');
            }
          }
        }
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `products/${input.id}`);
        notify(formatFirestoreUserError(err, 'Không thể lưu sản phẩm.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, adminProducts, getAdminAuthHeaders, refreshAdminOpsData, emitWs, writeAuditLog, notify],
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'products', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền xóa sản phẩm.', 'error');
        return;
      }
      try {
        const prodName = adminProducts.find((p) => p.id === productId)?.name || productId;
        await deleteDoc(doc(db, 'products', productId));
        emitWs('product:updated', { productId });
        await writeAuditLog('product.delete', 'product', productId, `Xóa sản phẩm ${prodName}`);
        notify('Đã xóa sản phẩm.', 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `products/${productId}`);
        notify(formatFirestoreUserError(err, 'Không thể xóa sản phẩm.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, adminProducts, emitWs, writeAuditLog, notify],
  );

  const recordInventoryAdjustment = useCallback(
    async (input: { productId: string; delta: number; type: 'restock' | 'adjust' | 'return' | 'sale'; reason: string; variantKey?: string }) => {
      if (!isAdmin) return;
      const prod = adminProducts.find((p) => p.id === input.productId);
      if (!prod) return;
      const intDelta = Math.trunc(input.delta);
      if (!intDelta) return;

      let nextVariantStock: Record<string, number> | undefined = prod.variantStock ? { ...prod.variantStock } : undefined;
      if (nextVariantStock && Object.keys(nextVariantStock).length > 0) {
        if (input.variantKey && input.variantKey !== 'ALL') {
          const prevV = nextVariantStock[input.variantKey] ?? 0;
          nextVariantStock[input.variantKey] = Math.max(0, Math.min(100000, prevV + intDelta));
        } else if (intDelta > 0) {
          // If restocking whole product, top up zeroed variants evenly or clear variant block when all > 0
          const keys = Object.keys(nextVariantStock);
          const zeroKeys = keys.filter((k) => nextVariantStock![k] === 0);
          if (zeroKeys.length > 0) {
            const perVariant = Math.max(1, Math.floor(intDelta / zeroKeys.length));
            for (const zk of zeroKeys) {
              nextVariantStock[zk] = perVariant;
            }
          }
        }
      }

      const newStock = nextVariantStock && Object.keys(nextVariantStock).length > 0
        ? Math.max(0, Math.min(100000, Object.values(nextVariantStock).reduce((s, n) => s + n, 0)))
        : Math.max(0, Math.min(100000, Math.floor(prod.stock + intDelta)));
      const logId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'products', prod.id), {
          stock: newStock,
          ...(nextVariantStock ? { variantStock: nextVariantStock } : {}),
          updatedAt: serverTimestamp(),
        });
        const actorLabel = (profile?.displayName || user?.displayName || 'Quản lý').slice(0, 80);
        const sizeLabel =
          input.variantKey && input.variantKey !== 'ALL' && input.variantKey.includes('__')
            ? input.variantKey.split('__')[1]?.slice(0, 24) || ''
            : input.variantKey && input.variantKey !== 'ALL'
              ? input.variantKey.slice(0, 24)
              : 'ALL';
        batch.set(doc(db, 'inventoryLogs', logId), {
          id: logId,
          productId: prod.id,
          productName: prod.name.slice(0, 120),
          sku: prod.sku.slice(0, 40),
          size: sizeLabel,
          delta: intDelta,
          newStock,
          afterStock: newStock,
          type: input.type,
          reason: input.reason.trim().slice(0, 240) || (input.type === 'restock' ? 'Nhập kho' : 'Điều chỉnh tồn kho'),
          actor: actorLabel,
          actorName: actorLabel,
          timestamp: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        await writeAuditLog('inventory.adjust', 'product', prod.id, `${prod.sku}: ${intDelta > 0 ? '+' : ''}${intDelta} (còn ${newStock})`);
        notify(`Đã cập nhật tồn kho ${prod.name}: ${newStock} cái.`, 'success');

        const isStaffActor =
          adminRoleTitle === 'staff' ||
          (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));
        if (isStaffActor && input.type !== 'sale') {
          const beforeSnap = {
            stock: prod.stock,
            ...(prod.variantStock ? { variantStock: { ...prod.variantStock } } : {}),
          };
          const afterSnap = {
            stock: newStock,
            ...(nextVariantStock ? { variantStock: { ...nextVariantStock } } : {}),
          };
          getAdminAuthHeaders()
            .then((headers) =>
              fetch('/api/staff/audit-alert', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...headers },
                body: JSON.stringify({
                  actionType: 'manual_stock_edit',
                  actorName: profile?.displayName || user?.displayName || user?.email || 'Nhân viên',
                  actorEmail: user?.email || '',
                  targetId: prod.id,
                  targetLabel: `${prod.name} (${prod.sku})`,
                  summary: `${prod.stock} → ${newStock} (${intDelta > 0 ? '+' : ''}${intDelta}${input.variantKey && input.variantKey !== 'ALL' ? ` · ${input.variantKey}` : ''})`,
                  reason: input.reason.trim().slice(0, 200) || (input.type === 'restock' ? 'Nhập kho' : 'Chỉnh tồn kho tay'),
                  beforeSnapshot: beforeSnap,
                  afterSnapshot: afterSnap,
                }),
              }),
            )
            .catch(() => {});
        }

        if (intDelta > 0 && newStock > 0) {
          const nextSnap: Product = { ...prod, stock: newStock, variantStock: nextVariantStock };
          const restockedVariants: Array<{ color: string; size: SizeOption }> = [];
          for (const col of prod.colors) {
            for (const sz of prod.sizes) {
              if (getVariantStock(prod, col.name, sz) === 0 && getVariantStock(nextSnap, col.name, sz) > 0) {
                restockedVariants.push({ color: col.name, size: sz });
              }
            }
          }
          if (restockedVariants.length > 0 || prod.stock === 0) {
            const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
            const r = await fetch('/api/restock-alerts/notify', {
              method: 'POST',
              headers,
              body: JSON.stringify(
                restockedVariants.length > 0
                  ? {
                      productId: prod.id,
                      variants: restockedVariants,
                      productImageUrl: prod.imageUrl,
                      productPrice: prod.price,
                    }
                  : {
                      productId: prod.id,
                      productImageUrl: prod.imageUrl,
                      productPrice: prod.price,
                    },
              ),
            }).catch(() => null);
            const notifyRes = r && r.ok
              ? ((await r.json().catch(() => ({}))) as { notifiedCount?: number })
              : null;
            if (notifyRes && Number(notifyRes.notifiedCount || 0) > 0) {
              void refreshAdminOpsData();
              notify(`Đã gửi thông báo có hàng lại cho ${notifyRes.notifiedCount} khách đăng ký ${prod.name}.`, 'success');
            }
          }
        }
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `inventoryLogs/${logId}`);
        notify(formatFirestoreUserError(err, 'Không thể điều chỉnh tồn kho.'), 'error');
      }
    },
    [isAdmin, adminRoleTitle, adminProducts, profile, user, getAdminAuthHeaders, refreshAdminOpsData, writeAuditLog, notify],
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus, paymentStatus: PaymentStatus, trackingNote: string) => {
      if (!isAdmin) return;
      const mergedOrders = [...adminOrders, ...guestOrders];
      const targetOrder = mergedOrders.find((o) => o.id === orderId);
      const isStaffChannel =
        adminRoleTitle === 'staff' ||
        (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));
      const channel = isStaffChannel ? 'staff_web' : 'admin_web';

      try {
        const authHeaders = await getAdminAuthHeaders();
        const resp = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            status,
            paymentStatus,
            trackingNote: trackingNote.slice(0, 200),
            channel,
            orderSnapshot: targetOrder,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          order?: Order;
          inventoryAction?: 'deduct' | 'restore' | 'none';
          error?: string;
        };

        if (!resp.ok || !data.order) {
          if (resp.status === 401 || resp.status === 403) {
            throw new Error(
              data.error || 'Tài khoản hiện tại không đủ quyền thực hiện thao tác này. Vui lòng đăng nhập lại.',
            );
          }
          throw new Error(data.error || 'Không thể cập nhật trạng thái đơn hàng.');
        }

        const updatedOrder = data.order;
        if (updatedOrder.isGuest || orderId.startsWith('guest-')) {
          setGuestOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
        } else {
          setAdminOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
        }

        emitWs('order:status_changed', { orderCode: updatedOrder.orderCode, status: updatedOrder.status });
        await writeAuditLog(
          data.inventoryAction === 'restore'
            ? 'order.cancel_restock'
            : data.inventoryAction === 'deduct'
              ? 'order.confirm_inventory'
              : 'order.update',
          'order',
          orderId,
          `Đơn ${updatedOrder.orderCode} → ${updatedOrder.status} / ${updatedOrder.paymentStatus}${
            data.inventoryAction === 'deduct'
              ? ' (đã trừ kho)'
              : data.inventoryAction === 'restore'
                ? ' (đã hoàn kho)'
                : ''
          }`,
        );

        const successMessage =
          data.inventoryAction === 'deduct'
            ? `Đã cập nhật đơn ${updatedOrder.orderCode} & tự động trừ tồn kho.`
            : data.inventoryAction === 'restore'
              ? `Đã hủy đơn ${updatedOrder.orderCode} & tự động hoàn kho.`
              : `Đã lưu cập nhật đơn ${updatedOrder.orderCode}.`;
        notify(successMessage, 'success');

        if (
          isStaffChannel &&
          targetOrder &&
          status === 'cancelled' &&
          targetOrder.status !== 'cancelled' &&
          targetOrder.paymentStatus === 'paid'
        ) {
          fetch('/api/staff/audit-alert', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              actionType: 'paid_order_cancel',
              actorName: profile?.displayName || user?.displayName || user?.email || 'Nhân viên',
              actorEmail: user?.email || '',
              targetId: orderId,
              targetLabel: `Đơn ${targetOrder.orderCode}`,
              summary: `Hủy đơn đã thu tiền (${targetOrder.total.toLocaleString('vi-VN')}đ) · trạng thái cũ: ${targetOrder.status}`,
              reason: trackingNote.slice(0, 200) || undefined,
              beforeSnapshot: {
                orderStatus: targetOrder.status,
                paymentStatus: targetOrder.paymentStatus,
                trackingNote: targetOrder.trackingNote || '',
              },
              afterSnapshot: {
                orderStatus: 'cancelled',
                paymentStatus: updatedOrder.paymentStatus,
                trackingNote: trackingNote.slice(0, 200),
              },
            }),
          }).catch(() => {});
        }

        if (
          shopInfo.enableAutoCustomerNotify &&
          status === 'delivered' &&
          targetOrder?.status !== 'delivered'
        ) {
          fetch('/api/notifications/customer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              event: 'order_delivered',
              recipientPhone: updatedOrder.customerPhone,
              recipientEmail: updatedOrder.customerEmail,
              recipientName: updatedOrder.customerName,
              orderCode: updatedOrder.orderCode,
            }),
          })
            .then(() => void refreshAdminOpsData())
            .catch(() => {});
        }
      } catch (err) {
        notify(
          err instanceof Error ? err.message : formatFirestoreUserError(err, 'Không thể cập nhật trạng thái đơn hàng.'),
          'error',
        );
      }
    },
    [
      isAdmin,
      adminRoleTitle,
      adminOrders,
      guestOrders,
      shopInfo.enableAutoCustomerNotify,
      profile,
      user,
      getAdminAuthHeaders,
      refreshAdminOpsData,
      emitWs,
      writeAuditLog,
      notify,
    ],
  );

  const attachOrderPackingProof = useCallback(
    async (orderId: string, packingProofUrl: string, packedByOverride?: string) => {
      if (!isAdmin) return;
      const cleanUrl = packingProofUrl.trim().slice(0, 500);
      if (!cleanUrl || !isSafeImageUrl(cleanUrl)) {
        throw new Error('Đường dẫn ảnh đóng gói không hợp lệ.');
      }
      const packedAt = new Date().toISOString();
      const packedBy = (
        packedByOverride ||
        profile?.displayName ||
        user?.displayName ||
        user?.email ||
        'Nhân viên kho'
      )
        .trim()
        .slice(0, 80);

      const mergedOrders = [...adminOrders, ...guestOrders];
      const targetOrder = mergedOrders.find((o) => o.id === orderId);
      const isStaffChannel =
        adminRoleTitle === 'staff' ||
        (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));

      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          packingProofUrl: cleanUrl,
          packingProofAt: packedAt,
          packedBy,
          channel: isStaffChannel ? 'staff_web' : 'admin_web',
          orderSnapshot: targetOrder,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { order?: Order; error?: string };
      if (!resp.ok || !data.order) {
        throw new Error(data.error || 'Không thể lưu ảnh đóng gói.');
      }
      if (data.order.isGuest || orderId.startsWith('guest-')) {
        setGuestOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
      } else {
        setAdminOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
      }
      emitWs('order:status_changed', { orderCode: data.order.orderCode, status: data.order.status });
      await writeAuditLog('order.packing_proof', 'order', orderId, `Đính kèm ảnh đóng gói đơn ${data.order.orderCode}`);
      notify('Đã lưu ảnh đóng gói và đồng bộ lên trang tra cứu.', 'success');
    },
    [isAdmin, adminRoleTitle, adminOrders, guestOrders, profile, user, getAdminAuthHeaders, writeAuditLog, emitWs, notify],
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      if (!isAdmin || (!isBootstrapAdmin && adminRoleTitle === 'staff')) {
        notify('Tài khoản nhân viên không có quyền xóa đơn hàng.', 'error');
        return;
      }
      const mergedOrders = [...adminOrders, ...guestOrders];
      const targetOrder = mergedOrders.find((o) => o.id === orderId);
      const orderCode = targetOrder?.orderCode || orderId;

      if (targetOrder?.isGuest || orderId.startsWith('guest-')) {
        try {
          const headers = await getAdminAuthHeaders();
          const resp = await fetch(`/api/admin/guest-orders/${encodeURIComponent(orderId)}`, {
            method: 'DELETE',
            headers,
          });
          const data = (await resp.json().catch(() => ({}))) as { error?: string };
          if (!resp.ok) {
            throw new Error(data.error || 'Không thể xóa đơn khách vãng lai.');
          }
          setGuestOrders((prev) => prev.filter((o) => o.id !== orderId));
          await writeAuditLog('order.delete', 'order', orderId, `Xóa đơn test / khách vãng lai ${orderCode}`);
          notify(`Đã xóa đơn hàng ${orderCode}.`, 'info');
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Lỗi xóa đơn hàng.', 'error');
        }
        return;
      }

      try {
        await deleteDoc(doc(db, 'orders', orderId));
        if (targetOrder?.orderCode) {
          await deleteDoc(doc(db, 'orderCodeIndex', targetOrder.orderCode)).catch(() => {});
        }
        if (targetOrder?.customerPhone) {
          const phoneHash = await computePhoneLookupHash(targetOrder.customerPhone);
          if (phoneHash) {
            await deleteDoc(doc(db, 'phoneOrderIndex', phoneHash, 'entries', orderId)).catch(() => {});
          }
        }
        emitWs('order:deleted', { orderId, orderCode });
        await writeAuditLog('order.delete', 'order', orderId, `Xóa đơn hàng ${orderCode}`);
        notify(`Đã xóa đơn hàng ${orderCode}.`, 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `orders/${orderId}`);
        notify(formatFirestoreUserError(err, 'Không thể xóa đơn hàng.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminOrders, guestOrders, getAdminAuthHeaders, emitWs, writeAuditLog, notify],
  );

  const createOrderWaybill = useCallback(
    async (order: Order, carrierOverride?: ShippingCarrier): Promise<string | null> => {
      if (!isAdmin) return null;
      const carrier = normalizeCarrier(carrierOverride || order.shippingCarrier || shopInfo.defaultCarrier);
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(await getAdminAuthHeaders()),
        };
        const resp = await fetch('/api/shipping/create-waybill', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            orderId: order.id,
            orderCode: order.orderCode,
            carrier,
            province: order.shippingProvince || '',
            customerName: order.customerName,
            customerPhone: order.customerPhone,
            customerEmail: order.customerEmail || '',
            shippingAddress: order.shippingAddress,
            codAmount: order.paymentMethod === 'cod' ? order.total : 0,
            subtotal: order.subtotal,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          waybillCode?: string;
          carrier?: ShippingCarrier;
          shippingFee?: number;
          trackingNote?: string;
          mode?: 'live' | 'simulated';
          simulatedWarning?: string;
          error?: string;
        };
        if (!resp.ok || !data.waybillCode) {
          throw new Error(data.error || 'Không thể đẩy vận đơn.');
        }

        const nextCarrier = normalizeCarrier(data.carrier || carrier);
        const waybillCode = data.waybillCode;
        const actualFee = typeof data.shippingFee === 'number' && data.shippingFee >= 0 ? data.shippingFee : order.shippingFee;
        const trackingNote =
          data.trackingNote ||
          `[${nextCarrier.toUpperCase()} ${waybillCode}] Đã đẩy vận đơn${data.mode === 'simulated' ? ' (Chế độ mô phỏng)' : ''}`;
        const nextStatus: OrderStatus = 'shipping';

        if (order.isGuest || order.id.startsWith('guest-')) {
          await refreshGuestOrders();
        } else {
          await updateDoc(doc(db, 'orders', order.id), {
            status: nextStatus,
            shippingCarrier: nextCarrier,
            shippingFee: actualFee,
            waybillCode,
            trackingNote,
            updatedAt: serverTimestamp(),
          });
          const phoneHash = await computePhoneLookupHash(order.customerPhone);
          updateDoc(doc(db, 'orderCodeIndex', order.orderCode), {
            status: nextStatus,
            shippingCarrier: nextCarrier,
            waybillCode,
            trackingNote,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          if (phoneHash) {
            updateDoc(doc(db, 'phoneOrderIndex', phoneHash, 'entries', order.id), {
              status: nextStatus,
              shippingCarrier: nextCarrier,
              waybillCode,
              trackingNote,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          emitWs('order:status_changed', { orderCode: order.orderCode, status: nextStatus });
        }

        await writeAuditLog(
          'shipping.waybill',
          'order',
          order.id,
          `Đẩy vận đơn ${waybillCode} (${nextCarrier.toUpperCase()}, ${data.mode === 'live' ? 'Live' : 'Mô phỏng'}, phí ${actualFee}₫) cho ${order.orderCode}`,
        );
        if (data.mode === 'simulated' && data.simulatedWarning) {
          notify(`Đã tạo vận đơn ${waybillCode} & chuyển Đang giao — ${data.simulatedWarning}`, 'info');
        } else {
          notify(`Đã đẩy vận đơn ${waybillCode} (${nextCarrier.toUpperCase()}) & chuyển sang Đang giao!`, 'success');
        }
        return waybillCode;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Không thể đẩy vận đơn.', 'error');
        return null;
      }
    },
    [isAdmin, shopInfo.defaultCarrier, getAdminAuthHeaders, refreshGuestOrders, emitWs, writeAuditLog, notify],
  );

  const syncOrderWaybillStatus = useCallback(
    async (order: Order): Promise<void> => {
      if (!isAdmin || !order.waybillCode) return;
      const carrier = normalizeCarrier(order.shippingCarrier || shopInfo.defaultCarrier);
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(await getAdminAuthHeaders()),
        };
        const resp = await fetch('/api/shipping/sync-status', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            orderId: order.id,
            orderCode: order.orderCode,
            carrier,
            waybillCode: order.waybillCode,
            currentTrackingNote: order.trackingNote || '',
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          trackingNote?: string;
          nextStatus?: OrderStatus;
          mode?: 'live' | 'simulated';
          error?: string;
        };
        if (!resp.ok || !data.trackingNote) {
          throw new Error(data.error || 'Không thể đồng bộ trạng thái vận đơn.');
        }

        const nextStatus: OrderStatus =
          order.status === 'cancelled' ? 'cancelled' : data.nextStatus || order.status;

        if (order.isGuest || order.id.startsWith('guest-')) {
          await refreshGuestOrders();
        } else {
          await updateDoc(doc(db, 'orders', order.id), {
            status: nextStatus,
            trackingNote: data.trackingNote,
            updatedAt: serverTimestamp(),
          });
          const phoneHash = await computePhoneLookupHash(order.customerPhone);
          updateDoc(doc(db, 'orderCodeIndex', order.orderCode), {
            status: nextStatus,
            trackingNote: data.trackingNote,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          if (phoneHash) {
            updateDoc(doc(db, 'phoneOrderIndex', phoneHash, 'entries', order.id), {
              status: nextStatus,
              trackingNote: data.trackingNote,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          emitWs('order:status_changed', { orderCode: order.orderCode, status: nextStatus });
        }

        notify(
          `${data.mode === 'simulated' ? '[Mô phỏng] ' : ''}${data.trackingNote}`,
          nextStatus === 'delivered' ? 'success' : 'info',
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Lỗi đồng bộ trạng thái giao hàng.', 'error');
      }
    },
    [isAdmin, shopInfo.defaultCarrier, getAdminAuthHeaders, refreshGuestOrders, emitWs, notify],
  );

  const combinedReturnRequests = useMemo(() => {
    const getRmaMs = (r: ReturnRequest): number => {
      if (typeof r.createdAt === 'object' && r.createdAt && 'toMillis' in r.createdAt) {
        return (r.createdAt as { toMillis: () => number }).toMillis();
      }
      if (typeof r.createdAt === 'string') {
        const parsed = Date.parse(r.createdAt);
        return Number.isFinite(parsed) ? parsed : 0;
      }
      return typeof r.createdAt === 'number' ? r.createdAt : 0;
    };
    const map = new Map<string, ReturnRequest>();
    for (const r of serverReturnRequests) map.set(r.id, r);
    for (const r of returnRequests) map.set(r.id, r);
    return Array.from(map.values()).sort((a, b) => getRmaMs(b) - getRmaMs(a));
  }, [returnRequests, serverReturnRequests]);

  const updateReturnRequestStatus = useCallback(
    async (requestId: string, status: ReturnRequestStatus, adminNote: string) => {
      if (!isAdmin) return;
      const targetRma = combinedReturnRequests.find((r) => r.id === requestId);
      if (targetRma?.isGuest || requestId.startsWith('rma-guest-')) {
        try {
          const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
          const resp = await fetch(`/api/return-requests/${encodeURIComponent(requestId)}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ status, adminNote }),
          });
          const data = (await resp.json().catch(() => ({}))) as { request?: ReturnRequest; error?: string };
          if (!resp.ok || !data.request) {
            throw new Error(data.error || 'Không thể cập nhật yêu cầu đổi/trả.');
          }
          setServerReturnRequests((prev) => prev.map((r) => (r.id === requestId ? data.request! : r)));
          await writeAuditLog('return.update', 'returnRequest', requestId, `Yêu cầu đổi/trả ${data.request.orderCode} → ${status}`);
          notify('Đã cập nhật trạng thái yêu cầu đổi/trả.', 'success');
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Không thể cập nhật yêu cầu đổi/trả.', 'error');
        }
        return;
      }
      try {
        await updateDoc(doc(db, 'returnRequests', requestId), {
          status,
          adminNote: adminNote.trim().slice(0, 300),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog('return.update', 'returnRequest', requestId, `Yêu cầu đổi/trả ${requestId} → ${status}`);
        notify('Đã cập nhật trạng thái yêu cầu đổi/trả.', 'success');
        if (status === 'approved' && targetRma) {
          const linkedOrder = adminOrders.find(
            (o) => o.id === targetRma.orderId || o.orderCode === targetRma.orderCode,
          );
          if (linkedOrder?.customerEmail) {
            getAdminAuthHeaders()
              .then((headers) =>
                sendOrderLifecycleEmailApi(headers, {
                  orderId: linkedOrder.id,
                  type: 'return_approved',
                  force: false,
                  adminNote: adminNote.trim().slice(0, 300),
                  requestedSize: targetRma.requestedSize,
                  returnType: targetRma.type,
                  order: linkedOrder,
                }),
              )
              .then((res) => {
                if (res.emailLogs && res.emailLogs.length > 0 && !linkedOrder.id.startsWith('guest-')) {
                  updateDoc(doc(db, 'orders', linkedOrder.id), {
                    emailLogs: res.emailLogs.slice(0, 30),
                    updatedAt: serverTimestamp(),
                  }).catch(() => {});
                }
              })
              .catch(() => {});
          }
        }
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `returnRequests/${requestId}`);
        notify(formatFirestoreUserError(err, 'Không thể cập nhật yêu cầu đổi/trả.'), 'error');
      }
    },
    [isAdmin, combinedReturnRequests, adminOrders, getAdminAuthHeaders, writeAuditLog, notify],
  );

  const updateUniformRequestStatus = useCallback(
    async (id: string, status: UniformRequestStatus, adminNote: string) => {
      if (!isAdmin) return;
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/uniform-requests/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status, adminNote }),
      });
      const data = (await resp.json().catch(() => ({}))) as { request?: UniformRequest; error?: string };
      if (!resp.ok || !data.request) {
        notify(data.error || 'Không thể cập nhật yêu cầu đồng phục.', 'error');
        return;
      }
      setUniformRequests((prev) => prev.map((u) => (u.id === id ? data.request! : u)));
      await writeAuditLog('uniform.update', 'uniformRequest', id, `Đồng phục ${data.request.requestCode} → ${status}`);
      notify(`Đã cập nhật yêu cầu ${data.request.requestCode}.`, 'success');
    },
    [isAdmin, getAdminAuthHeaders, writeAuditLog, notify],
  );

  const notifyRestockAlerts = useCallback(
    async (filter: { alertId?: string; productId?: string; color?: string; size?: SizeOption; force?: boolean }): Promise<number> => {
      if (!isAdmin) return 0;
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const productMap: Record<string, { imageUrl?: string; price?: number }> = {};
      for (const p of adminProducts) {
        productMap[p.id] = { imageUrl: p.imageUrl, price: p.price };
      }
      const resp = await fetch('/api/restock-alerts/notify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...filter,
          allWaiting: !filter.alertId && !filter.productId,
          productMap,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        notifiedCount?: number;
        liveSentCount?: number;
        recordedCount?: number;
        error?: string;
      };
      if (!resp.ok) {
        notify(data.error || 'Không thể gửi thông báo có hàng lại.', 'error');
        return 0;
      }
      await refreshAdminOpsData();
      const count = Number(data.notifiedCount || 0);
      const liveCount = Number(data.liveSentCount || 0);
      if (count === 0) {
        notify('Không có khách hàng đang chờ khớp điều kiện.', 'info');
      } else if (liveCount > 0) {
        notify(`Đã gửi Email/Zalo ZNS & thông báo Web tới ${count} khách hàng.`, 'success');
      } else {
        notify(
          `Đã kích hoạt nhắc hàng trên Web & lưu nhật ký cho ${count} khách (có thể bấm Zalo/Email hoặc gắn API key để gửi tự động).`,
          'success',
        );
      }
      return count;
    },
    [isAdmin, adminProducts, getAdminAuthHeaders, refreshAdminOpsData, notify],
  );

  const deleteRestockAlert = useCallback(
    async (alertId: string) => {
      if (!isAdmin) return;
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/restock-alerts/${encodeURIComponent(alertId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        notify(data.error || 'Không thể xóa đăng ký nhắc hàng.', 'error');
        return;
      }
      setRestockAlerts((prev) => prev.filter((a) => a.id !== alertId));
      notify('Đã xóa mục đăng ký nhắc hàng.', 'info');
    },
    [isAdmin, getAdminAuthHeaders, notify],
  );

  const sendCustomerNotification = useCallback(
    async (input: {
      event: CustomerNotificationEvent;
      channel?: NotificationChannel;
      recipientPhone?: string;
      recipientEmail?: string;
      recipientName?: string;
      orderCode?: string;
      waybillCode?: string;
      productName?: string;
      total?: number;
    }): Promise<CustomerNotificationLog | null> => {
      if (!isAdmin) return null;
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch('/api/notifications/customer', {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      });
      const data = (await resp.json().catch(() => ({}))) as { log?: CustomerNotificationLog; skipped?: boolean; error?: string };
      if (!resp.ok) {
        notify(data.error || 'Không thể gửi thông báo tới khách hàng.', 'error');
        return null;
      }
      await refreshAdminOpsData();
      if (data.log) {
        notify(`Đã gửi/ghi nhận thông báo (${data.log.deliveryMode === 'live' ? 'Đã gửi trực tiếp' : 'Lưu nhật ký ZNS/Email'}).`, 'success');
      }
      return data.log || null;
    },
    [isAdmin, getAdminAuthHeaders, refreshAdminOpsData, notify],
  );

  const saveVoucher = useCallback(
    async (voucher: Omit<Voucher, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'vouchers', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền chỉnh sửa voucher.', 'error');
        return;
      }
      const exists = adminVouchers.some((v) => v.id === voucher.id);
      const ref = doc(db, 'vouchers', voucher.id);
      const cleanCode = voucher.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      const cleanTitle = (voucher.title.trim() || cleanCode).slice(0, 100);
      const cleanDesc = (voucher.description || cleanTitle).trim().slice(0, 300);
      const cleanExpiresAt = voucher.expiresAt && voucher.expiresAt.trim().length >= 8
        ? voucher.expiresAt.trim().slice(0, 40)
        : '2028-12-31T23:59:59Z';
      const cleanDiscountValue = Math.min(10000000, Math.max(0, Number(voucher.discountValue) || 0));
      const cleanMinOrder = Math.min(50000000, Math.max(0, Number(voucher.minOrderAmount) || 0));
      const cleanMaxDiscount = Math.min(50000000, Math.max(0, Number(voucher.maxDiscountAmount) || 0));
      const cleanUsageLimit = Math.min(1000000, Math.max(1, Math.floor(Number(voucher.usageLimit) || 1)));
      const cleanUsedCount = Math.min(1000000, Math.max(0, Math.floor(Number(voucher.usedCount) || 0)));

      if (cleanCode.length < 3 || cleanTitle.length < 2) {
        notify('Mã voucher (tối thiểu 3 ký tự A-Z, 0-9) hoặc tiêu đề không hợp lệ.', 'error');
        return;
      }

      const writeVoucher = async () => {
        if (exists) {
          await updateDoc(ref, {
            code: cleanCode,
            title: cleanTitle,
            description: cleanDesc,
            discountType: voucher.discountType,
            discountValue: cleanDiscountValue,
            minOrderAmount: cleanMinOrder,
            maxDiscountAmount: cleanMaxDiscount,
            usageLimit: cleanUsageLimit,
            usedCount: cleanUsedCount,
            active: Boolean(voucher.active),
            expiresAt: cleanExpiresAt,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: voucher.id,
            code: cleanCode,
            title: cleanTitle,
            description: cleanDesc,
            discountType: voucher.discountType,
            discountValue: cleanDiscountValue,
            minOrderAmount: cleanMinOrder,
            maxDiscountAmount: cleanMaxDiscount,
            usageLimit: cleanUsageLimit,
            usedCount: cleanUsedCount,
            active: Boolean(voucher.active),
            expiresAt: cleanExpiresAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      };

      try {
        try {
          await writeVoucher();
        } catch (firstErr) {
          if (isFirestorePermissionError(firstErr) && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await writeVoucher();
          } else {
            throw firstErr;
          }
        }
        emitWs('voucher:updated', { code: cleanCode });
        await writeAuditLog(exists ? 'voucher.update' : 'voucher.create', 'voucher', voucher.id, `${exists ? 'Cập nhật' : 'Tạo'} voucher ${cleanCode}`);
        notify(exists ? 'Đã cập nhật voucher.' : 'Đã tạo voucher mới.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `vouchers/${voucher.id}`);
        notify(formatFirestoreUserError(err, 'Không thể lưu voucher.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, adminVouchers, emitWs, writeAuditLog, notify],
  );

  const deleteVoucher = useCallback(
    async (voucherId: string) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'vouchers', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền xóa voucher.', 'error');
        return;
      }
      try {
        await deleteDoc(doc(db, 'vouchers', voucherId));
        emitWs('voucher:updated', { voucherId });
        await writeAuditLog('voucher.delete', 'voucher', voucherId, `Xóa voucher ${voucherId}`);
        notify('Đã xóa voucher.', 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `vouchers/${voucherId}`);
        notify(formatFirestoreUserError(err, 'Không thể xóa voucher.'), 'error');
      }
    },
    [isAdmin, isBootstrapAdmin, adminRoleTitle, adminAllowedSections, emitWs, writeAuditLog, notify],
  );

  const toggleReviewVisibility = useCallback(
    async (reviewId: string, visible: boolean) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'reviews', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền kiểm duyệt đánh giá.', 'error');
        return;
      }
      try {
        await updateDoc(doc(db, 'reviews', reviewId), {
          visible,
          status: visible ? 'approved' : 'hidden',
          moderatedBy: user?.email || 'Quản lý',
          moderatedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        notify(visible ? 'Đã duyệt hiện đánh giá lên web.' : 'Đã ẩn đánh giá.', 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
        notify(formatFirestoreUserError(err, 'Không thể cập nhật đánh giá.'), 'error');
      }
    },
    [isAdmin, adminRoleTitle, isBootstrapAdmin, adminAllowedSections, user, notify],
  );

  const deleteReview = useCallback(
    async (reviewId: string) => {
      if (!isAdmin || !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'reviews', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền xóa đánh giá.', 'error');
        return;
      }
      try {
        await deleteDoc(doc(db, 'reviews', reviewId));
        notify('Đã xóa đánh giá.', 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
        notify(formatFirestoreUserError(err, 'Không thể xóa đánh giá.'), 'error');
      }
    },
    [isAdmin, adminRoleTitle, isBootstrapAdmin, adminAllowedSections, notify],
  );

  const addAdminMember = useCallback(
    async (member: {
      uid: string;
      email: string;
      displayName: string;
      roleTitle: RoleTitle;
      allowedSections?: string[];
    }) => {
      if (!isBootstrapAdmin) {
        throw new Error('Chỉ chủ sở hữu hệ thống mới được cấp quyền quản lý.');
      }
      const targetUid = member.uid.trim();
      const ref = doc(db, 'admins', targetUid);
      const cleanSections = Array.isArray(member.allowedSections)
        ? normalizeAllowedSections(member.allowedSections) || []
        : undefined;
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            email: member.email.trim(),
            displayName: member.displayName.trim().slice(0, 80),
            roleTitle: member.roleTitle,
            ...(cleanSections !== undefined ? { allowedSections: cleanSections.slice(0, 25) } : {}),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            uid: targetUid,
            email: member.email.trim(),
            displayName: member.displayName.trim().slice(0, 80),
            roleTitle: member.roleTitle,
            ...(cleanSections !== undefined ? { allowedSections: cleanSections.slice(0, 25) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await writeAuditLog('admin.grant', 'admin', targetUid, `Đồng bộ quyền ${member.roleTitle} cho ${member.email}`);
        notify(`Đã đồng bộ quyền ${member.roleTitle} cho ${member.displayName}.`, 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `admins/${member.uid}`);
        throw new Error(formatFirestoreUserError(err, 'Không thể cấp quyền quản lý.'));
      }
    },
    [isBootstrapAdmin, writeAuditLog, notify],
  );

  const updateAdminMemberRole = useCallback(
    async (
      memberUid: string,
      nextRole: RoleTitle,
      meta?: { email?: string; displayName?: string; prevRole?: RoleTitle },
    ) => {
      const targetUid = memberUid.trim();
      const matched = adminMembers.find((m) => m.uid === targetUid);
      const targetEmail = (meta?.email || matched?.email || '').trim();
      const targetName = (meta?.displayName || matched?.displayName || targetEmail || targetUid).trim();
      const prevRole = meta?.prevRole || matched?.roleTitle;
      const check = canDeleteStaffMember(
        { uid: targetUid, email: targetEmail },
        { uid: user?.uid, email: user?.email, isBootstrapAdmin },
        BOOTSTRAP_ADMIN_EMAIL,
      );
      if (!check.allowed) {
        const msg = check.reason || 'Không thể chỉnh sửa vai trò tài khoản này.';
        notify(msg, 'error');
        throw new Error(msg);
      }
      if (prevRole === nextRole) return;
      const roleLabels: Record<RoleTitle, string> = {
        owner: 'Chủ sở hữu',
        manager: 'Quản lý',
        staff: 'Nhân viên',
      };
      try {
        await updateDoc(doc(db, 'admins', targetUid), {
          roleTitle: nextRole,
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'admin.role_update',
          'admin',
          targetUid,
          `Đổi vai trò ${targetName}${targetEmail ? ` (${targetEmail})` : ''}: ${prevRole ? roleLabels[prevRole] : 'cũ'} → ${roleLabels[nextRole]}`,
        );
        notify(`Đã đổi vai trò của ${targetName} thành ${roleLabels[nextRole]}.`, 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `admins/${targetUid}`);
        const msg = formatFirestoreUserError(err, 'Không thể cập nhật vai trò nhân viên.');
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [adminMembers, isBootstrapAdmin, user?.uid, user?.email, writeAuditLog, notify],
  );

  const removeAdminMember = useCallback(
    async (memberUid: string, meta?: { email?: string; displayName?: string }) => {
      const targetUid = memberUid.trim();
      const targetEmail = (meta?.email || adminMembers.find((m) => m.uid === targetUid)?.email || '').trim();
      const targetName = (meta?.displayName || adminMembers.find((m) => m.uid === targetUid)?.displayName || targetEmail || targetUid).trim();
      const check = canDeleteStaffMember(
        { uid: targetUid, email: targetEmail },
        { uid: user?.uid, email: user?.email, isBootstrapAdmin },
        BOOTSTRAP_ADMIN_EMAIL,
      );
      if (!check.allowed) {
        const msg = check.reason || 'Không thể xóa tài khoản nhân viên này.';
        notify(msg, 'error');
        throw new Error(msg);
      }
      try {
        await deleteDoc(doc(db, 'admins', targetUid));
        await writeAuditLog(
          'admin.revoke',
          'admin',
          targetUid,
          `Xóa tài khoản quản trị: ${targetName}${targetEmail ? ` (${targetEmail})` : ''}`,
        );
        notify(`Đã xóa tài khoản nhân viên ${targetName}.`, 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
        const msg = formatFirestoreUserError(err, 'Không thể xóa tài khoản nhân viên.');
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [adminMembers, isBootstrapAdmin, user?.uid, user?.email, writeAuditLog, notify],
  );

  const addAdminExpense = useCallback(
    async (input: { date: string; category: AdminExpenseCategory; amount: number; note: string }) => {
      if (!canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'analytics', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền ghi chi phí vận hành.', 'error');
        return;
      }
      const amount = Math.round(Number(input.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 500_000_000) {
        notify('Số tiền chi phí không hợp lệ.', 'error');
        return;
      }
      const dateStr = input.date.trim().slice(0, 20);
      if (dateStr.length < 8) {
        notify('Vui lòng chọn ngày chi phí hợp lệ.', 'error');
        return;
      }
      const id = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const actorName = (profile?.displayName || user?.displayName || user?.email || 'Quản lý').slice(0, 80);
      try {
        await setDoc(doc(db, 'adminExpenses', id), {
          id,
          date: dateStr,
          category: input.category,
          amount,
          note: input.note.trim().slice(0, 240),
          actorName,
          createdAt: serverTimestamp(),
        });
        await writeAuditLog('expense.create', 'expense', id, `Ghi chi phí ${input.category}: ${amount.toLocaleString('vi-VN')}đ`);
        notify('Đã lưu khoản chi phí vận hành.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `adminExpenses/${id}`);
        notify(formatFirestoreUserError(err, 'Không thể lưu khoản chi phí.'), 'error');
      }
    },
    [isBootstrapAdmin, adminRoleTitle, adminAllowedSections, profile, user, writeAuditLog, notify],
  );

  const deleteAdminExpense = useCallback(
    async (expenseId: string) => {
      if (!canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'analytics', adminAllowedSections)) {
        notify('Bạn chưa được cấp quyền xoá chi phí vận hành.', 'error');
        return;
      }
      try {
        await deleteDoc(doc(db, 'adminExpenses', expenseId));
        await writeAuditLog('expense.delete', 'expense', expenseId, `Xoá chi phí ${expenseId}`);
        notify('Đã xoá khoản chi phí.', 'info');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `adminExpenses/${expenseId}`);
        notify(formatFirestoreUserError(err, 'Không thể xoá khoản chi phí.'), 'error');
      }
    },
    [isBootstrapAdmin, adminRoleTitle, adminAllowedSections, writeAuditLog, notify],
  );

  const saveOrderInternalMeta = useCallback(
    async (input: { orderId: string; internalNote: string; internalPinned: boolean; followUpAt: string }) => {
      if (!isAdmin || !user) return;
      const orderId = input.orderId.trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(orderId)) {
        notify('Mã đơn không hợp lệ để lưu ghi chú nội bộ.', 'error');
        return;
      }
      const existing = orderInternalMetaMap[orderId];
      const actorName = (profile?.displayName || user.displayName || user.email || 'Quản lý').slice(0, 80);
      try {
        await setDoc(doc(db, 'orderInternalMeta', orderId), {
          orderId,
          internalNote: input.internalNote.trim().slice(0, 500),
          internalPinned: Boolean(input.internalPinned),
          followUpAt: input.followUpAt.trim().slice(0, 40),
          processedByUid: (existing?.processedByUid || user.uid).slice(0, 128),
          processedByName: (existing?.processedByName || actorName).slice(0, 80),
          updatedAt: serverTimestamp(),
        });
        notify('Đã lưu ghi chú nội bộ cho đơn hàng.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `orderInternalMeta/${orderId}`);
        notify(formatFirestoreUserError(err, 'Không thể lưu ghi chú đơn hàng.'), 'error');
      }
    },
    [isAdmin, user, profile, orderInternalMetaMap, notify],
  );

  const saveCustomerInternalNote = useCallback(
    async (input: { phoneKey: string; note: string; pinned: boolean; usualSize: string; tags: string[] }) => {
      if (!isAdmin) return;
      const cleanKey = normalizePhoneForLookup(input.phoneKey);
      if (!cleanKey || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanKey)) {
        notify('Số điện thoại khách hàng không hợp lệ để ghim ghi chú.', 'error');
        return;
      }
      try {
        await setDoc(doc(db, 'customerInternalNotes', cleanKey), {
          phoneKey: cleanKey,
          note: input.note.trim().slice(0, 500),
          pinned: Boolean(input.pinned),
          usualSize: input.usualSize.trim().slice(0, 16),
          tags: sanitizeCustomerTags(input.tags),
          updatedAt: serverTimestamp(),
        });
        notify('Đã lưu ghi chú nội bộ khách hàng.', 'success');
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `customerInternalNotes/${cleanKey}`);
        notify(formatFirestoreUserError(err, 'Không thể lưu ghi chú khách hàng.'), 'error');
      }
    },
    [isAdmin, notify],
  );

  const sendDailyDigestAlert = useCallback(
    async (kind: 'daily_digest' | 'cod_risk' | 'low_stock', title: string, lines: string[]) => {
      if (!isAdmin) return;
      try {
        const resp = await fetch('/api/notifications/daily-digest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) },
          body: JSON.stringify({ kind, title, lines }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          sentTelegram?: boolean;
          sentWebhook?: boolean;
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Không thể gửi cảnh báo.');
        }
        if (data.sentTelegram || data.sentWebhook) {
          const targets = [data.sentTelegram ? 'Telegram' : '', data.sentWebhook ? 'Webhook' : '']
            .filter(Boolean)
            .join(' & ');
          notify(`Đã gửi báo cáo qua ${targets}.`, 'success');
        } else {
          notify('Chưa cấu hình Telegram Bot hoặc Webhook trong máy chủ. Hãy dùng nút "Sao chép Zalo" để gửi nhanh.', 'info');
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Lỗi gửi báo cáo Telegram/Webhook.', 'error');
      }
    },
    [isAdmin, getAdminAuthHeaders, notify],
  );

  const combinedAdminOrders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of guestOrders) map.set(o.id, o);
    for (const o of adminOrders) map.set(o.id, o);
    return Array.from(map.values()).sort((a, b) => getOrderTimestampValue(b) - getOrderTimestampValue(a));
  }, [adminOrders, guestOrders]);

  const value: AppContextValue = {
    authReady,
    user,
    profile,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    adminAllowedSections,
    adminRoleChecked,
    refreshAdminPermissions,
    wsConnected,
    activeDevices,
    toasts,
    notify,
    dismissToast,
    darkMode,
    toggleDarkMode,
    lang,
    setLang,
    isCartAbandoned,
    dismissAbandonedBanner,
    products,
    vouchers: syncedVouchers,
    reviews,
    catalogLoading,
    adminProducts,
    adminVouchers: syncedAdminVouchers,
    adminOrders: combinedAdminOrders,
    adminReviews,
    adminMembers,
    returnRequests: combinedReturnRequests,
    inventoryLogs,
    auditLogs,
    adminExpenses,
    orderInternalMetaMap,
    customerInternalNotesMap,
    storedChatRooms,
    uniformRequests,
    restockAlerts,
    customerNotifications,
    inAppNotifications,
    unreadInAppCount: inAppNotifications.filter((n) => !n.read).length,
    markInAppNotificationsRead,
    notifyServiceConfig,
    refreshAdminOpsData,
    cart,
    cartCount: countCartQuantity(cart),
    cartDrawerOpen,
    setCartDrawerOpen,
    giftWrap,
    setGiftWrap,
    giftMessage,
    setGiftMessage,
    myOrders,
    myReturnRequests,
    savedAddresses,
    appliedVoucherCode,
    appliedVoucher,
    bestVoucher,
    personalVouchers,
    loyaltyStatus,
    tierBenefits,
    applyVoucherCode,
    applyBestVoucher,
    clearVoucher,
    refreshPersonalVouchers,
    claimBirthdayGift,
    wishlistIds,
    toggleWishlist,
    recentlyViewedIds,
    markProductViewed,
    flashSale,
    saveFlashSale,
    shopInfo,
    saveShopInfo,
    quickReplies,
    saveQuickReplies,
    chatMessages,
    chatThreads,
    activeChatRoom,
    joinChatRoom,
    sendChatMessage,
    soundEnabled,
    toggleSound,
    unreadOrdersCount,
    clearUnreadOrders,
    notificationsEnabled,
    requestNotificationPermission,
    signInWithGoogle,
    logout,
    saveUserProfile,
    applyReferralCode,
    saveAddress,
    deleteAddress,
    setDefaultAddress,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    latestPaymentEvent,
    createPaymentSession,
    placeOrder,
    checkCodRisk,
    submitUniformRequest,
    subscribeRestockAlert,
    restockSubscribedKeys,
    lookupPublicOrders,
    cancelOrder,
    submitReturnRequest,
    submitGuestReturnRequest,
    submitReview,
    saveProduct,
    deleteProduct,
    recordInventoryAdjustment,
    updateOrderStatus,
    attachOrderPackingProof,
    deleteOrder,
    createOrderWaybill,
    syncOrderWaybillStatus,
    updateReturnRequestStatus,
    updateUniformRequestStatus,
    notifyRestockAlerts,
    deleteRestockAlert,
    sendCustomerNotification,
    saveVoucher,
    deleteVoucher,
    toggleReviewVisibility,
    deleteReview,
    getAdminAuthHeaders,
    adminDeviceId,
    rotateAdminDeviceId,
    addAdminMember,
    updateAdminMemberRole,
    removeAdminMember,
    addAdminExpense,
    deleteAdminExpense,
    saveOrderInternalMeta,
    saveCustomerInternalNote,
    sendDailyDigestAlert,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
