export type Category = 'men' | 'women' | 'unisex';
export type SizeOption = 'S' | 'M' | 'L' | 'XL' | 'XXL';
export type PaymentMethod = 'vietqr' | 'card' | 'cod';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type OrderStatus = 'pending' | 'confirmed' | 'shipping' | 'delivered' | 'cancelled';
export type DiscountType = 'percent' | 'fixed' | 'freeship';
export type RoleTitle = 'owner' | 'manager' | 'staff';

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
  compareAtPrice?: number;
  description: string;
  material: string;
  fit: string;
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
  active: boolean;
  expiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  sizePurchased: SizeOption;
  imageUrl?: string;
  visible: boolean;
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
  discount: number;
  shippingFee: number;
  total: number;
  voucherCode: string;
  referralCode?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  status: OrderStatus;
  trackingNote: string;
  inventoryApplied?: boolean;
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
  imageUrl?: string;
  status: ReturnRequestStatus;
  adminNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryLog {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  delta: number;
  newStock: number;
  type: 'restock' | 'sale' | 'adjust' | 'return';
  reason: string;
  actorName: string;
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
    | 'product:updated'
    | 'review:created'
    | 'voucher:updated'
    | 'flashsale:updated'
    | 'chat:join'
    | 'chat:send'
    | 'chat:message'
    | 'chat:history'
    | 'chat:threads'
    | 'presence';
  payload: Record<string, unknown>;
  timestamp: number;
}

export interface PaymentSessionResponse {
  paymentRef: string;
  sessionToken: string;
  subtotal: number;
  comboDiscount?: number;
  discount: number;
  shippingFee: number;
  total: number;
  qrPayload: string;
  bankInfo: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    transferContent: string;
  };
  expiresAt: string;
}
