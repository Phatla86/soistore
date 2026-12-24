export type AppRoute = 'store' | 'admin' | 'affiliate';

export const STORE_DOCUMENT_TITLE = 'SỢI Studio — Áo Thun Thời Trang Nam Nữ';
export const ADMIN_DOCUMENT_TITLE = 'SỢI Studio — Cổng Quản lý';
export const AFFILIATE_DOCUMENT_TITLE = 'SỢI Studio — Trang Cộng tác viên / KOL';

export function resolveAppRoute(pathname: string): AppRoute {
  const cleanPath = (pathname || '/').trim().toLowerCase();
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    return 'admin';
  }
  if (cleanPath === '/affiliate' || cleanPath.startsWith('/affiliate/') || cleanPath === '/kol') {
    return 'affiliate';
  }
  return 'store';
}

export function getPathForRoute(route: AppRoute): '/' | '/admin' | '/affiliate' {
  if (route === 'admin') return '/admin';
  if (route === 'affiliate') return '/affiliate';
  return '/';
}
