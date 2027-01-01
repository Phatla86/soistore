export enum OrderStatusEnum {
  Pending = 'pending',
  Confirmed = 'confirmed',
  Shipping = 'shipping',
  Delivered = 'delivered',
  Cancelled = 'cancelled',
}

export enum PaymentStatusEnum {
  Unpaid = 'unpaid',
  Paid = 'paid',
  Refunded = 'refunded',
}

export enum OrderSourceEnum {
  Web = 'web',
  GuestWeb = 'guest_web',
  Pos = 'pos',
  Live = 'live',
}

export enum ActorChannelEnum {
  AdminWeb = 'admin_web',
  StaffWeb = 'staff_web',
  CustomerWeb = 'customer_web',
  Telegram = 'telegram',
  System = 'system',
}

export type Category = 'men' | 'women' | 'unisex';
export type SizeOption = 'S' | 'M' | 'L' | 'XL' | 'XXL';
export type PaymentMethod = 'vietqr' | 'bank2' | 'card' | 'cod';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type OrderStatus = 'pending' | 'confirmed' | 'shipping' | 'delivered' | 'cancelled';
export type OrderSource = 'web' | 'guest_web' | 'pos' | 'live';
export type ActorChannel = 'admin_web' | 'staff_web' | 'customer_web' | 'telegram' | 'system';
export type DiscountType = 'percent' | 'fixed' | 'freeship';
export type RoleTitle = 'owner' | 'manager' | 'staff';
export type ShippingCarrier = 'standard' | 'ghn' | 'ghtk' | 'vtp';
export type LoyaltyTier = 'Thành viên' | 'Bạc' | 'Vàng' | 'Kim cương';
export type MemberTierCode = 'member' | 'silver' | 'gold';
export type SizeFitPreference = 'fitted' | 'regular' | 'oversize';

export interface OrderStatusHistoryEntry {
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  fromPaymentStatus?: PaymentStatus;
  toPaymentStatus?: PaymentStatus;
  actorId: string;
  actorName: string;
  actorRole: string;
  channel: ActorChannel;
  note?: string;
  timestamp: string;
  timestampVn?: string;
}

export interface InAppNotification {
  id: string;
  type: 'order_telegram' | 'order_update' | 'hr_decision' | 'birthday' | 'system';
  title: string;
  body: string;
  orderId?: string;
  orderCode?: string;
  section?: string;
  actorName?: string;
  channel: ActorChannel;
  read: boolean;
  createdAt: string;
}

export type OrderEmailType =
  | 'order_confirmed'
  | 'shipping_waybill'
  | 'order_completed'
  | 'payment_qr_reminder'
  | 'return_approved'
  | 'return_rejected'
  | 'order_cancelled'
  | 'restock_alert';

export interface OrderEmailLog {
  id?: string;
  type: OrderEmailType;
  to: string;
  sentAt: string;
  status: 'sent' | 'failed' | 'recorded';
  resendId?: string;
  error?: string;
  provider?: string;
}

export interface MemberTierSummary {
  tier: MemberTierCode;
  label: string;
  totalSpent: number;
  completedOrders: number;
  points: number;
  nextTier: MemberTierCode | null;
  nextTierLabel: string | null;
  nextTierThreshold: number | null;
  remainingToNext: number;
  progressPct: number;
}

export interface OrderAttribution {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  referrer: string;
}

export interface ProductColor {
  name: string;
  hex: string;
  imageUrl?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: Category;
  price: number;
  costPrice?: number;
  compareAtPrice?: number;
  description: string;
  material: string;
  fit: string;
  modelInfo?: string;
  videoUrl?: string;
  imageUrl: string;
  secondaryImageUrl?: string;
  colors: ProductColor[];
  sizes: SizeOption[];
  stock: number;
  variantStock?: Record<string, number>;
  ratingAvg: number;
  ratingCount: number;
  featured: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Voucher {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount: number;
  usageLimit: number;
  usedCount: number;
  perUserLimit?: number;
  scopeCategory?: '' | 'all' | 'men' | 'women' | 'unisex';
  scopeProductIds?: string[];
  active: boolean;
  expiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  id: string;
  productId: string;
  productName?: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  sizePurchased: SizeOption;
  imageUrl?: string;
  shopReply?: string;
  shopRepliedAt?: string;
  visible: boolean;
  status?: 'pending' | 'approved' | 'hidden';
  moderatedBy?: string;
  moderatedAt?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  id: string;
  productId: string;
  name: string;
  price: number;
  imageUrl: string;
  size: SizeOption;
  color: string;
  quantity: number;
  updatedAt?: unknown;
}

export interface WishlistItem {
  productId: string;
  addedAt?: unknown;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  costPrice?: number;
  imageUrl: string;
  size: SizeOption;
  color: string;
  quantity: number;
}

export interface Order {
  id: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  note: string;
  items: OrderItem[];
  subtotal: number;
  comboDiscount?: number;
  wholesaleDiscount?: number;
  memberTier?: string;
  memberDiscount?: number;
  pointsUsed?: number;
  pointsDiscount?: number;
  codDepositRequired?: number;
  discount: number;
  shippingFee: number;
  giftFee?: number;
  total: number;
  voucherCode: string;
  referralCode?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  status: OrderStatus;
  source?: OrderSource;
  trackingNote: string;
  packingProofUrl?: string;
  packingProofAt?: string;
  packedBy?: string;
  isGuest?: boolean;
  shippingCarrier?: ShippingCarrier;
  carrier?: ShippingCarrier;
  shippingProvince?: string;
  shippingDistrict?: string;
  waybillCode?: string;
  trackingCode?: string;
  expectedDelivery?: string;
  shippingLabelUrl?: string;
  giftWrap?: boolean;
  giftMessage?: string;
  attribution?: OrderAttribution;
  inventoryApplied?: boolean;
  stockRestored?: boolean;
  statusHistory?: OrderStatusHistoryEntry[];
  emailLogs?: OrderEmailLog[];
  telegramChatId?: string;
  telegramMessageId?: number;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicOrderLookupItem {
  orderId: string;
  orderCode: string;
  userId: string;
  phoneHash: string;
  maskedName: string;
  maskedPhone: string;
  itemSummary: string;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  trackingNote: string;
  packingProofUrl?: string;
  packingProofAt?: string;
  packedBy?: string;
  shippingCarrier?: ShippingCarrier;
  waybillCode?: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  address: string;
  photoURL: string;
  bonusPoints?: number;
  referralCode?: string;
  referredBy?: string;
  birthDate?: string;
  birthday?: string;
  birthdayClaimedYear?: number;
  lastBirthdaySentYear?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  address: string;
  isDefault: boolean;
  updatedAt?: unknown;
}

export type ReturnRequestStatus = 'pending' | 'approved' | 'rejected' | 'completed';

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  type: 'exchange' | 'return';
  reason: string;
  requestedSize?: string;
  itemSummary?: string;
  imageUrl?: string;
  isGuest?: boolean;
  status: ReturnRequestStatus;
  adminNote: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryLog {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  size?: string;
  delta: number;
  newStock: number;
  afterStock?: number;
  type: 'restock' | 'sale' | 'adjust' | 'return';
  reason: string;
  actor?: string;
  actorName: string;
  timestamp?: unknown;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface StoredChatRoom {
  roomId: string;
  customerName: string;
  lastMessage: string;
  lastTimestamp: number;
  updatedAt?: unknown;
}

export type Lang = 'vi' | 'en';

export interface AdminMember {
  uid: string;
  email: string;
  displayName: string;
  roleTitle: RoleTitle;
  allowedSections?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FlashSaleSettings {
  id: string;
  enabled: boolean;
  title: string;
  voucherCode: string;
  discountLabel: string;
  endsAt: string;
  updatedAt?: unknown;
}

export interface ShopInfo {
  id: 'shop';
  brandName: string;
  tagline: string;
  description: string;
  heroBadge: string;
  hotline: string;
  email: string;
  address: string;
  workingHours: string;
  zaloPhone: string;
  facebookUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  transferPrefix: string;
  enableVietQR: boolean;
  enableCard: boolean;
  enableCOD: boolean;
  useLiveVietQR: boolean;
  paymentNote: string;
  enableSecondaryBank: boolean;
  secondaryBankLabel: string;
  secondaryBankName: string;
  secondaryBankCode: string;
  secondaryAccountNumber: string;
  secondaryAccountName: string;
  secondaryTransferPrefix: string;
  secondaryUseLiveVietQR: boolean;
  secondaryPaymentNote: string;
  shippingFee: number;
  freeShipThreshold: number;
  shippingNote: string;
  enableCarrierShipping: boolean;
  defaultCarrier: ShippingCarrier;
  enableOrderAlerts: boolean;
  alertOnNewOrder: boolean;
  alertOnPaymentConfirmed: boolean;
  alertOnReturnRequest: boolean;
  telegramChatId: string;
  facebookPixelId: string;
  tiktokPixelId: string;
  gaMeasurementId?: string;
  combo2DiscountPct: number;
  combo3DiscountPct: number;
  wholesale5DiscountPct: number;
  wholesale10DiscountPct: number;
  wholesale20DiscountPct: number;
  enableAutoCustomerNotify: boolean;
  notifyViaEmail: boolean;
  notifyViaZaloZns: boolean;
  returnDays: number;
  returnPolicy: string;
  invoiceFooter: string;
  defaultTheme?: 'y2k' | 'editorial' | 'social' | 'vintage' | 'varsity';
  allowCustomerThemeSwitch?: boolean;
  codDepositThreshold?: number;
  codDepositPct?: number;
  enableAutoDailyReport?: boolean;
  lastDailyReportDate?: string;
  updatedAt?: unknown;
}

export interface QuickReplyTemplate {
  id: string;
  label: string;
  text: string;
  category: string;
  shortcut: string;
}

export interface QuickReplySettings {
  id: 'quickReplies';
  items: QuickReplyTemplate[];
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderRole: 'customer' | 'admin';
  senderName: string;
  text: string;
  timestamp: number;
}

export interface ChatThreadSummary {
  roomId: string;
  customerName: string;
  lastMessage: string;
  lastTimestamp: number;
  unreadCount: number;
}

export interface RealtimeEvent {
  type:
    | 'connected'
    | 'order:created'
    | 'order:status_changed'
    | 'order:deleted'
    | 'payment:status'
    | 'product:updated'
    | 'review:created'
    | 'voucher:updated'
    | 'flashsale:updated'
    | 'shop:updated'
    | 'restock:updated'
    | 'restock:notified'
    | 'uniform:created'
    | 'rma:created'
    | 'rma:updated'
    | 'chat:join'
    | 'chat:send'
    | 'chat:message'
    | 'chat:history'
    | 'chat:threads'
    | 'admin:session_revoked'
    | 'presence';
  payload: Record<string, unknown>;
  timestamp: number;
}

export interface PaymentSessionResponse {
  paymentRef: string;
  sessionToken: string;
  provider?: 'payos' | 'sepay' | 'casso' | 'manual';
  payosConfigured?: boolean;
  bank2AutoConfigured?: boolean;
  payosOrderCode?: number;
  checkoutUrl?: string | null;
  subtotal: number;
  comboDiscount?: number;
  wholesaleDiscount?: number;
  discount: number;
  shippingFee: number;
  total: number;
  qrPayload: string;
  vietQrImageUrl?: string | null;
  paymentNote?: string;
  bankInfo: {
    bankName: string;
    bankCode?: string;
    accountNumber: string;
    accountName: string;
    transferContent: string;
  };
  expiresAt: string;
}

export type CustomerTier = 'new' | 'loyal' | 'vip' | 'wholesale';
export type CodRiskLevel = 'low' | 'medium' | 'high';

export interface CodRiskAssessment {
  level: CodRiskLevel;
  totalOrders: number;
  cancelledOrders: number;
  cancelRatePct: number;
  openCodOrdersCount: number;
  openCodOrderCodes: string[];
  reasons: string[];
  requiresConfirmation: boolean;
}

export interface CustomerCrmProfile {
  customerKey: string;
  name: string;
  phone: string;
  email: string;
  tier: CustomerTier;
  tierLabel: string;
  totalOrders: number;
  validOrders: number;
  cancelledOrders: number;
  openCodOrders: number;
  totalSpent: number;
  totalItemsBought: number;
  maxOrderQty: number;
  lastOrderAtMs: number;
  codRisk: CodRiskAssessment;
}

export type UniformPrintPosition = 'front' | 'back' | 'both';
export type UniformRequestStatus = 'pending' | 'quoted' | 'approved' | 'completed' | 'cancelled';

export interface UniformRequest {
  id: string;
  requestCode: string;
  requestType?: 'uniform' | 'custom_print';
  productId: string;
  productName: string;
  color: string;
  printPosition: UniformPrintPosition;
  customText?: string;
  customTextColor?: string;
  customPrintScale?: number;
  sizeBreakdown: Record<SizeOption, number>;
  totalQty: number;
  estimatedUnitPrice: number;
  estimatedDiscountPct: number;
  estimatedTotal: number;
  logoUrl?: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  organizationName: string;
  note: string;
  status: UniformRequestStatus;
  adminNote: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  createdAt: string;
  updatedAt?: string;
}

export type NotificationChannel = 'email' | 'zalo_zns' | 'both';
export type RestockAlertStatus = 'waiting' | 'notified' | 'cancelled';

export interface RestockAlert {
  id: string;
  productId: string;
  productName: string;
  color: string;
  size: SizeOption;
  customerPhone: string;
  customerEmail: string;
  channel: NotificationChannel;
  status: RestockAlertStatus;
  createdAt: string;
  notifiedAt?: string;
}

export type CustomerNotificationEvent =
  | 'order_confirmed'
  | 'shipping_waybill'
  | 'order_delivered'
  | 'order_completed'
  | 'payment_qr_reminder'
  | 'return_approved'
  | 'return_rejected'
  | 'order_cancelled'
  | 'back_in_stock'
  | 'abandoned_cart';

export interface CustomerNotificationLog {
  id: string;
  event: CustomerNotificationEvent;
  channel: NotificationChannel;
  recipientPhone: string;
  recipientEmail: string;
  recipientName: string;
  orderCode?: string;
  waybillCode?: string;
  productName?: string;
  subject: string;
  message: string;
  deliveryMode: 'live' | 'recorded';
  status: 'sent' | 'recorded' | 'failed';
  fromEmail?: string;
  errorMessage?: string;
  createdAt: string;
}

export type AdminExpenseCategory =
  | 'ads_facebook'
  | 'ads_tiktok'
  | 'ads_google'
  | 'packaging'
  | 'shipping_subsidy'
  | 'other';

export interface AdminExpense {
  id: string;
  date: string;
  category: AdminExpenseCategory;
  amount: number;
  note: string;
  actorName: string;
  createdAt?: unknown;
}

export interface OrderInternalMeta {
  orderId: string;
  internalNote: string;
  internalPinned: boolean;
  followUpAt: string;
  processedByUid: string;
  processedByName: string;
  updatedAt?: unknown;
}

export interface CustomerInternalNote {
  phoneKey: string;
  note: string;
  pinned: boolean;
  usualSize: string;
  tags: string[];
  updatedAt?: unknown;
}

export type StaffAuditActionType = 'manual_stock_edit' | 'paid_order_cancel';

export interface StaffAuditAction {
  id: string;
  actionType: StaffAuditActionType;
  actorName: string;
  actorEmail: string;
  targetId: string;
  targetLabel: string;
  summary: string;
  reason?: string;
  beforeSnapshot: {
    stock?: number;
    variantStock?: Record<string, number>;
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    trackingNote?: string;
  };
  afterSnapshot: {
    stock?: number;
    variantStock?: Record<string, number>;
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    trackingNote?: string;
  };
  status: 'pending' | 'approved' | 'reverted';
  reviewedBy?: string;
  reviewedAt?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  createdAt: string;
  updatedAt?: string;
}
