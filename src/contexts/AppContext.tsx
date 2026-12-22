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
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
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
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import { SEED_PRODUCTS, SEED_REVIEWS, SEED_VOUCHERS } from '../data/seedCatalog';
import {
  calculateOrderTotals,
  countCartQuantity,
  evaluateVoucher,
  generateOrderCode,
  generateReferralCode,
  slugifyCartItemId,
  variantStockKey,
} from '../utils/commerce';
import type {
  AdminMember,
  AuditLog,
  CartItem,
  ChatMessage,
  ChatThreadSummary,
  FlashSaleSettings,
  InventoryLog,
  Lang,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentSessionResponse,
  PaymentStatus,
  Product,
  RealtimeEvent,
  ReturnRequest,
  ReturnRequestStatus,
  Review,
  RoleTitle,
  SavedAddress,
  SizeOption,
  StoredChatRoom,
  UserProfile,
  Voucher,
} from '../types';

const GUEST_CART_KEY = 'soi_studio_guest_cart_v1';
const GUEST_WISHLIST_KEY = 'soi_studio_wishlist_v1';
const RECENT_VIEWED_KEY = 'soi_studio_recent_v1';
const ADMIN_SOUND_KEY = 'soi_studio_admin_sound_v1';
const THEME_KEY = 'soi_studio_theme_v1';
const LANG_KEY = 'soi_studio_lang_v1';
const CART_TS_KEY = 'soi_studio_cart_ts_v1';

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
  adminRoleChecked: boolean;
  wsConnected: boolean;
  activeDevices: number;
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;

  // Storefront preferences (Theme, Language, Abandoned cart)
  darkMode: boolean;
  toggleDarkMode: () => void;
  lang: Lang;
  setLang: (lang: Lang) => void;
  isCartAbandoned: boolean;
  dismissAbandonedBanner: () => void;

  // Catalog (public, seeded if DB empty)
  products: Product[];
  vouchers: Voucher[];
  reviews: Review[];
  catalogFromSeed: boolean;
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
  storedChatRooms: StoredChatRoom[];

  // Cart & Orders
  cart: CartItem[];
  cartCount: number;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  myOrders: Order[];
  myReturnRequests: ReturnRequest[];
  savedAddresses: SavedAddress[];
  appliedVoucherCode: string;
  appliedVoucher: Voucher | null;
  applyVoucherCode: (code: string) => { ok: boolean; message: string };
  clearVoucher: () => void;

  // Wishlist, Recently Viewed, Flash Sale, Support Chat, Alerts
  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  recentlyViewedIds: string[];
  markProductViewed: (productId: string) => void;
  flashSale: FlashSaleSettings | null;
  saveFlashSale: (settings: Omit<FlashSaleSettings, 'id' | 'updatedAt'>) => Promise<void>;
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
  saveUserProfile: (patch: { displayName: string; phone: string; address: string }) => Promise<void>;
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
  createPaymentSession: (paymentMethod: PaymentMethod, orderCode: string) => Promise<PaymentSessionResponse>;
  placeOrder: (input: {
    customerName: string;
    customerPhone: string;
    shippingAddress: string;
    note: string;
    paymentMethod: PaymentMethod;
    paymentRef?: string;
    paymentStatus?: PaymentStatus;
    orderCode?: string;
    referralCode?: string;
  }) => Promise<Order>;
  cancelOrder: (orderId: string) => Promise<void>;
  submitReturnRequest: (input: {
    order: Order;
    type: 'exchange' | 'return';
    reason: string;
    requestedSize?: string;
    imageUrl?: string;
  }) => Promise<void>;
  submitReview: (input: {
    productId: string;
    rating: number;
    comment: string;
    sizePurchased: SizeOption;
    imageUrl?: string;
  }) => Promise<void>;

  // Admin actions
  seedCatalogToFirestore: () => Promise<void>;
  saveProduct: (product: Omit<Product, 'createdAt' | 'updatedAt' | 'ratingAvg' | 'ratingCount'> & { ratingAvg?: number; ratingCount?: number }) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  recordInventoryAdjustment: (input: {
    productId: string;
    delta: number;
    type: 'restock' | 'adjust' | 'return';
    reason: string;
  }) => Promise<void>;
  updateOrderStatus: (orderId: string, status: OrderStatus, paymentStatus: PaymentStatus, trackingNote: string) => Promise<void>;
  updateReturnRequestStatus: (requestId: string, status: ReturnRequestStatus, adminNote: string) => Promise<void>;
  saveVoucher: (voucher: Omit<Voucher, 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteVoucher: (voucherId: string) => Promise<void>;
  toggleReviewVisibility: (reviewId: string, visible: boolean) => Promise<void>;
  deleteReview: (reviewId: string) => Promise<void>;
  addAdminMember: (member: { uid: string; email: string; displayName: string; roleTitle: RoleTitle }) => Promise<void>;
  removeAdminMember: (uid: string) => Promise<void>;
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
  const [adminRoleChecked, setAdminRoleChecked] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'vi';
    } catch {
      return 'vi';
    }
  });
  const [abandonedDismissed, setAbandonedDismissed] = useState(false);

  const [publicProducts, setPublicProducts] = useState<Product[]>([]);
  const [publicVouchers, setPublicVouchers] = useState<Voucher[]>([]);
  const [publicReviews, setPublicReviews] = useState<Review[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminVouchers, setAdminVouchers] = useState<Voucher[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [adminReviews, setAdminReviews] = useState<Review[]>([]);
  const [adminMembers, setAdminMembers] = useState<AdminMember[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [storedChatRooms, setStoredChatRooms] = useState<StoredChatRoom[]>([]);

  const [cart, setCart] = useState<CartItem[]>(() => loadGuestCart());
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [myReturnRequests, setMyReturnRequests] = useState<ReturnRequest[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => loadStringArray(GUEST_WISHLIST_KEY));
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => loadStringArray(RECENT_VIEWED_KEY));
  const [flashSale, setFlashSale] = useState<FlashSaleSettings | null>(null);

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
  const wsRef = useRef<WebSocket | null>(null);
  const isAdminRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  const activeChatRoomRef = useRef('');
  const lastJoinRef = useRef<{ roomId: string; role: 'customer' | 'admin'; name: string } | null>(null);
  const adminOrderIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => { isAdminRef.current = isAdmin; }, [isAdmin]);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);
  useEffect(() => { activeChatRoomRef.current = activeChatRoom; }, [activeChatRoom]);

  const isBootstrapAdmin = Boolean(
    user && user.emailVerified && user.email === BOOTSTRAP_ADMIN_EMAIL,
  );

  // Sync dark mode class on <html> (keep /admin portal unaffected)
  useEffect(() => {
    const isAdminPath = window.location.pathname.startsWith('/admin');
    document.documentElement.classList.toggle('store-dark', darkMode && !isAdminPath);
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage error
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore storage error
    }
  }, []);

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

  const notify = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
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
      emitWs('chat:send', { roomId, text: clean, senderRole, senderName });

      // Persist signed-in customer chat rooms in Firestore for durability across server restarts
      if (user && roomId.startsWith('cust_') && (isAdmin || roomId === `cust_${user.uid}`)) {
        const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const ts = Date.now();
        setDoc(doc(db, 'chatRooms', roomId), {
          roomId,
          customerName: senderRole === 'customer' ? senderName.slice(0, 80) : (storedChatRooms.find((r) => r.roomId === roomId)?.customerName || 'Khách hàng'),
          lastMessage: clean,
          lastTimestamp: ts,
          updatedAt: serverTimestamp(),
        }).catch((err) => console.warn('Chat room sync failed:', err));
        setDoc(doc(db, 'chatRooms', roomId, 'messages', msgId), {
          id: msgId,
          roomId,
          senderRole,
          senderName: senderName.slice(0, 80),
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

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!closed) {
          setWsConnected(true);
          if (lastJoinRef.current) {
            socket.send(JSON.stringify({
              type: 'chat:join',
              payload: lastJoinRef.current,
              timestamp: Date.now(),
            }));
          }
        }
      };
      socket.onclose = () => {
        if (!closed) {
          setWsConnected(false);
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
      socket.onerror = () => {
        socket.close();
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
                showBrowserNotification('SỢI Studio — Đơn hàng mới', `Mã đơn ${code} vừa được đặt.`);
              }
            }
          } else if (msg.type === 'order:status_changed') {
            const code = typeof msg.payload.orderCode === 'string' ? msg.payload.orderCode : '';
            if (code) {
              notify(`Đơn ${code} đã cập nhật trạng thái.`, 'info');
              if (!isAdminRef.current) {
                showBrowserNotification('SỢI Studio — Cập nhật đơn hàng', `Đơn ${code} vừa đổi trạng thái.`);
              }
            }
          } else if (msg.type === 'chat:history' && Array.isArray(msg.payload.messages)) {
            const roomId = typeof msg.payload.roomId === 'string' ? msg.payload.roomId : '';
            if (!roomId || roomId === activeChatRoomRef.current) {
              setChatMessages(msg.payload.messages as ChatMessage[]);
            }
          } else if (msg.type === 'chat:message') {
            const rawMsg =
              msg.payload.message && typeof msg.payload.message === 'object'
                ? msg.payload.message
                : msg.payload;
            const chatMsg = rawMsg as unknown as ChatMessage;
            if (chatMsg && typeof chatMsg.id === 'string') {
              if (!activeChatRoomRef.current || chatMsg.roomId === activeChatRoomRef.current) {
                setChatMessages((prev) =>
                  prev.some((m) => m.id === chatMsg.id) ? prev : [...prev.slice(-79), chatMsg],
                );
              }
              if (isAdminRef.current && chatMsg.senderRole === 'customer' && soundEnabledRef.current) {
                playNewOrderChime();
              }
            }
          } else if (msg.type === 'chat:threads' && Array.isArray(msg.payload.threads)) {
            setChatThreads(msg.payload.threads as ChatThreadSummary[]);
          }
        } catch {
          // ignore malformed payload
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [notify]);

  // Auth listener & role check
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAdminRoleChecked(false);
      if (!nextUser) {
        setProfile(null);
        setIsAdmin(false);
        setAdminRoleTitle('staff');
        setAdminRoleChecked(true);
        setAuthReady(true);
        setMyOrders([]);
        setMyReturnRequests([]);
        setSavedAddresses([]);
        setCart(loadGuestCart());
        setWishlistIds(loadStringArray(GUEST_WISHLIST_KEY));
        return;
      }

      const isBoot = nextUser.emailVerified && nextUser.email === BOOTSTRAP_ADMIN_EMAIL;
      let roleAdmin = isBoot;
      let resolvedRole: RoleTitle = isBoot ? 'owner' : 'staff';
      if (!roleAdmin && nextUser.emailVerified) {
        try {
          const snap = await getDoc(doc(db, 'admins', nextUser.uid));
          if (snap.exists()) {
            roleAdmin = true;
            const data = snap.data() as AdminMember;
            resolvedRole = data.roleTitle || 'staff';
          }
        } catch {
          roleAdmin = false;
        }
      }
      setIsAdmin(roleAdmin);
      setAdminRoleTitle(resolvedRole);
      setAdminRoleChecked(true);
      setAuthReady(true);

      // Ensure user profile exists on first sign-in
      if (nextUser.emailVerified) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const existingSnap = await getDoc(userRef);
          if (!existingSnap.exists()) {
            const initial: UserProfile = {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'Khách hàng').slice(0, 80),
              email: nextUser.email || '',
              phone: '',
              address: '',
              photoURL: nextUser.photoURL || '',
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
          handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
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
                quantity: Math.min(20, Math.max(1, item.quantity)),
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

    return () => {
      unsubProd();
      unsubVouch();
      unsubRev();
      unsubFlash();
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
      (err) => handleFirestoreError(err, OperationType.LIST, cartPath),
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
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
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

  // Firestore real-time history listener for active persisted chat room (cust_*)
  useEffect(() => {
    if (!uid || !activeChatRoom || !activeChatRoom.startsWith('cust_')) return;
    if (!isAdmin && activeChatRoom !== `cust_${uid}`) return;
    const unsub = onSnapshot(
      query(collection(db, 'chatRooms', activeChatRoom, 'messages'), limit(80)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as ChatMessage);
        rows.sort((a, b) => a.timestamp - b.timestamp);
        if (rows.length > 0) {
          setChatMessages((prev) => {
            const byId = new Map<string, ChatMessage>();
            for (const m of prev) {
              if (m.roomId === activeChatRoom) byId.set(m.id, m);
            }
            for (const m of rows) byId.set(m.id, m);
            return Array.from(byId.values()).sort((a, b) => a.timestamp - b.timestamp).slice(-80);
          });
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
      setAdminReviews([]);
      setAdminMembers([]);
      setReturnRequests([]);
      setInventoryLogs([]);
      setAuditLogs([]);
      setStoredChatRooms([]);
      return;
    }

    const u1 = onSnapshot(
      query(collection(db, 'products'), limit(100)),
      (s) => setAdminProducts(s.docs.map((d) => d.data() as Product)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
    );
    const u2 = onSnapshot(
      query(collection(db, 'vouchers'), limit(60)),
      (s) => setAdminVouchers(s.docs.map((d) => d.data() as Voucher)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'vouchers'),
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
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
    const u4 = onSnapshot(
      query(collection(db, 'reviews'), limit(150)),
      (s) => setAdminReviews(s.docs.map((d) => d.data() as Review)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviews'),
    );
    const u5 = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (s) => setAdminMembers(s.docs.map((d) => d.data() as AdminMember)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'admins'),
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
      query(collection(db, 'inventoryLogs'), limit(120)),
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
    if (isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager') {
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
    }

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
    };
  }, [authReady, isAdmin, isBootstrapAdmin, adminRoleTitle, uid]);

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

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const exists = wishlistIds.includes(productId);
      if (!user) {
        setWishlistIds((prev) =>
          exists ? prev.filter((id) => id !== productId) : [productId, ...prev.slice(0, 39)],
        );
        notify(exists ? 'Đã bỏ khỏi danh sách yêu thích.' : 'Đã lưu vào Yêu thích.', 'info');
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
        handleFirestoreError(err, exists ? OperationType.DELETE : OperationType.CREATE, path);
      }
    },
    [wishlistIds, user, notify],
  );

  const markProductViewed = useCallback((productId: string) => {
    setRecentlyViewedIds((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 8));
  }, []);

  const saveFlashSale = useCallback(
    async (settings: Omit<FlashSaleSettings, 'id' | 'updatedAt'>) => {
      if (!isAdmin) return;
      try {
        await setDoc(doc(db, 'settings', 'store'), {
          id: 'store',
          enabled: settings.enabled,
          title: settings.title.trim().slice(0, 120),
          voucherCode: settings.voucherCode.trim().toUpperCase().slice(0, 32),
          discountLabel: settings.discountLabel.trim().slice(0, 40),
          endsAt: settings.endsAt.trim().slice(0, 40),
          updatedAt: serverTimestamp(),
        });
        emitWs('flashsale:updated', { enabled: settings.enabled, title: settings.title });
        await writeAuditLog('flashsale.update', 'settings', 'store', `${settings.enabled ? 'Bật' : 'Tắt'} Flash Sale: ${settings.title}`);
        notify('Đã cập nhật cấu hình Flash Sale.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/store');
      }
    },
    [isAdmin, emitWs, writeAuditLog, notify],
  );

  const catalogFromSeed = publicProducts.length === 0;
  const products = catalogFromSeed ? SEED_PRODUCTS : publicProducts;
  const vouchers = publicVouchers.length === 0 ? SEED_VOUCHERS : publicVouchers;
  const reviews = publicReviews.length === 0 ? SEED_REVIEWS : publicReviews;

  const appliedVoucher = useMemo(() => {
    if (!appliedVoucherCode) return null;
    const upper = appliedVoucherCode.toUpperCase();
    return vouchers.find((v) => v.code.toUpperCase() === upper) || null;
  }, [appliedVoucherCode, vouchers]);

  const applyVoucherCode = useCallback(
    (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) return { ok: false, message: 'Vui lòng nhập mã giảm giá.' };
      const match = vouchers.find((v) => v.code.toUpperCase() === normalized);
      const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
      const check = evaluateVoucher(match, subtotal);
      if (!check.valid) {
        return { ok: false, message: check.reason || 'Mã giảm giá không hợp lệ.' };
      }
      setAppliedVoucherCode(normalized);
      return { ok: true, message: `Đã áp dụng mã ${normalized}.` };
    },
    [cart, vouchers],
  );

  const clearVoucher = useCallback(() => setAppliedVoucherCode(''), []);

  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      notify(`Xin chào, ${cred.user.displayName || cred.user.email}.`, 'success');
      return cred.user;
    } catch (err) {
      console.error('Sign in failed:', err);
      notify('Đăng nhập Google chưa hoàn tất. Vui lòng thử lại.', 'error');
      return null;
    }
  }, [notify]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setAppliedVoucherCode('');
    notify('Đã đăng xuất an toàn.', 'info');
  }, [notify]);

  const saveUserProfile = useCallback(
    async (patch: { displayName: string; phone: string; address: string }) => {
      if (!user) throw new Error('Vui lòng đăng nhập.');
      const ref = doc(db, 'users', user.uid);
      try {
        await updateDoc(ref, {
          displayName: patch.displayName.trim().slice(0, 80),
          phone: patch.phone.trim().slice(0, 20),
          address: patch.address.trim().slice(0, 260),
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev ? { ...prev, ...patch } : null,
        );
        notify('Đã cập nhật thông tin giao hàng.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, notify],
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
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        return { ok: false, message: 'Không thể áp dụng mã giới thiệu lúc này.' };
      }
    },
    [user, profile, notify],
  );

  const saveAddress = useCallback(
    async (addr: Omit<SavedAddress, 'updatedAt'>) => {
      if (!user) throw new Error('Vui lòng đăng nhập.');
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
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/addresses/${addrId}`);
      }
    },
    [user, savedAddresses, notify],
  );

  const deleteAddress = useCallback(
    async (addrId: string) => {
      if (!user) return;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'addresses', addrId));
        notify('Đã xóa địa chỉ.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/addresses/${addrId}`);
      }
    },
    [user, notify],
  );

  const setDefaultAddress = useCallback(
    async (addrId: string) => {
      if (!user) return;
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
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/addresses/${addrId}`);
      }
    },
    [user, savedAddresses, notify],
  );

  const addToCart = useCallback(
    async (product: Product, size: SizeOption, color: string, qty = 1, imageUrlOverride?: string) => {
      const id = slugifyCartItemId(product.id, size, color);
      const chosenImg = imageUrlOverride || product.imageUrl;
      const existingItem = cart.find((i) => i.id === id);
      const nextQty = Math.min(20, (existingItem?.quantity || 0) + Math.max(1, qty));

      if (!user) {
        setCart((prev) => {
          if (existingItem) {
            return prev.map((i) => (i.id === id ? { ...i, quantity: nextQty, imageUrl: chosenImg } : i));
          }
          return [
            ...prev,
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
        });
        notify(`Đã thêm ${product.name} (${size}) vào giỏ.`, 'success');
        setCartDrawerOpen(true);
        return;
      }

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
        const now = Date.now();
        setCartUpdatedAt(now);
        setAbandonedDismissed(false);
        try { localStorage.setItem(CART_TS_KEY, String(now)); } catch { /* ignore */ }
        notify(`Đã thêm ${product.name} (${size}) vào giỏ.`, 'success');
        setCartDrawerOpen(true);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, itemPath);
      }
    },
    [cart, user, notify],
  );

  const updateCartQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      if (quantity <= 0) {
        if (!user) {
          setCart((prev) => prev.filter((i) => i.id !== itemId));
          return;
        }
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'cartItems', itemId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cartItems/${itemId}`);
        }
        return;
      }
      const clamped = Math.min(20, quantity);
      if (!user) {
        setCart((prev) => prev.map((i) => (i.id === itemId ? { ...i, quantity: clamped } : i)));
        return;
      }
      try {
        await updateDoc(doc(db, 'users', user.uid, 'cartItems', itemId), {
          quantity: clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/cartItems/${itemId}`);
      }
    },
    [user],
  );

  const removeFromCart = useCallback(
    async (itemId: string) => {
      await updateCartQuantity(itemId, 0);
    },
    [updateCartQuantity],
  );

  const clearCart = useCallback(async () => {
    if (!user) {
      setCart([]);
      localStorage.removeItem(GUEST_CART_KEY);
      return;
    }
    try {
      const batch = writeBatch(db);
      for (const item of cart) {
        batch.delete(doc(db, 'users', user.uid, 'cartItems', item.id));
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cartItems`);
    }
  }, [user, cart]);

  const createPaymentSession = useCallback(
    async (paymentMethod: PaymentMethod, orderCode: string): Promise<PaymentSessionResponse> => {
      const resp = await fetch('/api/payments/create-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((i) => ({ price: i.price, quantity: i.quantity })),
          voucher: appliedVoucher,
          paymentMethod,
          orderCode,
        }),
      });
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Không thể tạo phiên thanh toán.');
      }
      return resp.json() as Promise<PaymentSessionResponse>;
    },
    [cart, appliedVoucher],
  );

  const placeOrder = useCallback(
    async (input: {
      customerName: string;
      customerPhone: string;
      shippingAddress: string;
      note: string;
      paymentMethod: PaymentMethod;
      paymentRef?: string;
      paymentStatus?: PaymentStatus;
      orderCode?: string;
      referralCode?: string;
    }): Promise<Order> => {
      if (!user || !user.emailVerified) {
        throw new Error('Vui lòng đăng nhập Google để đặt hàng.');
      }
      if (cart.length === 0) {
        throw new Error('Giỏ hàng đang trống.');
      }
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const orderCode = input.orderCode || generateOrderCode();
      const totals = calculateOrderTotals(cart, appliedVoucher);
      const cleanRef = (input.referralCode || '').trim().toUpperCase().slice(0, 32);
      const orderData: Order = {
        id: orderId,
        orderCode,
        userId: user.uid,
        customerName: input.customerName.trim().slice(0, 80),
        customerEmail: (user.email || '').slice(0, 160),
        customerPhone: input.customerPhone.replace(/\s+/g, '').slice(0, 20),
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
        subtotal: totals.subtotal,
        comboDiscount: totals.comboDiscount,
        discount: totals.discount,
        shippingFee: totals.shippingFee,
        total: totals.total,
        voucherCode: appliedVoucher && !totals.voucherError ? appliedVoucher.code : '',
        ...(cleanRef ? { referralCode: cleanRef } : {}),
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentMethod === 'cod' ? 'unpaid' : input.paymentStatus || 'paid',
        paymentRef: input.paymentMethod === 'cod' ? '' : input.paymentRef || '',
        status: 'pending',
        trackingNote: input.paymentMethod === 'cod' ? 'Thanh toán khi nhận hàng (COD)' : 'Đã xác nhận thanh toán trực tuyến',
      };

      try {
        await setDoc(doc(db, 'orders', orderId), {
          ...orderData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await clearCart();
        setAppliedVoucherCode('');
        emitWs('order:created', { orderCode, total: orderData.total });
        notify(`Đặt hàng ${orderCode} thành công!`, 'success');
        return orderData;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
      }
    },
    [user, cart, appliedVoucher, clearCart, emitWs, notify],
  );

  const cancelOrder = useCallback(
    async (orderId: string) => {
      try {
        await updateDoc(doc(db, 'orders', orderId), {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
        emitWs('order:status_changed', { orderCode: orderId, status: 'cancelled' });
        notify('Đã hủy đơn hàng.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
      }
    },
    [emitWs, notify],
  );

  const submitReturnRequest = useCallback(
    async (input: {
      order: Order;
      type: 'exchange' | 'return';
      reason: string;
      requestedSize?: string;
      imageUrl?: string;
    }) => {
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
          ...(input.imageUrl ? { imageUrl: input.imageUrl.trim().slice(0, 500) } : {}),
          status: 'pending',
          adminNote: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(`Đã gửi yêu cầu ${input.type === 'exchange' ? 'đổi size' : 'trả hàng'} cho đơn ${input.order.orderCode}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `returnRequests/${reqId}`);
      }
    },
    [user, notify],
  );

  const submitReview = useCallback(
    async (input: { productId: string; rating: number; comment: string; sizePurchased: SizeOption; imageUrl?: string }) => {
      if (!user || !user.emailVerified) {
        throw new Error('Vui lòng đăng nhập Google để gửi đánh giá.');
      }
      const reviewId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      try {
        await setDoc(doc(db, 'reviews', reviewId), {
          id: reviewId,
          productId: input.productId,
          userId: user.uid,
          userName: (profile?.displayName || user.displayName || 'Khách hàng').slice(0, 80),
          rating: Math.min(5, Math.max(1, Math.round(input.rating))),
          comment: input.comment.trim().slice(0, 600),
          sizePurchased: input.sizePurchased,
          ...(input.imageUrl ? { imageUrl: input.imageUrl.trim().slice(0, 500) } : {}),
          visible: true,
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
        emitWs('review:created', { productId: input.productId });
        notify('Cảm ơn bạn đã gửi đánh giá! Bạn được cộng +20 điểm thưởng.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
      }
    },
    [user, profile, emitWs, notify],
  );

  // Admin: Seed initial products/vouchers/reviews into Firestore via explicit button
  const seedCatalogToFirestore = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const batch = writeBatch(db);
      for (const p of SEED_PRODUCTS) {
        batch.set(doc(db, 'products', p.id), {
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const v of SEED_VOUCHERS) {
        batch.set(doc(db, 'vouchers', v.id), {
          ...v,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      notify('Đã đồng bộ dữ liệu mẫu sản phẩm & voucher lên Firestore.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  }, [isAdmin, notify]);

  const saveProduct = useCallback(
    async (input: Omit<Product, 'createdAt' | 'updatedAt' | 'ratingAvg' | 'ratingCount'> & { ratingAvg?: number; ratingCount?: number }) => {
      if (!isAdmin) return;
      const ref = doc(db, 'products', input.id);
      const exists = adminProducts.some((p) => p.id === input.id);
      try {
        if (exists) {
          await updateDoc(ref, {
            sku: input.sku,
            name: input.name,
            category: input.category,
            price: input.price,
            compareAtPrice: input.compareAtPrice ?? 0,
            description: input.description,
            material: input.material,
            fit: input.fit,
            imageUrl: input.imageUrl,
            ...(input.secondaryImageUrl !== undefined ? { secondaryImageUrl: input.secondaryImageUrl } : {}),
            colors: input.colors,
            sizes: input.sizes,
            stock: input.stock,
            ...(input.variantStock ? { variantStock: input.variantStock } : {}),
            featured: input.featured,
            active: input.active,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ...input,
            compareAtPrice: input.compareAtPrice ?? 0,
            ...(input.variantStock ? { variantStock: input.variantStock } : {}),
            ratingAvg: input.ratingAvg ?? 5,
            ratingCount: input.ratingCount ?? 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        emitWs('product:updated', { productId: input.id });
        await writeAuditLog(exists ? 'product.update' : 'product.create', 'product', input.id, `${exists ? 'Cập nhật' : 'Tạo'} sản phẩm ${input.name} (${input.price.toLocaleString('vi-VN')}₫)`);
        notify(exists ? 'Đã cập nhật sản phẩm.' : 'Đã thêm sản phẩm mới.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `products/${input.id}`);
      }
    },
    [isAdmin, adminProducts, emitWs, writeAuditLog, notify],
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (!isAdmin) return;
      try {
        const prodName = adminProducts.find((p) => p.id === productId)?.name || productId;
        await deleteDoc(doc(db, 'products', productId));
        emitWs('product:updated', { productId });
        await writeAuditLog('product.delete', 'product', productId, `Xóa sản phẩm ${prodName}`);
        notify('Đã xóa sản phẩm.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
      }
    },
    [isAdmin, adminProducts, emitWs, writeAuditLog, notify],
  );

  const recordInventoryAdjustment = useCallback(
    async (input: { productId: string; delta: number; type: 'restock' | 'adjust' | 'return'; reason: string }) => {
      if (!isAdmin) return;
      const prod = adminProducts.find((p) => p.id === input.productId);
      if (!prod) return;
      const intDelta = Math.trunc(input.delta);
      if (!intDelta) return;
      const newStock = Math.max(0, Math.min(100000, Math.floor(prod.stock + intDelta)));
      const logId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'products', prod.id), {
          stock: newStock,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'inventoryLogs', logId), {
          id: logId,
          productId: prod.id,
          productName: prod.name.slice(0, 120),
          sku: prod.sku.slice(0, 40),
          delta: intDelta,
          newStock,
          type: input.type,
          reason: input.reason.trim().slice(0, 240) || (input.type === 'restock' ? 'Nhập kho' : 'Điều chỉnh tồn kho'),
          actorName: (profile?.displayName || user?.displayName || 'Quản lý').slice(0, 80),
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        await writeAuditLog('inventory.adjust', 'product', prod.id, `${prod.sku}: ${intDelta > 0 ? '+' : ''}${intDelta} (còn ${newStock})`);
        notify(`Đã cập nhật tồn kho ${prod.name}: ${newStock} cái.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `inventoryLogs/${logId}`);
      }
    },
    [isAdmin, adminProducts, profile, user, writeAuditLog, notify],
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus, paymentStatus: PaymentStatus, trackingNote: string) => {
      if (!isAdmin) return;
      const targetOrder = adminOrders.find((o) => o.id === orderId);
      const shouldApplyInventory =
        Boolean(targetOrder) &&
        !targetOrder?.inventoryApplied &&
        (status === 'confirmed' || status === 'shipping' || status === 'delivered');

      try {
        if (shouldApplyInventory && targetOrder) {
          const batch = writeBatch(db);
          batch.update(doc(db, 'orders', orderId), {
            status,
            paymentStatus,
            trackingNote: trackingNote.slice(0, 200),
            inventoryApplied: true,
            updatedAt: serverTimestamp(),
          });

          // Aggregate stock decrements per product (handles multiple color/size lines safely)
          const prodUpdates = new Map<string, { totalQty: number; variantDeltas: Record<string, number> }>();
          for (const item of targetOrder.items) {
            const entry = prodUpdates.get(item.productId) || { totalQty: 0, variantDeltas: {} };
            entry.totalQty += Math.max(0, Math.floor(item.quantity));
            const vk = variantStockKey(item.color, item.size);
            entry.variantDeltas[vk] = (entry.variantDeltas[vk] || 0) + Math.max(0, Math.floor(item.quantity));
            prodUpdates.set(item.productId, entry);
          }

          for (const [prodId, delta] of prodUpdates.entries()) {
            const prod = adminProducts.find((p) => p.id === prodId);
            if (!prod) continue;
            const nextStock = Math.max(0, Math.floor(prod.stock - delta.totalQty));
            let nextVariantStock: Record<string, number> | undefined;
            if (prod.variantStock && Object.keys(prod.variantStock).length > 0) {
              nextVariantStock = { ...prod.variantStock };
              for (const [vk, qty] of Object.entries(delta.variantDeltas)) {
                if (vk in nextVariantStock) {
                  nextVariantStock[vk] = Math.max(0, Math.floor(nextVariantStock[vk] - qty));
                }
              }
            }
            batch.update(doc(db, 'products', prodId), {
              stock: nextStock,
              ...(nextVariantStock ? { variantStock: nextVariantStock } : {}),
              updatedAt: serverTimestamp(),
            });
            const invId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            batch.set(doc(db, 'inventoryLogs', invId), {
              id: invId,
              productId: prod.id,
              productName: prod.name.slice(0, 120),
              sku: prod.sku.slice(0, 40),
              delta: -delta.totalQty,
              newStock: nextStock,
              type: 'sale',
              reason: `Xuất bán đơn ${targetOrder.orderCode}`,
              actorName: (profile?.displayName || user?.displayName || 'Hệ thống').slice(0, 80),
              createdAt: serverTimestamp(),
            });
          }

          if (targetOrder.voucherCode) {
            const matchedVoucher = adminVouchers.find(
              (v) => v.code.toUpperCase() === targetOrder.voucherCode.toUpperCase(),
            );
            if (matchedVoucher) {
              batch.update(doc(db, 'vouchers', matchedVoucher.id), {
                usedCount: increment(1),
                updatedAt: serverTimestamp(),
              });
            }
          }

          await batch.commit();
          emitWs('order:status_changed', { orderCode: targetOrder.orderCode, status });
          await writeAuditLog('order.confirm_inventory', 'order', orderId, `Đơn ${targetOrder.orderCode} → ${status} (đã trừ kho)`);
          notify('Đã cập nhật đơn, tự động trừ tồn kho & cộng lượt voucher.', 'success');
        } else {
          await updateDoc(doc(db, 'orders', orderId), {
            status,
            paymentStatus,
            trackingNote: trackingNote.slice(0, 200),
            updatedAt: serverTimestamp(),
          });
          emitWs('order:status_changed', { orderCode: targetOrder?.orderCode || orderId, status });
          await writeAuditLog('order.update', 'order', orderId, `Đơn ${targetOrder?.orderCode || orderId} → ${status} / ${paymentStatus}`);
          notify('Đã cập nhật trạng thái đơn hàng.', 'success');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
      }
    },
    [isAdmin, adminOrders, adminProducts, adminVouchers, profile, user, emitWs, writeAuditLog, notify],
  );

  const updateReturnRequestStatus = useCallback(
    async (requestId: string, status: ReturnRequestStatus, adminNote: string) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'returnRequests', requestId), {
          status,
          adminNote: adminNote.trim().slice(0, 300),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog('return.update', 'returnRequest', requestId, `Yêu cầu đổi/trả ${requestId} → ${status}`);
        notify('Đã cập nhật trạng thái yêu cầu đổi/trả.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `returnRequests/${requestId}`);
      }
    },
    [isAdmin, writeAuditLog, notify],
  );

  const saveVoucher = useCallback(
    async (voucher: Omit<Voucher, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin) return;
      const exists = adminVouchers.some((v) => v.id === voucher.id);
      const ref = doc(db, 'vouchers', voucher.id);
      try {
        if (exists) {
          await updateDoc(ref, {
            code: voucher.code.toUpperCase(),
            title: voucher.title,
            description: voucher.description,
            discountType: voucher.discountType,
            discountValue: voucher.discountValue,
            minOrderAmount: voucher.minOrderAmount,
            maxDiscountAmount: voucher.maxDiscountAmount,
            usageLimit: voucher.usageLimit,
            usedCount: voucher.usedCount,
            active: voucher.active,
            expiresAt: voucher.expiresAt,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ...voucher,
            code: voucher.code.toUpperCase(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        emitWs('voucher:updated', { code: voucher.code });
        await writeAuditLog(exists ? 'voucher.update' : 'voucher.create', 'voucher', voucher.id, `${exists ? 'Cập nhật' : 'Tạo'} voucher ${voucher.code.toUpperCase()}`);
        notify(exists ? 'Đã cập nhật voucher.' : 'Đã tạo voucher mới.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `vouchers/${voucher.id}`);
      }
    },
    [isAdmin, adminVouchers, emitWs, writeAuditLog, notify],
  );

  const deleteVoucher = useCallback(
    async (voucherId: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'vouchers', voucherId));
        emitWs('voucher:updated', { voucherId });
        await writeAuditLog('voucher.delete', 'voucher', voucherId, `Xóa voucher ${voucherId}`);
        notify('Đã xóa voucher.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `vouchers/${voucherId}`);
      }
    },
    [isAdmin, emitWs, writeAuditLog, notify],
  );

  const toggleReviewVisibility = useCallback(
    async (reviewId: string, visible: boolean) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'reviews', reviewId), {
          visible,
          updatedAt: serverTimestamp(),
        });
        notify(visible ? 'Đã hiển thị đánh giá.' : 'Đã ẩn đánh giá.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
      }
    },
    [isAdmin, notify],
  );

  const deleteReview = useCallback(
    async (reviewId: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'reviews', reviewId));
        notify('Đã xóa đánh giá.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
      }
    },
    [isAdmin, notify],
  );

  const addAdminMember = useCallback(
    async (member: { uid: string; email: string; displayName: string; roleTitle: RoleTitle }) => {
      if (!isBootstrapAdmin) {
        throw new Error('Chỉ chủ sở hữu hệ thống mới được cấp quyền quản lý.');
      }
      const ref = doc(db, 'admins', member.uid.trim());
      try {
        await setDoc(ref, {
          uid: member.uid.trim(),
          email: member.email.trim(),
          displayName: member.displayName.trim().slice(0, 80),
          roleTitle: member.roleTitle,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog('admin.grant', 'admin', member.uid.trim(), `Cấp quyền ${member.roleTitle} cho ${member.email}`);
        notify(`Đã cấp quyền ${member.roleTitle} cho ${member.displayName}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${member.uid}`);
      }
    },
    [isBootstrapAdmin, writeAuditLog, notify],
  );

  const removeAdminMember = useCallback(
    async (memberUid: string) => {
      if (!isBootstrapAdmin) {
        throw new Error('Chỉ chủ sở hữu hệ thống mới được thu hồi quyền.');
      }
      try {
        await deleteDoc(doc(db, 'admins', memberUid));
        await writeAuditLog('admin.revoke', 'admin', memberUid, `Thu hồi quyền quản lý UID ${memberUid}`);
        notify('Đã thu hồi quyền quản lý.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${memberUid}`);
      }
    },
    [isBootstrapAdmin, writeAuditLog, notify],
  );

  const value: AppContextValue = {
    authReady,
    user,
    profile,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    adminRoleChecked,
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
    vouchers,
    reviews,
    catalogFromSeed,
    catalogLoading,
    adminProducts,
    adminVouchers,
    adminOrders,
    adminReviews,
    adminMembers,
    returnRequests,
    inventoryLogs,
    auditLogs,
    storedChatRooms,
    cart,
    cartCount: countCartQuantity(cart),
    cartDrawerOpen,
    setCartDrawerOpen,
    myOrders,
    myReturnRequests,
    savedAddresses,
    appliedVoucherCode,
    appliedVoucher,
    applyVoucherCode,
    clearVoucher,
    wishlistIds,
    toggleWishlist,
    recentlyViewedIds,
    markProductViewed,
    flashSale,
    saveFlashSale,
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
    createPaymentSession,
    placeOrder,
    cancelOrder,
    submitReturnRequest,
    submitReview,
    seedCatalogToFirestore,
    saveProduct,
    deleteProduct,
    recordInventoryAdjustment,
    updateOrderStatus,
    updateReturnRequestStatus,
    saveVoucher,
    deleteVoucher,
    toggleReviewVisibility,
    deleteReview,
    addAdminMember,
    removeAdminMember,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
