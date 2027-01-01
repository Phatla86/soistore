import type { MemberTierCode, MemberTierSummary, Order } from '../types';
import { normalizePhoneForLookup } from './commerce';

export const MEMBER_TIER_THRESHOLDS = {
  silver: 1_000_000,
  gold: 3_000_000,
} as const;

export const POINTS_PER_VND = 10_000;

export function classifyMemberTier(completedSpend: number): MemberTierSummary {
  const safeSpend = Math.max(0, Math.round(Number(completedSpend) || 0));
  const points = Math.floor(safeSpend / POINTS_PER_VND);

  let tier: MemberTierCode = 'member';
  let label = 'Member';
  let nextTier: MemberTierCode | null = 'silver';
  let nextTierLabel: string | null = 'Silver';
  let nextTierThreshold: number | null = MEMBER_TIER_THRESHOLDS.silver;

  if (safeSpend >= MEMBER_TIER_THRESHOLDS.gold) {
    tier = 'gold';
    label = 'Gold';
    nextTier = null;
    nextTierLabel = null;
    nextTierThreshold = null;
  } else if (safeSpend >= MEMBER_TIER_THRESHOLDS.silver) {
    tier = 'silver';
    label = 'Silver';
    nextTier = 'gold';
    nextTierLabel = 'Gold';
    nextTierThreshold = MEMBER_TIER_THRESHOLDS.gold;
  }

  const remainingToNext = nextTierThreshold ? Math.max(0, nextTierThreshold - safeSpend) : 0;
  const progressPct = nextTierThreshold
    ? Math.min(100, Math.round((safeSpend / nextTierThreshold) * 100))
    : 100;

  return {
    tier,
    label,
    totalSpent: safeSpend,
    completedOrders: 0,
    points,
    nextTier,
    nextTierLabel,
    nextTierThreshold,
    remainingToNext,
    progressPct,
  };
}

export function computeMemberTierFromOrders(
  orders: Order[],
  identity?: { phone?: string; email?: string; userId?: string },
): MemberTierSummary {
  const targetPhone = identity?.phone ? normalizePhoneForLookup(identity.phone) : '';
  const targetEmail = identity?.email ? identity.email.trim().toLowerCase() : '';
  const targetUid = identity?.userId ? identity.userId.trim() : '';

  if (identity !== undefined && !targetPhone && !targetEmail && !targetUid) {
    return classifyMemberTier(0);
  }

  const matchedCompleted = orders.filter((order) => {
    if (order.status !== 'delivered') return false;
    if (identity === undefined) return true;

    const orderPhone = normalizePhoneForLookup(order.customerPhone || '');
    const orderEmail = (order.customerEmail || '').trim().toLowerCase();
    const orderUid = (order.userId || '').trim();

    if (targetPhone && orderPhone && orderPhone === targetPhone) return true;
    if (
      targetEmail &&
      orderEmail &&
      orderEmail !== 'guest@soistudio.vn' &&
      orderEmail !== 'guest@soistore.vn' &&
      orderEmail === targetEmail
    ) {
      return true;
    }
    if (targetUid && orderUid && orderUid === targetUid) return true;
    return false;
  });

  const totalSpent = matchedCompleted.reduce((sum, o) => sum + Math.max(0, Number(o.total) || 0), 0);
  const summary = classifyMemberTier(totalSpent);
  return {
    ...summary,
    completedOrders: matchedCompleted.length,
  };
}
