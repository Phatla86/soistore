export type AppRoute = 'store' | 'admin' | 'staff' | 'pos' | 'affiliate' | 'attendance' | 'care';

export const STORE_DOCUMENT_TITLE = 'SỢI STORE — Áo Thun Thời Trang Nam Nữ';
export const ADMIN_DOCUMENT_TITLE = 'SỢI STORE — Cổng Quản lý & Chủ sở hữu';
export const STAFF_DOCUMENT_TITLE = 'SỢI STORE — Cổng Nhân viên Vận hành';
export const POS_DOCUMENT_TITLE = 'SỢI STORE — Bán hàng tại quầy (POS)';
export const AFFILIATE_DOCUMENT_TITLE = 'SỢI STORE — Trang Cộng tác viên / KOL';
export const ATTENDANCE_DOCUMENT_TITLE = 'SỢI STORE — Web Chấm Công Nhân Viên & Quản Lý';
export const CARE_DOCUMENT_TITLE = 'SỢI STORE — Hướng dẫn Bảo quản & Đổi Size';

export function resolveAppRoute(pathname: string): AppRoute {
  const cleanPath = (pathname || '/').trim().toLowerCase();
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    return 'admin';
  }
  if (cleanPath === '/pos' || cleanPath.startsWith('/pos/')) {
    return 'pos';
  }
  if (cleanPath === '/staff' || cleanPath.startsWith('/staff/') || cleanPath === '/nhan-vien') {
    return 'staff';
  }
  if (
    cleanPath === '/cham-cong' ||
    cleanPath.startsWith('/cham-cong/') ||
    cleanPath === '/chamcong' ||
    cleanPath.startsWith('/chamcong/') ||
    cleanPath === '/attendance' ||
    cleanPath.startsWith('/attendance/') ||
    cleanPath === '/checkin'
  ) {
    return 'attendance';
  }
  if (
    cleanPath === '/affiliate' ||
    cleanPath.startsWith('/affiliate/') ||
    cleanPath === '/kol' ||
    cleanPath.startsWith('/kol/')
  ) {
    return 'affiliate';
  }
  if (cleanPath === '/care' || cleanPath.startsWith('/care/')) {
    return 'care';
  }
  return 'store';
}

export function extractCareSkuFromPath(pathname: string): string {
  const match = (pathname || '').trim().match(/^\/care\/([^/?#]+)/i);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]).trim().toUpperCase();
  } catch {
    return match[1].trim().toUpperCase();
  }
}

export function getPathForRoute(
  route: AppRoute,
): '/' | '/admin' | '/staff' | '/pos' | '/affiliate' | '/cham-cong' | '/care' {
  if (route === 'admin') return '/admin';
  if (route === 'pos') return '/pos';
  if (route === 'staff') return '/staff';
  if (route === 'attendance') return '/cham-cong';
  if (route === 'affiliate') return '/affiliate';
  if (route === 'care') return '/care';
  return '/';
}
