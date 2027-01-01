import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const DEFAULT_APP_URL = 'https://soistore.id.vn';
const DEFAULT_RESEND_FROM = 'SỢI STORE <donhang@soistore.id.vn>';
const DEFAULT_RESEND_HR_FROM = 'SỢI STORE — Nhân sự <hr@soistore.id.vn>';
const DEFAULT_RESEND_KOL_FROM = 'SỢI STORE — Đối tác <kol@soistore.id.vn>';
const DEFAULT_BOOTSTRAP_ADMIN = 'phatla1456@gmail.com';

function readEnv(key: string, fallback = ''): string {
  const raw = process.env[key];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : fallback;
}

export function isNonPublicRuntimeHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h === '0.0.0.0' || h === '::1' || /^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  if (h === 'run.app' || h.endsWith('.run.app')) return true;
  if (
    h.endsWith('.aistudio.google.com') ||
    h.endsWith('.googleusercontent.com') ||
    h.endsWith('.appspot.com')
  ) {
    return true;
  }
  return !h.includes('.');
}

function parseCustomPublicOrigin(candidate: string | undefined): string | null {
  const raw = (candidate || '').trim().replace(/\/+$/, '');
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isNonPublicRuntimeHost(parsed.hostname)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolvePublicStoreUrl(rawUrl?: string): string {
  return parseCustomPublicOrigin(rawUrl) || parseCustomPublicOrigin(readEnv('APP_URL')) || DEFAULT_APP_URL;
}

export function resolvePublicOrigin(
  configuredAppUrl: string | undefined,
  hostHeader: string | string[] | undefined,
  forwardedProto: string | string[] | undefined,
): string {
  const fromEnv = (configuredAppUrl || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(fromEnv)) {
    return fromEnv;
  }
  const host = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || '').trim();
  if (host) {
    const protoRaw = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = protoRaw === 'http' ? 'http' : 'https';
    return `${proto}://${host}`;
  }
  return DEFAULT_APP_URL;
}

function resolvePublicAppUrl(): string {
  return resolvePublicStoreUrl();
}

const EPHEMERAL_RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

function getEphemeralFallbackSecret(): string {
  return EPHEMERAL_RUNTIME_SECRET;
}

export interface ServerEnvConfig {
  port: number;
  nodeEnv: string;
  isProd: boolean;
  appUrl: string;
  dataDir: string;
  uploadsDir: string;
  firebaseConfigPath: string;
  bootstrapAdminEmail: string;
  paymentSecret: string;
  adminGateSecret: string;
  adminPortalPasscode: string;
  googleDriveClientId: string;
  geminiApiKey: string;
  resendApiKey: string;
  resendFromEmail: string;
  resendHrFromEmail: string;
  resendKolFromEmail: string;
  resendReplyTo: string;
  emailFrom: string;
  notifyFromEmail: string;
  gmailUser: string;
  gmailAppPassword: string;
  zaloZnsAccessToken: string;
  zaloZnsTemplateOrderId: string;
  zaloZnsTemplateRestockId: string;
  customerNotifyWebhookUrl: string;
  telegramBotToken: string;
  telegramChatId: string;
  telegramWebhookSecret: string;
  shopAlertWebhookUrl: string;
  cronSecret: string;
  sepayWebhookToken: string;
  cassoWebhookToken: string;
  vietqrWebhookSecret: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  payosClientId: string;
  payosApiKey: string;
  payosChecksumKey: string;
  ghnApiToken: string;
  ghnShopId: string;
  ghtkApiToken: string;
  vtpApiToken: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  firebaseServiceAccountJson: string;
  googleCloudProject: string;
}

export interface IntegrationsConfig {
  vietqrWebhookEnabled: boolean;
  stripeEnabled: boolean;
  ghnEnabled: boolean;
  ghtkEnabled: boolean;
  webPushEnabled: boolean;
}

export function loadServerEnv(): ServerEnvConfig {
  const dataDir = path.resolve(process.cwd(), 'data');
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const fallbackSecret = getEphemeralFallbackSecret();
  const paymentSecret =
    readEnv('PAYMENT_SECRET') || readEnv('SESSION_SECRET') || fallbackSecret;

  return {
    port: Number(process.env.PORT) || 3000,
    nodeEnv: readEnv('NODE_ENV', 'development'),
    isProd: readEnv('NODE_ENV') === 'production',
    appUrl: resolvePublicAppUrl(),
    dataDir,
    uploadsDir,
    firebaseConfigPath,
    bootstrapAdminEmail: readEnv('BOOTSTRAP_ADMIN_EMAIL', DEFAULT_BOOTSTRAP_ADMIN).toLowerCase(),
    paymentSecret,
    adminGateSecret: readEnv('ADMIN_GATE_SECRET', paymentSecret),
    adminPortalPasscode: readEnv('ADMIN_PORTAL_PASSCODE'),
    googleDriveClientId: readEnv('VITE_GOOGLE_DRIVE_CLIENT_ID') || readEnv('GOOGLE_DRIVE_CLIENT_ID'),
    geminiApiKey: readEnv('GEMINI_API_KEY'),
    resendApiKey: readEnv('RESEND_API_KEY'),
    resendFromEmail: readEnv('RESEND_FROM_EMAIL', DEFAULT_RESEND_FROM),
    resendHrFromEmail: readEnv('RESEND_HR_FROM_EMAIL', DEFAULT_RESEND_HR_FROM),
    resendKolFromEmail: readEnv('RESEND_KOL_FROM_EMAIL', DEFAULT_RESEND_KOL_FROM),
    resendReplyTo: readEnv('RESEND_REPLY_TO', 'donhang@soistore.id.vn'),
    emailFrom: readEnv('EMAIL_FROM'),
    notifyFromEmail: readEnv('NOTIFY_FROM_EMAIL'),
    gmailUser: readEnv('GMAIL_USER'),
    gmailAppPassword: readEnv('GMAIL_APP_PASSWORD'),
    zaloZnsAccessToken: readEnv('ZALO_ZNS_ACCESS_TOKEN'),
    zaloZnsTemplateOrderId: readEnv('ZALO_ZNS_TEMPLATE_ORDER_ID'),
    zaloZnsTemplateRestockId: readEnv('ZALO_ZNS_TEMPLATE_RESTOCK_ID'),
    customerNotifyWebhookUrl: readEnv('CUSTOMER_NOTIFY_WEBHOOK_URL'),
    telegramBotToken: readEnv('TELEGRAM_BOT_TOKEN'),
    telegramChatId: readEnv('TELEGRAM_CHAT_ID'),
    telegramWebhookSecret: readEnv('TELEGRAM_WEBHOOK_SECRET'),
    shopAlertWebhookUrl: readEnv('SHOP_ALERT_WEBHOOK_URL'),
    cronSecret: readEnv('CRON_SECRET'),
    sepayWebhookToken: readEnv('SEPAY_WEBHOOK_TOKEN'),
    cassoWebhookToken: readEnv('CASSO_WEBHOOK_TOKEN'),
    vietqrWebhookSecret: readEnv('VIETQR_WEBHOOK_SECRET'),
    stripeSecretKey: readEnv('STRIPE_SECRET_KEY'),
    stripeWebhookSecret: readEnv('STRIPE_WEBHOOK_SECRET'),
    payosClientId: readEnv('PAYOS_CLIENT_ID'),
    payosApiKey: readEnv('PAYOS_API_KEY'),
    payosChecksumKey: readEnv('PAYOS_CHECKSUM_KEY'),
    ghnApiToken: readEnv('GHN_API_TOKEN'),
    ghnShopId: readEnv('GHN_SHOP_ID'),
    ghtkApiToken: readEnv('GHTK_API_TOKEN'),
    vtpApiToken: readEnv('VTP_API_TOKEN'),
    vapidPublicKey: readEnv('VITE_VAPID_PUBLIC_KEY') || readEnv('VAPID_PUBLIC_KEY'),
    vapidPrivateKey: readEnv('VAPID_PRIVATE_KEY'),
    vapidSubject: readEnv('VAPID_SUBJECT', 'mailto:donhang@soistore.id.vn'),
    cloudinaryCloudName: readEnv('CLOUDINARY_CLOUD_NAME'),
    cloudinaryUploadPreset: readEnv('CLOUDINARY_UPLOAD_PRESET'),
    firebaseServiceAccountJson: readEnv('FIREBASE_SERVICE_ACCOUNT_JSON'),
    googleCloudProject: readEnv('GOOGLE_CLOUD_PROJECT'),
  };
}

export const env = loadServerEnv();

export function getIntegrationsConfig(): IntegrationsConfig {
  const vietqrSecret = readEnv('VIETQR_WEBHOOK_SECRET') || env.vietqrWebhookSecret;
  const stripeKey = readEnv('STRIPE_SECRET_KEY') || env.stripeSecretKey;
  const ghnToken = readEnv('GHN_API_TOKEN') || env.ghnApiToken;
  const ghnShop = readEnv('GHN_SHOP_ID') || env.ghnShopId;
  const ghtkToken = readEnv('GHTK_API_TOKEN') || env.ghtkApiToken;
  const vapidPub =
    readEnv('VITE_VAPID_PUBLIC_KEY') || readEnv('VAPID_PUBLIC_KEY') || env.vapidPublicKey;
  const vapidPriv = readEnv('VAPID_PRIVATE_KEY') || env.vapidPrivateKey;

  return {
    vietqrWebhookEnabled: Boolean(vietqrSecret),
    stripeEnabled: Boolean(stripeKey),
    ghnEnabled: Boolean(ghnToken && ghnShop),
    ghtkEnabled: Boolean(ghtkToken),
    webPushEnabled: Boolean(vapidPub && vapidPriv),
  };
}
