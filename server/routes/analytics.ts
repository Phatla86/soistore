import { Router } from 'express';
import {
  classifyTrafficSource,
  isBotUserAgent,
  isStorefrontAnalyticsPath,
  normalizeTrafficSource,
} from '../../src/utils/analytics';
import { verifyAdminRequest } from '../middleware/authGuard';
import { analyticsRateLimiter } from '../middleware/rateLimiter';
import {
  getDailyTrafficReport,
  recordDailyTrafficPageview,
} from '../services/trafficService';

export function createAnalyticsRouter(): Router {
  const router = Router();

  router.post('/api/analytics/pageview', analyticsRateLimiter, async (req, res) => {
    try {
      const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
      if (isBotUserAgent(userAgent)) {
        res.json({ ok: true, counted: false, reason: 'bot_filtered' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawPath = typeof body.path === 'string' ? body.path.trim().slice(0, 200) : '/';

      if (!isStorefrontAnalyticsPath(rawPath)) {
        res.json({ ok: true, counted: false, reason: 'excluded_route' });
        return;
      }

      const rawSearch = typeof body.search === 'string' ? body.search.slice(0, 300) : '';
      const rawReferrer = typeof body.referrer === 'string' ? body.referrer.slice(0, 300) : '';
      const rawUtmSource = typeof body.utmSource === 'string' ? body.utmSource.slice(0, 80) : '';
      const rawHost = typeof req.headers.host === 'string' ? req.headers.host.split(':')[0] : '';

      const classified =
        typeof body.source === 'string' &&
        ['tiktok', 'facebook', 'google', 'kol', 'kol_utm', 'direct'].includes(body.source)
          ? normalizeTrafficSource(body.source)
          : classifyTrafficSource({
              search: rawSearch,
              referrer: rawReferrer,
              utmSource: rawUtmSource,
              currentHost: rawHost,
            });

      const result = await recordDailyTrafficPageview(classified);
      res.json({
        ok: true,
        counted: true,
        dateYmd: result.dateYmd,
        source: result.source,
      });
    } catch {
      res.json({ ok: true, counted: false });
    }
  });

  router.get('/api/admin/analytics/traffic', async (req, res) => {
    const adminCheck = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    if (!adminCheck.ok) {
      res.status(403).json({
        ok: false,
        error: adminCheck.error || 'Yêu cầu xác thực quản trị viên.',
      });
      return;
    }

    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
    const traffic = await getDailyTrafficReport(rawDate);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({
      ok: true,
      traffic,
      today: traffic.today,
      last7Days: traffic.last7Days,
      totals7Days: traffic.totals7Days,
    });
  });

  return router;
}
