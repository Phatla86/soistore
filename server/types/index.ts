import type {
  CustomerNotificationEvent,
  Order,
  OrderEmailLog,
  OrderEmailType,
  ShippingCarrier,
  ShopInfo,
} from '../../src/types';

export interface ApiEnvelope<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface FirebaseClientConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

export interface StoredPasscodeRecord {
  salt: string;
  hash: string;
  updatedAt: number;
  updatedByEmail: string;
}

export interface AdminGatePayload {
  kind: 'admin_gate';
  iat: number;
  exp: number;
}

export interface AuthVerificationResult {
  ok: boolean;
  email?: string;
  error?: string;
}

export interface PasscodeAttemptState {
  count: number;
  lockedUntil: number;
}

export interface AdminAuthResult extends AuthVerificationResult {
  uid?: string;
  roleTitle?: 'owner' | 'manager' | 'staff';
  allowedSections?: string[] | null;
  revoked?: boolean;
}

export type OwnerAuthResult = AuthVerificationResult;

export interface StoredGuestOrderRecord {
  order: Order;
  phoneHash: string;
  createdAtMs: number;
}

export type GuestOrderRecord = StoredGuestOrderRecord;

export interface PayosCredentials {
  clientId: string;
  apiKey: string;
  checksumKey: string;
}

export interface PaymentSessionPayload {
  paymentRef: string;
  subtotal: number;
  discount: number;
  shippingFee: number;
  giftFee?: number;
  total: number;
  paymentMethod: 'vietqr' | 'bank2' | 'card';
  expiresAt: number;
}

export interface ServerPaymentRecord {
  paymentRef: string;
  orderCode: string;
  payosOrderCode?: number;
  stripeSessionId?: string;
  paymentMethod: 'vietqr' | 'bank2' | 'card';
  provider: 'payos' | 'sepay' | 'casso' | 'stripe' | 'manual';
  expectedAmount: number;
  expectedUsdCents?: number;
  status: 'pending' | 'paid' | 'cancelled' | 'expired';
  paidAmount?: number;
  paidAt?: string;
  transactionRef?: string;
  checkoutUrl?: string | null;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface PaymentAuditLogEntry {
  id: string;
  gateway: 'vietqr_sepay' | 'vietqr_casso' | 'stripe_usd';
  orderId: string;
  orderCode: string;
  transactionRef: string;
  amountVnd: number;
  amountUsdCents?: number;
  currency: 'VND' | 'USD';
  status: 'paid' | 'ignored_already_paid' | 'rejected_underpaid';
  description?: string;
  createdAt: string;
}

export interface ServerChatMessage {
  id: string;
  roomId: string;
  senderRole: 'customer' | 'admin';
  senderName: string;
  text: string;
  timestamp: number;
}

export type ShopAlertKind =
  | 'new_order'
  | 'payment_paid'
  | 'return_request'
  | 'daily_digest'
  | 'cod_risk'
  | 'low_stock'
  | 'test';

export interface ShopAlertDispatchResult {
  sentTelegram: boolean;
  sentWebhook: boolean;
  reason?: string;
}

export interface EmailItemSummary {
  name: string;
  color?: string;
  size?: string;
  quantity: number;
  price: number;
  imageUrl?: string;
}

export type EmailDepartment = 'orders' | 'hr' | 'kol';

export interface EmailSendResult {
  ok: boolean;
  provider: 'resend' | 'gmail' | 'none';
  providerLabel?: string;
  messageId?: string;
  from?: string;
  fromEmail?: string;
  replyTo?: string;
  department?: EmailDepartment;
  fromFallbackReason?: string;
  error?: string;
}

export interface ServerEmailConfig {
  emailConfigured: boolean;
  emailProvider: 'resend' | 'gmail' | 'none';
  providerLabel: string;
  fromEmail: string;
  fromHeader: string;
  replyTo: string;
  departments: Record<
    EmailDepartment,
    {
      department: EmailDepartment;
      label: string;
      fromEmail: string;
      fromHeader: string;
      replyTo: string;
      fromFallbackReason: string;
    }
  >;
  fromFallbackReason: string;
  gmailConfigured: boolean;
  resendConfigured: boolean;
  gmailUser: string;
  gmailAppPassword: string;
  resendApiKey: string;
}

export interface RestockEmailInput {
  to?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
  productId: string;
  productName: string;
  color: string;
  size: string;
  price?: number;
  imageUrl?: string;
  shopInfo: ShopInfo;
}

export interface OrderEmailDispatchInput {
  orderId: string;
  orderCode: string;
  type: OrderEmailType;
  customerEmail?: string;
  to?: string;
  customerName: string;
  customerPhone?: string;
  shippingAddress?: string;
  shippingCarrier?: ShippingCarrier;
  waybillCode?: string;
  paymentMethod?: Order['paymentMethod'];
  paymentStatus?: Order['paymentStatus'];
  total?: number;
  items?: EmailItemSummary[];
  trackingNote?: string;
  returnReason?: string;
  cancelReason?: string;
  returnType?: 'exchange' | 'return';
  requestedSize?: string;
  adminNote?: string;
  voucherCode?: string;
  voucherExpiryDate?: string;
  force?: boolean;
  existingLogs?: OrderEmailLog[];
  shopInfo: ShopInfo;
}

export interface OrderEmailDispatchOutcome {
  skipped?: boolean;
  skipReason?: string;
  log: OrderEmailLog;
  emailLogs: OrderEmailLog[];
}

export type NotificationEventType = CustomerNotificationEvent;
