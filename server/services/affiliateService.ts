import type { GoogleGenAI } from '@google/genai';
import type { Express } from 'express';
import {
  recordAffiliateConversionInDisk,
  registerStoreExtensions,
  resolvePersonalVoucherFromDisk,
  syncAffiliateOrderStatusInDisk,
} from '../../serverExtensions';
import { registerSuite100 } from '../../serverSuite100';
import type { Order, RealtimeEvent } from '../../src/types';
import { env } from '../config/env';
import { verifyAdminRequest } from '../middleware/authGuard';
import { getAuthoritativeShopInfo } from '../repositories/firestoreRepository';
import { guestOrdersStore } from '../repositories/orderRepository';
import { dispatchCustomerNotification } from './emailService';
import { dispatchShopAlert } from './telegramService';

export interface AffiliateRegistrationDeps {
  app: Express;
  ai: GoogleGenAI;
  broadcast: (event: RealtimeEvent) => void;
}

export function initializeAffiliateAndSuiteServices(deps: AffiliateRegistrationDeps): void {
  registerStoreExtensions({
    app: deps.app,
    ai: deps.ai,
    dataDir: env.dataDir,
    broadcast: (event) => deps.broadcast(event as RealtimeEvent),
    verifyAdminRequest,
    getShopInfo: getAuthoritativeShopInfo,
    notifyShopAlert: async (kind, title, lines) => {
      const shopInfo = await getAuthoritativeShopInfo();
      await dispatchShopAlert(shopInfo, kind, title, lines);
    },
    dispatchAbandonedEmail: async (payload) => {
      const shopInfo = await getAuthoritativeShopInfo();
      const entry = await dispatchCustomerNotification({
        shopInfo: { ...shopInfo, notifyViaEmail: true },
        event: 'abandoned_cart',
        recipientPhone: payload.recipientPhone,
        recipientEmail: payload.recipientEmail,
        recipientName: payload.recipientName,
        subject: payload.subject,
        message: payload.message,
      });
      return { deliveryMode: entry.deliveryMode };
    },
    getGuestOrders: () =>
      guestOrdersStore.map((g) => ({
        orderCode: g.order.orderCode,
        referralCode: g.order.referralCode,
        orderTotal: g.order.total,
        status: g.order.status,
        paymentStatus: g.order.paymentStatus,
        customerPhone: g.order.customerPhone,
        customerEmail: g.order.customerEmail,
        deliveredAt:
          g.order.status === 'delivered' && typeof g.order.updatedAt === 'string' ? g.order.updatedAt : undefined,
        createdAt: typeof g.order.createdAt === 'string' ? g.order.createdAt : undefined,
      })),
  });

  registerSuite100({
    app: deps.app,
    dataDir: env.dataDir,
    broadcast: (event) => deps.broadcast(event as RealtimeEvent),
    verifyAdminRequest,
  });
}

export function resolvePersonalVoucher(code: string) {
  return resolvePersonalVoucherFromDisk(env.dataDir, code);
}

export function trackAffiliateOrderConversion(
  broadcast: (event: RealtimeEvent) => void,
  order: Order,
): void {
  if (!order.referralCode) return;
  recordAffiliateConversionInDisk(env.dataDir, (event) => broadcast(event as RealtimeEvent), {
    code: order.referralCode,
    orderCode: order.orderCode,
    orderTotal: order.total,
    status: order.status,
    paymentStatus: order.paymentStatus,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    createdAt: typeof order.createdAt === 'string' ? order.createdAt : undefined,
  });
}

export function syncAffiliateOrderStatus(
  broadcast: (event: RealtimeEvent) => void,
  order: Order,
  deliveredAt?: string,
): void {
  syncAffiliateOrderStatusInDisk(env.dataDir, (event) => broadcast(event as RealtimeEvent), {
    orderCode: order.orderCode,
    referralCode: order.referralCode,
    orderTotal: order.total,
    status: order.status,
    paymentStatus: order.paymentStatus,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    deliveredAt,
    createdAt: typeof order.createdAt === 'string' ? order.createdAt : undefined,
  });
}
