import { Router } from 'express';
import { validateHomepageContentUrls } from '../../src/utils/homepageContent';
import { isFullAdminRole, verifyAdminRequest } from '../middleware/authGuard';
import {
  getHomepageContent,
  saveHomepageContent,
} from '../services/homepageContentService';

export function createHomepageContentRouter(): Router {
  const router = Router();

  router.get('/api/homepage-content', async (_req, res) => {
    try {
      const result = await getHomepageContent(true);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.json({
        ok: true,
        content: result.content,
        storageMode: result.storageMode,
      });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Không thể tải cấu hình nội dung trang chủ.',
      });
    }
  });

  router.put('/api/admin/homepage-content', async (req, res) => {
    const adminCheck = await verifyAdminRequest(
      req.headers.authorization,
      req.headers['x-admin-gate-token'],
    );
    if (!adminCheck.ok) {
      res.status(401).json({
        ok: false,
        error: adminCheck.error || 'Yêu cầu xác thực quản trị viên.',
      });
      return;
    }

    if (!isFullAdminRole(adminCheck)) {
      res.status(403).json({
        ok: false,
        error: 'Chỉ Chủ shop (Admin / Owner) mới có quyền cập nhật nội dung trang chủ.',
      });
      return;
    }

    const urlError = validateHomepageContentUrls(req.body);
    if (urlError) {
      res.status(400).json({ ok: false, error: urlError });
      return;
    }

    try {
      const result = await saveHomepageContent(req.body, adminCheck.email || 'admin@soistore.id.vn');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.json({
        ok: true,
        content: result.content,
        storageMode: result.storageMode,
      });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Không thể lưu nội dung trang chủ lúc này.',
      });
    }
  });

  return router;
}
