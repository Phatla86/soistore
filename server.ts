import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { calculateOrderTotals, evaluateVoucher } from './src/utils/commerce';
import type { RealtimeEvent, Voucher } from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Use env secret when supplied, otherwise ephemeral cryptographically random key in memory
const PAYMENT_SECRET = process.env.PAYMENT_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_GATE_SECRET = process.env.ADMIN_GATE_SECRET || PAYMENT_SECRET;
const BOOTSTRAP_ADMIN_EMAIL = (process.env.BOOTSTRAP_ADMIN_EMAIL || 'phatla1456@gmail.com').trim().toLowerCase();
const passcodeDir = path.resolve(process.cwd(), 'data');
const passcodeFilePath = path.resolve(passcodeDir, 'admin-passcode.json');
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');

interface StoredPasscodeRecord {
  salt: string;
  hash: string;
  updatedAt: number;
  updatedByEmail: string;
}

interface AdminGatePayload {
  kind: 'admin_gate';
  iat: number;
  exp: number;
}

const MAX_PASSCODE_ATTEMPTS = 5;
const PASSCODE_LOCKOUT_MS = 10 * 60 * 1000;
const ADMIN_GATE_TTL_MS = 8 * 60 * 60 * 1000;
const passcodeAttempts = new Map<string, { count: number; lockedUntil: number }>();
let passcodeRevokedBefore = 0;

function readFirebaseApiKey(): string {
  try {
    const raw = fs.readFileSync(firebaseConfigPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  } catch {
    return '';
  }
}

function readStoredPasscode(): StoredPasscodeRecord | null {
  try {
    if (!fs.existsSync(passcodeFilePath)) return null;
    const raw = fs.readFileSync(passcodeFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredPasscodeRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        updatedByEmail: typeof parsed.updatedByEmail === 'string' ? parsed.updatedByEmail : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredPasscode(passcode: string, updatedByEmail: string): StoredPasscodeRecord {
  fs.mkdirSync(passcodeDir, { recursive: true });
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const record: StoredPasscodeRecord = {
    salt,
    hash,
    updatedAt: Date.now(),
    updatedByEmail,
  };
  fs.writeFileSync(passcodeFilePath, JSON.stringify(record, null, 2), { mode: 0o600 });
  passcodeRevokedBefore = record.updatedAt;
  return record;
}

function getPasscodeSource(): 'env' | 'custom' | 'none' {
  if (process.env.ADMIN_PORTAL_PASSCODE && process.env.ADMIN_PORTAL_PASSCODE.trim().length >= 6) {
    return 'env';
  }
  return readStoredPasscode() ? 'custom' : 'none';
}

function verifyPasscodeCandidate(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  const source = getPasscodeSource();
  if (source === 'env') {
    const expected = (process.env.ADMIN_PORTAL_PASSCODE || '').trim();
    const a = crypto.createHash('sha256').update(clean).digest();
    const b = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (source === 'custom') {
    const rec = readStoredPasscode();
    if (!rec) return false;
    const derived = crypto.scryptSync(clean, rec.salt, 64);
    const stored = Buffer.from(rec.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }
  return false;
}

function signAdminGateToken(): { token: string; expiresAt: number } {
  const iat = Date.now();
  const exp = iat + ADMIN_GATE_TTL_MS;
  const payload: AdminGatePayload = { kind: 'admin_gate', iat, exp };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_GATE_SECRET).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt: exp };
}

function verifyAdminGateToken(token: unknown): boolean {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;
  const expected = crypto.createHmac('sha256', ADMIN_GATE_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<AdminGatePayload>;
    if (payload.kind !== 'admin_gate') return false;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return false;
    if (typeof payload.iat !== 'number' || payload.iat < passcodeRevokedBefore) return false;
    return true;
  } catch {
    return false;
  }
}

async function verifyOwnerFirebaseToken(authHeader: unknown): Promise<{ ok: boolean; email?: string; error?: string }> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Thiếu xác thực Google Chủ sở hữu.' };
  }
  const idToken = authHeader.slice(7).trim();
  const apiKey = readFirebaseApiKey();
  if (!idToken || !apiKey) {
    return { ok: false, error: 'Không thể xác minh phiên đăng nhập Firebase.' };
  }
  try {
    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!resp.ok) {
      return { ok: false, error: 'Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn.' };
    }
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.email || !u.emailVerified || u.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL) {
      return { ok: false, error: 'Chỉ Chủ sở hữu hệ thống mới được phép thiết lập/đổi mật khẩu cổng quản lý.' };
    }
    return { ok: true, email: u.email.toLowerCase() };
  } catch {
    return { ok: false, error: 'Lỗi kết nối xác thực Firebase.' };
  }
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface SessionPayload {
  paymentRef: string;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  paymentMethod: 'vietqr' | 'card';
  expiresAt: number;
}

function signPaymentSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', PAYMENT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyPaymentSession(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', PAYMENT_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (typeof parsed.expiresAt !== 'number' || parsed.expiresAt < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function generatePaymentRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `SOI-PAY-${out}`;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const uploadsDir = path.resolve(process.cwd(), 'uploads');

function detectImageExtension(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

async function startServer() {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const app = express();
  app.use('/uploads', express.static(uploadsDir, { fallthrough: true, maxAge: '7d' }));
  app.use('/api/uploads', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '256kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set<WebSocket>();
  const clientMeta = new WeakMap<WebSocket, { roomId?: string; isAdminSocket?: boolean; name?: string }>();
  interface ServerChatMsg {
    id: string;
    roomId: string;
    senderRole: 'customer' | 'admin';
    senderName: string;
    text: string;
    timestamp: number;
  }
  const chatRooms = new Map<string, ServerChatMsg[]>();

  function buildThreadSummaries() {
    return Array.from(chatRooms.entries())
      .map(([roomId, msgs]) => {
        const last = msgs[msgs.length - 1];
        const customerMsg = msgs.find((m) => m.senderRole === 'customer');
        return {
          roomId,
          customerName: customerMsg?.senderName || 'Khách hàng',
          lastMessage: last?.text || '',
          lastTimestamp: last?.timestamp || 0,
          unreadCount: msgs.filter((m) => m.senderRole === 'customer').length,
        };
      })
      .sort((a, b) => b.lastTimestamp - a.lastTimestamp)
      .slice(0, 40);
  }

  function broadcast(event: RealtimeEvent) {
    const serialized = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }

  function emitToRoomAndAdmins(roomId: string, event: RealtimeEvent) {
    const serialized = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const meta = clientMeta.get(ws);
      if (meta?.isAdminSocket || meta?.roomId === roomId) {
        ws.send(serialized);
      }
    }
  }

  function emitThreadsToAdmins() {
    const payload = JSON.stringify({
      type: 'chat:threads',
      payload: { threads: buildThreadSummaries() },
      timestamp: Date.now(),
    } satisfies RealtimeEvent);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN && clientMeta.get(ws)?.isAdminSocket) {
        ws.send(payload);
      }
    }
  }

  wss.on('connection', (ws) => {
    clients.add(ws);
    clientMeta.set(ws, {});
    ws.send(
      JSON.stringify({
        type: 'connected',
        payload: { activeClients: clients.size },
        timestamp: Date.now(),
      } satisfies RealtimeEvent),
    );
    broadcast({
      type: 'presence',
      payload: { activeClients: clients.size },
      timestamp: Date.now(),
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Partial<RealtimeEvent>;
        if (!msg.type || !msg.payload || typeof msg.payload !== 'object') return;

        if (msg.type === 'chat:join') {
          const rawRoom = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim() : '';
          const validRoom = /^[a-zA-Z0-9_-]{3,80}$/.test(rawRoom) ? rawRoom : '';
          const isAdminSocket = msg.payload.role === 'admin';
          const name = typeof msg.payload.name === 'string' ? msg.payload.name.slice(0, 60) : 'Khách hàng';
          clientMeta.set(ws, { roomId: validRoom || undefined, isAdminSocket, name });

          if (isAdminSocket) {
            ws.send(
              JSON.stringify({
                type: 'chat:threads',
                payload: { threads: buildThreadSummaries() },
                timestamp: Date.now(),
              } satisfies RealtimeEvent),
            );
          }
          if (validRoom) {
            ws.send(
              JSON.stringify({
                type: 'chat:history',
                payload: { roomId: validRoom, messages: chatRooms.get(validRoom) || [] },
                timestamp: Date.now(),
              } satisfies RealtimeEvent),
            );
          }
          return;
        }

        if (msg.type === 'chat:send') {
          const rawRoom = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim() : '';
          const text = typeof msg.payload.text === 'string' ? msg.payload.text.trim().slice(0, 500) : '';
          const senderRole = msg.payload.senderRole === 'admin' ? 'admin' : 'customer';
          const senderName = typeof msg.payload.senderName === 'string'
            ? msg.payload.senderName.trim().slice(0, 60) || (senderRole === 'admin' ? 'CSKH SỢI' : 'Khách hàng')
            : senderRole === 'admin' ? 'CSKH SỢI' : 'Khách hàng';
          if (!/^[a-zA-Z0-9_-]{3,80}$/.test(rawRoom) || !text) return;

          const entry: ServerChatMsg = {
            id: `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            roomId: rawRoom,
            senderRole,
            senderName,
            text,
            timestamp: Date.now(),
          };
          const list = chatRooms.get(rawRoom) || [];
          list.push(entry);
          if (list.length > 80) list.splice(0, list.length - 80);
          chatRooms.set(rawRoom, list);

          emitToRoomAndAdmins(rawRoom, {
            type: 'chat:message',
            payload: { message: entry },
            timestamp: Date.now(),
          });
          emitThreadsToAdmins();
          return;
        }

        const allowed = new Set([
          'order:created',
          'order:status_changed',
          'product:updated',
          'review:created',
          'voucher:updated',
          'flashsale:updated',
        ]);
        if (allowed.has(msg.type)) {
          broadcast({
            type: msg.type,
            payload: msg.payload,
            timestamp: Date.now(),
          });
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcast({
        type: 'presence',
        payload: { activeClients: clients.size },
        timestamp: Date.now(),
      });
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeClients: clients.size, timestamp: Date.now() });
  });

  // ─── Admin Portal Separate Passcode Gate ───
  app.get('/api/admin/passcode/status', (req, res) => {
    const source = getPasscodeSource();
    const configured = source !== 'none';
    const token = req.headers['x-admin-gate-token'];
    const unlocked = configured ? verifyAdminGateToken(token) : false;
    res.json({ configured, source, unlocked });
  });

  app.post('/api/admin/passcode/verify', (req, res) => {
    const source = getPasscodeSource();
    if (source === 'none') {
      res.status(409).json({ error: 'Chưa thiết lập mật khẩu riêng cho cổng quản lý.' });
      return;
    }
    const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const state = passcodeAttempts.get(ip);
    if (state && state.lockedUntil > now) {
      const minutesLeft = Math.max(1, Math.ceil((state.lockedUntil - now) / 60000));
      res.status(429).json({ error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutesLeft} phút.` });
      return;
    }

    const body = req.body as { passcode?: unknown };
    const candidate = typeof body.passcode === 'string' ? body.passcode : '';
    if (!verifyPasscodeCandidate(candidate)) {
      const nextCount = (state && state.lockedUntil <= now ? 0 : state?.count || 0) + 1;
      if (nextCount >= MAX_PASSCODE_ATTEMPTS) {
        passcodeAttempts.set(ip, { count: nextCount, lockedUntil: now + PASSCODE_LOCKOUT_MS });
        res.status(429).json({ error: 'Nhập sai 5 lần liên tiếp. Cổng quản lý tạm khóa 10 phút để bảo mật.' });
      } else {
        passcodeAttempts.set(ip, { count: nextCount, lockedUntil: 0 });
        res.status(401).json({ error: `Mật khẩu không chính xác. Còn ${MAX_PASSCODE_ATTEMPTS - nextCount} lần thử.` });
      }
      return;
    }

    passcodeAttempts.delete(ip);
    const { token, expiresAt } = signAdminGateToken();
    res.json({ ok: true, gateToken: token, expiresAt });
  });

  app.post('/api/admin/passcode/set', async (req, res) => {
    const ownerCheck = await verifyOwnerFirebaseToken(req.headers.authorization);
    if (!ownerCheck.ok || !ownerCheck.email) {
      res.status(403).json({ error: ownerCheck.error || 'Không có quyền thực hiện.' });
      return;
    }
    const source = getPasscodeSource();
    if (source === 'env') {
      res.status(400).json({ error: 'Mật khẩu hiện đang quản lý qua biến môi trường ADMIN_PORTAL_PASSCODE.' });
      return;
    }
    const body = req.body as { currentPasscode?: unknown; newPasscode?: unknown };
    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode.trim() : '';
    if (newPasscode.length < 6 || newPasscode.length > 64) {
      res.status(400).json({ error: 'Mật khẩu cổng quản lý phải từ 6 đến 64 ký tự.' });
      return;
    }
    if (source === 'custom') {
      const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';
      const hasValidSession = verifyAdminGateToken(req.headers['x-admin-gate-token']);
      if (!hasValidSession && !verifyPasscodeCandidate(currentPasscode)) {
        res.status(401).json({ error: 'Vui lòng nhập đúng mật khẩu hiện tại hoặc mở khóa phiên quản trị trước khi đổi.' });
        return;
      }
    }
    writeStoredPasscode(newPasscode, ownerCheck.email);
    const { token, expiresAt } = signAdminGateToken();
    res.json({ ok: true, gateToken: token, expiresAt });
  });

  app.post('/api/uploads', (req, res) => {
    const body = req.body as { dataUrl?: unknown };
    if (typeof body.dataUrl !== 'string') {
      res.status(400).json({ error: 'Thiếu dữ liệu ảnh tải lên.' });
      return;
    }

    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.' });
      return;
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(match[2], 'base64');
    } catch {
      res.status(400).json({ error: 'Dữ liệu ảnh không hợp lệ.' });
      return;
    }

    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Dung lượng ảnh tối đa là 4MB.' });
      return;
    }

    const ext = detectImageExtension(buffer);
    if (!ext) {
      res.status(400).json({ error: 'Tệp tải lên không phải ảnh JPG, PNG hoặc WebP hợp lệ.' });
      return;
    }

    const filename = `tee-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = path.resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Đường dẫn lưu tệp không hợp lệ.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ url: `/uploads/${filename}`, size: buffer.length });
  });

  app.post('/api/payments/create-session', (req, res) => {
    const body = req.body as {
      items?: Array<{ price?: unknown; quantity?: unknown }>;
      voucher?: Voucher | null;
      paymentMethod?: unknown;
      orderCode?: unknown;
    };

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
      res.status(400).json({ error: 'Giỏ hàng không hợp lệ.' });
      return;
    }

    const sanitizedItems = body.items
      .map((item) => ({
        price: Number(item.price),
        quantity: Number(item.quantity),
      }))
      .filter((item) => Number.isFinite(item.price) && item.price >= 1000 && Number.isFinite(item.quantity) && item.quantity >= 1 && item.quantity <= 20);

    if (sanitizedItems.length === 0) {
      res.status(400).json({ error: 'Dữ liệu sản phẩm thanh toán không hợp lệ.' });
      return;
    }

    const paymentMethod = body.paymentMethod === 'card' ? 'card' : 'vietqr';
    let validVoucher: Voucher | null = null;
    if (body.voucher && typeof body.voucher === 'object' && typeof body.voucher.code === 'string') {
      const check = evaluateVoucher(body.voucher, sanitizedItems.reduce((s, i) => s + i.price * i.quantity, 0));
      if (check.valid) validVoucher = body.voucher;
    }

    const totals = calculateOrderTotals(sanitizedItems, validVoucher);
    const paymentRef = generatePaymentRef();
    const expiresAtMs = Date.now() + 15 * 60 * 1000;
    const orderCode = typeof body.orderCode === 'string' && /^[A-Z0-9-]+$/.test(body.orderCode)
      ? body.orderCode.slice(0, 24)
      : paymentRef;

    const sessionToken = signPaymentSession({
      paymentRef,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      total: totals.total,
      paymentMethod,
      expiresAt: expiresAtMs,
    });

    const transferContent = `SOI ${orderCode}`;
    const qrPayload = `VIETQR|VCB|1042888999|SOI STUDIO|${totals.total}|${transferContent}`;

    res.json({
      paymentRef,
      sessionToken,
      subtotal: totals.subtotal,
      comboDiscount: totals.comboDiscount,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      total: totals.total,
      qrPayload,
      bankInfo: {
        bankName: 'Vietcombank (VCB)',
        accountNumber: '1042 888 999',
        accountName: 'CONG TY TNHH SOI STUDIO',
        transferContent,
      },
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  });

  app.post('/api/payments/confirm', (req, res) => {
    const body = req.body as { sessionToken?: unknown };
    if (typeof body.sessionToken !== 'string' || !body.sessionToken.includes('.')) {
      res.status(400).json({ error: 'Thiếu mã phiên thanh toán.' });
      return;
    }

    const verified = verifyPaymentSession(body.sessionToken);
    if (!verified) {
      res.status(400).json({ error: 'Phiên thanh toán không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    res.json({
      verified: true,
      paymentRef: verified.paymentRef,
      total: verified.total,
      paymentMethod: verified.paymentMethod,
      paidAt: new Date().toISOString(),
    });
  });

  // ─── Server-side AI Routes (Gemini Helium via Interactions API) ───
  app.post('/api/ai/stylist', async (req, res) => {
    const body = req.body as {
      productName?: unknown;
      category?: unknown;
      material?: unknown;
      fit?: unknown;
      color?: unknown;
      occasion?: unknown;
    };
    const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 120) : '';
    if (!productName) {
      res.status(400).json({ error: 'Thiếu thông tin sản phẩm để tư vấn phối đồ.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Chưa cấu hình khóa API Gemini trong Settings > Secrets.' });
      return;
    }
    const prompt = [
      `Sản phẩm: ${productName}`,
      `Danh mục: ${typeof body.category === 'string' ? body.category : 'unisex'}`,
      `Chất liệu: ${typeof body.material === 'string' ? body.material : 'Cotton 280GSM'}`,
      `Phom: ${typeof body.fit === 'string' ? body.fit : 'Boxy'}`,
      `Màu đang chọn: ${typeof body.color === 'string' ? body.color : 'Trung tính'}`,
      `Dịp mặc mong muốn: ${typeof body.occasion === 'string' && body.occasion.trim() ? body.occasion.trim().slice(0, 120) : 'Đi học, đi làm, dạo phố'}`,
      'Hãy gợi ý 3 cách phối đồ thực tế, ngắn gọn, hiện đại bằng tiếng Việt.',
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: 'Bạn là stylist thời trang tối giản của SỢI Studio. Trả lời đúng JSON tiếng Việt ngắn gọn, thiết thực.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              outfits: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    items: { type: 'string' },
                    tip: { type: 'string' },
                  },
                  required: ['title', 'items', 'tip'],
                },
              },
              colorPairing: { type: 'string' },
            },
            required: ['summary', 'outfits', 'colorPairing'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Không nhận được gợi ý từ AI.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi dịch vụ AI stylist.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/support-bot', async (req, res) => {
    const body = req.body as { message?: unknown; catalogSummary?: unknown; voucherSummary?: unknown };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    if (!message) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Trợ lý AI chưa sẵn sàng. Bạn có thể chuyển sang chat trực tiếp với nhân viên.' });
      return;
    }
    const catalog = typeof body.catalogSummary === 'string' ? body.catalogSummary.slice(0, 1200) : '';
    const vouchers = typeof body.voucherSummary === 'string' ? body.voucherSummary.slice(0, 500) : '';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Câu hỏi khách: ${message}\n\nSản phẩm hiện có: ${catalog}\nVoucher đang bật: ${vouchers}`,
        system_instruction:
          'Bạn là trợ lý CSKH 24/7 của shop áo thun SỢI Studio. Chính sách: freeship đơn từ 499.000₫ (phí chuẩn 30.000₫), combo 2 áo giảm 10%, combo 3+ áo giảm 15%, đổi size miễn phí 30 ngày, thanh toán VietQR/Thẻ/COD. Bảng size tham khảo: S (45-54kg), M (55-64kg), L (65-74kg), XL (75-85kg), XXL (86-98kg). Trả lời lịch sự, súc tích 2-4 câu bằng tiếng Việt. Nếu khách hỏi khiếu nại đơn cụ thể, set suggestHandoff=true.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              suggestHandoff: { type: 'boolean' },
            },
            required: ['reply', 'suggestHandoff'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phản hồi được lúc này.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối trợ lý AI.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/product-copy', async (req, res) => {
    const body = req.body as {
      name?: unknown;
      category?: unknown;
      material?: unknown;
      fit?: unknown;
      price?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên sản phẩm trước khi tạo nội dung.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Chưa cấu hình khóa API Gemini trong Settings > Secrets.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Tên áo: ${name}\nDanh mục: ${body.category || 'unisex'}\nChất liệu: ${body.material || 'Cotton'}\nPhom: ${body.fit || 'Boxy'}\nGiá bán: ${body.price || ''} VNĐ`,
        system_instruction:
          'Bạn là chuyên gia content thời trang tối giản cho SỢI Studio. Hãy viết nội dung tiếng Việt tự nhiên, không phóng đại: mô tả sản phẩm chuẩn SEO (2-3 câu), caption Facebook, caption TikTok ngắn cuốn hút và chuỗi hashtag Instagram.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              facebookCaption: { type: 'string' },
              tiktokCaption: { type: 'string' },
              hashtags: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['description', 'facebookCaption', 'tiktokCaption', 'hashtags'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI không trả về nội dung.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tạo nội dung sản phẩm.';
      res.status(502).json({ error: msg });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname);
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Không tìm thấy endpoint.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SỢI Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
