import test from 'node:test';
import assert from 'node:assert/strict';
import { containsPrototypePollutionKey } from './security';
import { canOperateOrders } from './authGuard';
import { canActorCancelOrder, isValidOrderTransition } from '../services/orderStateService';
import { verifyCronSecretHeader } from '../services/dailySummaryService';
import { mergeShopInfo } from '../../src/utils/shopInfo';
import { FREESHIP_THRESHOLD_VND } from '../../src/utils/commerce';
import {
  DEFAULT_OT_HOURLY_RATE,
  calculateMonthlyPayroll,
  type EmployeeCompProfile,
} from '../../src/utils/hrWorkforce';
import { isDemoRosterEmployee } from '../../src/utils/shiftRoster';

test('containsPrototypePollutionKey detects forbidden keys at any nesting depth and allows clean objects', () => {
  assert.equal(containsPrototypePollutionKey({ name: 'Áo thun', qty: 2 }), false);
  assert.equal(containsPrototypePollutionKey({ items: [{ id: 'p1', size: 'L' }] }), false);
  assert.equal(containsPrototypePollutionKey(JSON.parse('{"__proto__":{"isAdmin":true}}')), true);
  assert.equal(containsPrototypePollutionKey({ nested: { constructor: { prototype: {} } } }), true);
  assert.equal(containsPrototypePollutionKey({ items: [{ prototype: 'bad' }] }), true);
});

test('canOperateOrders denies staff with empty allowedSections array (no privilege escalation)', () => {
  assert.equal(
    canOperateOrders({ ok: true, roleTitle: 'staff', allowedSections: [] }),
    false,
  );
  assert.equal(
    canOperateOrders({ ok: true, roleTitle: 'staff', allowedSections: ['products'] }),
    false,
  );
  assert.equal(
    canOperateOrders({ ok: true, roleTitle: 'staff', allowedSections: ['orders'] }),
    true,
  );
  assert.equal(
    canOperateOrders({ ok: true, roleTitle: 'owner', allowedSections: [] }),
    true,
  );
});

test('order state machine locks customer cancellation after confirmation and rejects illegal transitions', () => {
  assert.equal(
    canActorCancelOrder({ currentStatus: 'pending', actorRole: 'customer', channel: 'customer_web' }).allowed,
    true,
  );
  for (const locked of ['confirmed', 'shipping', 'delivered', 'cancelled'] as const) {
    const res = canActorCancelOrder({ currentStatus: locked, actorRole: 'customer', channel: 'customer_web' });
    assert.equal(res.allowed, false);
    assert.equal(res.httpStatus, 403);
  }
  assert.equal(isValidOrderTransition('cancelled', 'delivered'), false);
  assert.equal(isValidOrderTransition('delivered', 'pending'), false);
  assert.equal(isValidOrderTransition('pending', 'confirmed'), true);
});

test('verifyCronSecretHeader uses length-safe timing-safe equality', () => {
  const secret = 'soi_super_secret_cron_2027';
  assert.equal(verifyCronSecretHeader(undefined, secret, secret), true);
  assert.equal(verifyCronSecretHeader(`Bearer ${secret}`, undefined, secret), true);
  assert.equal(verifyCronSecretHeader(undefined, 'soi_super_secret_cron_2026', secret), false);
  assert.equal(verifyCronSecretHeader(undefined, 'short', secret), false);
  assert.equal(verifyCronSecretHeader(undefined, undefined, secret), false);
});

test('mergeShopInfo enforces locked 7-day size exchange policy and 499,000 VND freeship threshold', () => {
  const normalized = mergeShopInfo({ returnDays: 30, freeShipThreshold: 490000 });
  assert.equal(normalized.returnDays, 7);
  assert.equal(normalized.freeShipThreshold, FREESHIP_THRESHOLD_VND);
  assert.equal(FREESHIP_THRESHOLD_VND, 499000);
});

test('HR payroll enforces locked 50,000 VND/hr overtime rate and strictly approved-only OT', () => {
  assert.equal(DEFAULT_OT_HOURLY_RATE, 50_000);
  const employee: EmployeeCompProfile = {
    id: 'emp-1',
    fullName: 'Nguyễn Minh',
    email: 'minh@soistore.id.vn',
    kpiRole: 'cskh',
    position: 'cashier',
    roleTitle: 'staff',
    allowedSections: ['orders'],
    baseMonthlySalary: 0,
    hourlyRate: 30_000,
    mealAllowancePerDay: 0,
    overtimeMultiplier: 1.5,
    latePenaltyPerMinute: 0,
    salesCommissionPct: 0,
    gradeLevel: 1,
    active: true,
  };
  const payroll = calculateMonthlyPayroll({
    month: '2026-03',
    employee,
    attendance: [],
    kpis: [],
    advances: [],
    otRequests: [
      {
        id: 'ot-pending',
        employeeId: 'emp-1',
        employeeName: 'Nguyễn Minh',
        employeeEmail: 'minh@soistore.id.vn',
        positionLabel: 'Bán hàng',
        date: '2026-03-10',
        startTime: '18:00',
        endTime: '20:00',
        hours: 2,
        ratePerHour: 50_000,
        estimatedPay: 100_000,
        workDescription: 'Kiểm kho tối',
        status: 'pending',
        createdAt: '2026-03-10T18:00:00.000Z',
      },
      {
        id: 'ot-rejected',
        employeeId: 'emp-1',
        employeeName: 'Nguyễn Minh',
        employeeEmail: 'minh@soistore.id.vn',
        positionLabel: 'Bán hàng',
        date: '2026-03-11',
        startTime: '18:00',
        endTime: '21:00',
        hours: 3,
        ratePerHour: 50_000,
        estimatedPay: 150_000,
        workDescription: 'Không hợp lệ',
        status: 'rejected',
        createdAt: '2026-03-11T18:00:00.000Z',
      },
      {
        id: 'ot-approved',
        employeeId: 'emp-1',
        employeeName: 'Nguyễn Minh',
        employeeEmail: 'minh@soistore.id.vn',
        positionLabel: 'Bán hàng',
        date: '2026-03-12',
        startTime: '18:00',
        endTime: '19:30',
        hours: 1.5,
        ratePerHour: 50_000,
        estimatedPay: 75_000,
        workDescription: 'Đóng hàng livestream',
        status: 'approved',
        createdAt: '2026-03-12T18:00:00.000Z',
      },
    ],
  });
  // Only the 1.5h approved OT enters payroll (1.5 * 50,000 = 75,000); pending & rejected OT must NOT be paid
  assert.equal(payroll.overtimeHours, 1.5);
  assert.equal(payroll.overtimeRatePerHour, 50_000);
  assert.equal(payroll.overtimePay, 75_000);
});

test('isDemoRosterEmployee identifies demo roster entries for strict live-mode exclusion', () => {
  assert.equal(
    isDemoRosterEmployee({ id: 'demo-emp-1', name: 'Demo Staff', email: 'demo@soistore.id.vn' }),
    true,
  );
  assert.equal(
    isDemoRosterEmployee({ id: 'emp-live-1', name: 'Nhân viên thật', email: 'real@soistore.id.vn' }),
    false,
  );
});
