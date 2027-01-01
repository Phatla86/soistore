export type AppRoute = 'store' | 'admin' | 'staff' | 'pos' | 'affiliate' | 'attendance' | 'care' | 'track';

export const STORE_DOCUMENT_TITLE = 'SỢI STORE — Áo Thun Thời Trang Nam Nữ';
export const ADMIN_DOCUMENT_TITLE = 'SỢI STORE — Cổng Quản lý & Chủ sở hữu';
export const STAFF_DOCUMENT_TITLE = 'SỢI STORE — Cổng Nhân viên Vận hành';
export const POS_DOCUMENT_TITLE = 'SỢI STORE — Bán hàng tại quầy (POS)';
export const AFFILIATE_DOCUMENT_TITLE = 'SỢI STORE — Trang Cộng tác viên / KOL';
export const ATTENDANCE_DOCUMENT_TITLE = 'SỢI STORE — Web Chấm Công Nhân Viên & Quản Lý';
export const CARE_DOCUMENT_TITLE = 'SỢI STORE — Hướng dẫn Bảo quản & Đổi Size';
export const TRACK_DOCUMENT_TITLE = 'SỢI STORE — Tra cứu đơn hàng';

export function getDocumentTitle(route: AppRoute, language: 'vi' | 'en' = 'vi'): string {
  if (language === 'en') {
    switch (route) {
      case 'admin':
        return 'SỢI STORE — Admin & Owner Portal';
      case 'pos':
        return 'SỢI STORE — POS Terminal';
      case 'staff':
        return 'SỢI STORE — Staff Operations Portal';
      case 'attendance':
        return 'SỢI STORE — Staff Attendance & Timeclock';
      case 'affiliate':
        return 'SỢI STORE — Affiliate & KOL Portal';
      case 'care':
        return 'SỢI STORE — Fabric Care & Size Exchange';
      case 'track':
        return 'SỢI STORE — Order Tracking';
      default:
        return 'SỢI STORE — Minimalist Heavyweight Cotton Tees';
    }
  }
  switch (route) {
    case 'admin':
      return ADMIN_DOCUMENT_TITLE;
    case 'pos':
      return POS_DOCUMENT_TITLE;
    case 'staff':
      return STAFF_DOCUMENT_TITLE;
    case 'attendance':
      return ATTENDANCE_DOCUMENT_TITLE;
    case 'affiliate':
      return AFFILIATE_DOCUMENT_TITLE;
    case 'care':
      return CARE_DOCUMENT_TITLE;
    case 'track':
      return TRACK_DOCUMENT_TITLE;
    default:
      return STORE_DOCUMENT_TITLE;
  }
}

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
  if (
    cleanPath === '/tra-cuu' ||
    cleanPath.startsWith('/tra-cuu/') ||
    cleanPath === '/track' ||
    cleanPath.startsWith('/track/') ||
    cleanPath === '/track-order'
  ) {
    return 'track';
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
): '/' | '/admin' | '/staff' | '/pos' | '/affiliate' | '/cham-cong' | '/care' | '/tra-cuu' {
  if (route === 'admin') return '/admin';
  if (route === 'pos') return '/pos';
  if (route === 'staff') return '/staff';
  if (route === 'attendance') return '/cham-cong';
  if (route === 'affiliate') return '/affiliate';
  if (route === 'care') return '/care';
  if (route === 'track') return '/tra-cuu';
  return '/';
}

export function isOpsPortalRoute(route: AppRoute): boolean {
  return (
    route === 'admin' ||
    route === 'pos' ||
    route === 'staff' ||
    route === 'attendance' ||
    route === 'affiliate'
  );
}

export function isOpsPortalPath(pathname: string): boolean {
  return isOpsPortalRoute(resolveAppRoute(pathname));
}

export function isStorefrontDarkRoute(route: AppRoute): boolean {
  return route === 'store' || route === 'track';
}

export function isStorefrontDarkPath(pathname: string): boolean {
  return isStorefrontDarkRoute(resolveAppRoute(pathname));
}
