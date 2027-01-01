import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { env } from './server/config/env';
import { deviceRevocationMiddleware } from './server/middleware/authGuard';
import { globalErrorHandler } from './server/middleware/errorHandler';
import { httpRequestLogger, logger } from './server/middleware/logger';
import {
  aiRateLimiter,
  notifyRateLimiter,
  orderRateLimiter,
  passcodeRateLimiter,
  webhookRateLimiter,
} from './server/middleware/rateLimiter';
import {
  prototypePollutionGuard,
  securityHeadersMiddleware,
} from './server/middleware/security';
import {
  ensureHydratedFromFirestore,
  getAuthoritativeShopInfo,
} from './server/repositories/firestoreRepository';
import { createAdminRouter } from './server/routes/admin';
import { createAnalyticsRouter } from './server/routes/analytics';
import { createApprovalsRouter } from './server/routes/approvals';
import { createHomepageContentRouter } from './server/routes/homepageContent';
import { mountAffiliateRoutes } from './server/routes/affiliate';
import { mountHrRoutes } from './server/routes/hr';
import { createOrdersRouter } from './server/routes/orders';
import { createPaymentsRouter } from './server/routes/payments';
import { mountSpaHtmlRoutes } from './server/routes/spaHtml';
import {
  maybeTriggerCatchUpDailyReport,
  startDailySummaryScheduler,
} from './server/services/dailySummaryService';
import { startBirthdayScheduler } from './server/services/birthdayService';
import { attachRealtimeServer } from './server/services/realtimeService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  fs.mkdirSync(env.uploadsDir, { recursive: true });
  fs.mkdirSync(env.dataDir, { recursive: true });

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });

  app.use(
    '/uploads',
    express.static(env.uploadsDir, {
      fallthrough: true,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );
  app.use('/uploads', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).end();
  });

  app.use('/api/uploads', express.json({ limit: '6mb' }));
  app.use('/api/ai/visual-search', express.json({ limit: '6mb' }));
  app.use('/api/ai/try-on', express.json({ limit: '6mb' }));
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(prototypePollutionGuard);
  app.use(httpRequestLogger);

  app.use('/api', async (req, _res, next) => {
    try {
      await ensureHydratedFromFirestore();
    } catch {
      // Storage fallback handled in repository layer
    }
    if (!req.path.startsWith('/cron/')) {
      maybeTriggerCatchUpDailyReport();
    }
    next();
  });

  app.use((req, res, next) => {
    if (
      req.path === '/sw.js' ||
      req.path === '/manifest.webmanifest' ||
      req.path === '/manifest.json' ||
      req.path === '/manifest-admin.json' ||
      req.path === '/manifest-staff.json' ||
      req.path === '/manifest-pos.json' ||
      req.path === '/manifest-chamcong.json' ||
      req.path === '/manifest-kol.json'
    ) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  app.use('/api/orders/guest', orderRateLimiter);
  app.use('/api/orders/track', orderRateLimiter);
  app.use('/api/payments/create-session', orderRateLimiter);
  app.use('/api/payments/stripe/checkout', orderRateLimiter);
  app.use('/api/payments/confirm', orderRateLimiter);
  app.use('/api/uniform-requests', orderRateLimiter);
  app.use('/api/return-requests', orderRateLimiter);
  app.use('/api/notifications', notifyRateLimiter);
  app.use('/api/admin/orders', notifyRateLimiter);
  app.use('/api/ai', aiRateLimiter);
  app.use('/api/admin/passcode/verify', passcodeRateLimiter);
  app.use('/api/webhooks/vietqr', webhookRateLimiter);
  app.use('/api/webhooks/stripe', webhookRateLimiter);
  app.use('/api', deviceRevocationMiddleware);

  const server = http.createServer(app);
  const { broadcast, getActiveClientCount } = attachRealtimeServer(server);

  app.use(createAdminRouter({ ai, broadcast, getActiveClientCount }));
  app.use(createAnalyticsRouter());
  app.use(createHomepageContentRouter());
  app.use(createApprovalsRouter(broadcast));
  app.use(createPaymentsRouter(broadcast));
  app.use(createOrdersRouter(broadcast));

  mountAffiliateRoutes({ app, ai, broadcast });
  mountHrRoutes(app, broadcast);

  await mountSpaHtmlRoutes(app, __dirname);
  app.use(globalErrorHandler);

  void ensureHydratedFromFirestore().then(() => {
    void getAuthoritativeShopInfo(true);
    startDailySummaryScheduler();
    maybeTriggerCatchUpDailyReport();
    startBirthdayScheduler();
  });

  server.listen(env.port, '0.0.0.0', () => {
    logger.info('server', 'SỢI STORE server started', {
      port: env.port,
      env: env.nodeEnv,
      appUrl: env.appUrl,
    });
  });
}

startServer().catch((err) => {
  logger.error('server', 'Failed to start server', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
