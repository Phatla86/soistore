import fs from 'fs';
import path from 'path';
import type { Express } from 'express';
import express from 'express';
import { injectRoutePwaAndThemeHtml } from '../../src/utils/pwaAndTheme';
import { env } from '../config/env';
import { ensureHydratedFromFirestore, getAuthoritativeShopInfo } from '../repositories/firestoreRepository';

async function renderRouteInjectedHtml(rawHtml: string, pathname: string): Promise<string> {
  try {
    await ensureHydratedFromFirestore();
  } catch {
    // Non-blocking fallback to default theme
  }
  const shopInfo = await getAuthoritativeShopInfo();
  return injectRoutePwaAndThemeHtml(rawHtml, {
    pathname,
    activeTheme: shopInfo.defaultTheme || 'y2k',
    brandSettings: {
      brandName: shopInfo.brandName,
      defaultTheme: shopInfo.defaultTheme,
      allowCustomerThemeSwitch: shopInfo.allowCustomerThemeSwitch,
    },
  });
}

export async function mountSpaHtmlRoutes(app: Express, entryDir: string): Promise<void> {
  if (env.isProd) {
    const distDir = path.resolve(entryDir);
    const prodIndexPath = path.join(distDir, 'index.html');
    const cachedProdHtmlTemplate = fs.existsSync(prodIndexPath) ? fs.readFileSync(prodIndexPath, 'utf8') : '';

    app.use((req, res, next) => {
      if (req.path === '/server.mjs' || req.path === '/server.mjs.map') {
        res.status(404).end();
        return;
      }
      next();
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/sw.js') ||
            /\/manifest(-[a-z]+)?\.json$/i.test(normalized) ||
            normalized.endsWith('/index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            return;
          }
          if (normalized.includes('/assets/') && !normalized.includes('/assets/branding/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return;
          }
          res.setHeader('Cache-Control', 'public, max-age=86400');
        },
      }),
    );

    app.get('*', async (req, res) => {
      const cleanPath = (req.originalUrl || req.path || '/').split('?')[0].split('#')[0] || '/';
      if (cleanPath.startsWith('/api/') || cleanPath.startsWith('/uploads/')) {
        res.status(404).json({ success: false, data: null, error: 'Không tìm thấy endpoint.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      const template = cachedProdHtmlTemplate || fs.readFileSync(prodIndexPath, 'utf8');
      const html = await renderRouteInjectedHtml(template, cleanPath);
      res.status(200).send(html);
    });
    return;
  }

  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  app.get('/@vite/client', async (_req, res, next) => {
    try {
      const result = await vite.transformRequest('/@vite/client');
      if (!result) {
        next();
        return;
      }
      const patchedCode = result.code.replace(
        /transport\.connect\(createHMRHandler\(handleMessage\)\);/,
        '/* HMR WebSocket disabled in middleware mode */',
      );
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.status(200).send(patchedCode);
    } catch (err) {
      next(err);
    }
  });
  app.use(vite.middlewares);

  const devIndexPath = path.resolve(process.cwd(), 'index.html');
  app.use('*', async (req, res, next) => {
    const cleanPath = (req.originalUrl || '/').split('?')[0].split('#')[0] || '/';
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      cleanPath.startsWith('/api/') ||
      cleanPath.startsWith('/uploads/') ||
      cleanPath === '/ws' ||
      /\.[a-zA-Z0-9]{1,8}$/.test(cleanPath)
    ) {
      next();
      return;
    }
    try {
      const rawTemplate = fs.readFileSync(devIndexPath, 'utf8');
      const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
      const injected = await renderRouteInjectedHtml(transformed, cleanPath);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).send(injected);
    } catch (err) {
      if (err instanceof Error) vite.ssrFixStacktrace(err);
      next(err);
    }
  });
}
