import crypto from 'crypto';
import type { Voucher } from '../../src/types';
import {
  getAdminFirestore,
  getCollectionDocs,
  isFirestoreConnected,
  setCollectionDoc,
  toFirestoreTimestamp,
} from '../../serverFirestoreStore';
import { getAuthoritativeShopInfo } from '../repositories/firestoreRepository';
import { sendCustomerBirthdayEmail, isValidCustomerEmail } from './emailService';
import { sendTelegramPlainMessage } from './telegramService';

export interface VietnamDateParts {
  year: number;
  month: number;
  day: number;
  mmdd: string;
  ymd: string;
  hour: number;
  minute: number;
}

export function getVietnamTodayParts(now = new Date()): VietnamDateParts {
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const year = vn.getUTCFullYear();
  const month = vn.getUTCMonth() + 1;
  const day = vn.getUTCDate();
  const hour = vn.getUTCHours();
  const minute = vn.getUTCMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    year,
    month,
    day,
    mmdd: `${pad(month)}-${pad(day)}`,
    ymd: `${year}-${pad(month)}-${pad(day)}`,
    hour,
    minute,
  };
}

export function normalizeBirthdayMonthDay(raw?: string | null): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value);
  if (isoMatch) {
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const vnMatch = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/.exec(value);
  if (vnMatch) {
    const d = Number(vnMatch[1]);
    const m = Number(vnMatch[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return null;
}

export function isBirthdayMatch(birthdayStr: string | undefined | null, todayMmDd: string): boolean {
  const normalized = normalizeBirthdayMonthDay(birthdayStr);
  return Boolean(normalized && normalized === todayMmDd);
}

export function buildBirthdayVoucherCode(uidOrEmail: string, year: number): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${uidOrEmail.toLowerCase()}:${year}`)
    .digest('hex')
    .slice(0, 5)
    .toUpperCase();
  return `HPBD15-${String(year).slice(-2)}${hash}`;
}

export function buildBirthdayVoucherDoc(params: {
  uid: string;
  customerName: string;
  year: number;
  now?: Date;
}): { id: string; code: string; expiresAtIso: string; expiresAtLabel: string; voucher: Record<string, unknown> } {
  const now = params.now || new Date();
  const code = buildBirthdayVoucherCode(params.uid, params.year);
  const id = `bday-${params.year}-${params.uid.slice(0, 24).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const expiresAtIso = expiresAt.toISOString();
  const expiresAtLabel = expiresAt.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const voucher: Omit<Voucher, 'createdAt' | 'updatedAt'> = {
    id,
    code,
    title: `Quà sinh nhật ${params.customerName} (-15%)`.slice(0, 80),
    description: `Mã ưu đãi sinh nhật giảm 15% (tối đa 300.000₫), hiệu lực 7 ngày, dùng 1 lần duy nhất.`,
    discountType: 'percent',
    discountValue: 15,
    minOrderAmount: 0,
    maxDiscountAmount: 300_000,
    usageLimit: 1,
    usedCount: 0,
    perUserLimit: 1,
    active: true,
    expiresAt: expiresAtIso,
  };
  return { id, code, expiresAtIso, expiresAtLabel, voucher };
}

export function buildEmployeeBirthdayTelegramText(params: {
  brandName: string;
  employeeName: string;
  positionLabel: string;
  email: string;
  birthday: string;
  todayYmd: string;
}): string {
  return [
    `<b>🎂 NHẮC SINH NHẬT NHÂN VIÊN — ${params.brandName}</b>`,
    `Hôm nay (<code>${params.todayYmd}</code>) là sinh nhật của nhân viên:`,
    `• Họ tên: <b>${params.employeeName}</b>`,
    `• Vị trí: ${params.positionLabel}`,
    `• Email: ${params.email}`,
    `• Ngày sinh: <code>${params.birthday}</code>`,
    '',
    'Gợi ý: Gửi lời chúc hoặc chuẩn bị quà nhỏ cho bạn ấy nhé!',
  ].join('\n');
}

export interface BirthdayCheckSummary {
  ok: boolean;
  dateVn: string;
  customersMatched: number;
  customersSent: number;
  customersSkippedAlreadySent: number;
  employeesMatched: number;
  employeesNotified: number;
  employeesSkippedAlreadySent: number;
  details: string[];
}

interface FirestoreUserBirthdayRow {
  uid?: string;
  email?: string;
  displayName?: string;
  birthday?: string;
  birthDate?: string;
  lastBirthdaySentYear?: number;
}

interface FirestoreEmployeeBirthdayRow {
  id?: string;
  email?: string;
  fullName?: string;
  position?: string;
  birthday?: string;
  lastBirthdaySentYear?: number;
  active?: boolean;
}

const POSITION_LABELS_VI: Record<string, string> = {
  cashier: 'Thu ngân',
  packer: 'Đóng gói',
  support: 'CSKH',
  manager: 'Quản lý ca',
};

export async function runDailyBirthdayCheck(options?: {
  now?: Date;
}): Promise<BirthdayCheckSummary> {
  const now = options?.now || new Date();
  const today = getVietnamTodayParts(now);
  const summary: BirthdayCheckSummary = {
    ok: true,
    dateVn: today.ymd,
    customersMatched: 0,
    customersSent: 0,
    customersSkippedAlreadySent: 0,
    employeesMatched: 0,
    employeesNotified: 0,
    employeesSkippedAlreadySent: 0,
    details: [],
  };

  if (!isFirestoreConnected()) {
    summary.details.push('Firestore chưa kết nối nên không thể quét danh sách sinh nhật.');
    return summary;
  }

  const shopInfo = await getAuthoritativeShopInfo();
  const brandName = (shopInfo.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const db = getAdminFirestore();

  // 1. Scan customers in Firestore users collection
  const userDocs = await getCollectionDocs<FirestoreUserBirthdayRow>('users', 1000);
  for (const row of userDocs) {
    const data = row.data || {};
    const bday = data.birthday || data.birthDate || '';
    if (!isBirthdayMatch(bday, today.mmdd)) continue;
    summary.customersMatched += 1;

    if (Number(data.lastBirthdaySentYear) === today.year) {
      summary.customersSkippedAlreadySent += 1;
      continue;
    }

    const email = (data.email || '').trim();
    if (!isValidCustomerEmail(email)) {
      summary.details.push(`Bỏ qua khách ${data.displayName || row.id} vì chưa có email hợp lệ.`);
      continue;
    }

    const customerName = (data.displayName || email.split('@')[0] || 'Khách hàng thân thiết').trim();
    const voucherBundle = buildBirthdayVoucherDoc({
      uid: row.id,
      customerName,
      year: today.year,
      now,
    });

    try {
      if (db) {
        const ts = toFirestoreTimestamp(now.toISOString());
        await db.collection('vouchers').doc(voucherBundle.id).set(
          {
            ...voucherBundle.voucher,
            createdAt: ts,
            updatedAt: ts,
          },
          { merge: true },
        );
      } else {
        await setCollectionDoc('vouchers', voucherBundle.id, voucherBundle.voucher, true);
      }

      const emailRes = await sendCustomerBirthdayEmail({
        to: email,
        customerName,
        voucherCode: voucherBundle.code,
        discountPercent: 15,
        expiresAtLabel: voucherBundle.expiresAtLabel,
        shopInfo,
      });

      if (emailRes.ok) {
        await setCollectionDoc('users', row.id, { lastBirthdaySentYear: today.year }, true);
        summary.customersSent += 1;
        summary.details.push(`Đã tặng voucher ${voucherBundle.code} (-15%) & gửi email chúc mừng ${customerName} (${email}).`);
      } else {
        summary.details.push(`Đã tạo voucher ${voucherBundle.code} cho ${customerName} nhưng gửi mail lỗi: ${emailRes.error || 'unknown'}`);
      }
    } catch (err) {
      console.error('[birthdayService] Customer birthday error:', row.id, err);
      summary.details.push(`Lỗi xử lý sinh nhật khách ${customerName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 2. Scan active employees in Firestore hrEmployees collection
  const empDocs = await getCollectionDocs<FirestoreEmployeeBirthdayRow>('hrEmployees', 300);
  for (const row of empDocs) {
    const emp = row.data || {};
    if (emp.active === false) continue;
    if (!isBirthdayMatch(emp.birthday, today.mmdd)) continue;
    summary.employeesMatched += 1;

    if (Number(emp.lastBirthdaySentYear) === today.year) {
      summary.employeesSkippedAlreadySent += 1;
      continue;
    }

    const employeeName = (emp.fullName || emp.email || row.id).trim();
    const posLabel = POSITION_LABELS_VI[emp.position || ''] || emp.position || 'Nhân viên';
    const text = buildEmployeeBirthdayTelegramText({
      brandName,
      employeeName,
      positionLabel: posLabel,
      email: emp.email || '',
      birthday: emp.birthday || '',
      todayYmd: today.ymd,
    });

    try {
      const tg = await sendTelegramPlainMessage(text, shopInfo);
      if (tg.sent) {
        await setCollectionDoc('hrEmployees', row.id, { lastBirthdaySentYear: today.year }, true);
        summary.employeesNotified += 1;
        summary.details.push(`Đã gửi nhắc sinh nhật nhân viên ${employeeName} qua Telegram Chủ shop.`);
      } else {
        summary.details.push(`Không gửi được Telegram nhắc sinh nhật nhân viên ${employeeName}: ${tg.warning || 'unknown'}`);
      }
    } catch (err) {
      console.error('[birthdayService] Employee birthday error:', row.id, err);
    }
  }

  return summary;
}

let birthdayTimer: NodeJS.Timeout | null = null;
let lastAutoCheckedYmd = '';

export function startBirthdayScheduler(): void {
  if (birthdayTimer) return;
  birthdayTimer = setInterval(() => {
    const today = getVietnamTodayParts();
    // Run automatically once per day at/after 08:30 VN time
    if (today.ymd === lastAutoCheckedYmd) return;
    if (today.hour < 8 || (today.hour === 8 && today.minute < 30)) return;
    lastAutoCheckedYmd = today.ymd;
    void runDailyBirthdayCheck().catch((err) => {
      console.error('[birthdayService] Scheduled check failed:', err);
    });
  }, 10 * 60 * 1000);
  if (typeof birthdayTimer.unref === 'function') {
    birthdayTimer.unref();
  }
}
