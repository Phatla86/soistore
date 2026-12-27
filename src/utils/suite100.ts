import type { Order, Product, SizeOption } from '../types';

export type SuiteCategory =
  | 'conversion'
  | 'community'
  | 'marketing'
  | 'warehouse'
  | 'finance'
  | 'hr_security';

export interface SuiteFeatureDef {
  num: number;
  code: string;
  title: string;
  category: SuiteCategory;
  surface: 'storefront' | 'admin' | 'both';
  defaultEnabled: boolean;
}

export const SUITE_CATEGORY_LABELS: Record<SuiteCategory, string> = {
  conversion: 'Bán hàng & Chốt đơn',
  community: 'Cộng đồng & Giữ chân',
  marketing: 'Marketing & Ưu đãi',
  warehouse: 'Kho vận & Xưởng may',
  finance: 'Kế toán & Tài chính',
  hr_security: 'Nhân sự & Bảo mật',
};

export const SUITE_100_FEATURES: SuiteFeatureDef[] = [
  { num: 1, code: 'gift_wrap_card', title: 'Gói quà, thiệp lời chúc & ẩn giá', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 2, code: 'delivery_slot', title: 'Hẹn ngày / khung giờ giao hàng', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 3, code: 'buy_x_get_y', title: 'Mua X tặng Y / Deal kèm tự động', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 4, code: 'mystery_box', title: 'Túi mù (Mystery Box / Blind Box)', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 5, code: 'campaign_landing', title: 'Trang chiến dịch chạy Ads riêng', category: 'marketing', surface: 'both', defaultEnabled: true },
  { num: 6, code: 'shop_the_look', title: 'Gợi ý phối đồ hoàn chỉnh (Shop the Look)', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 7, code: 'social_proof', title: 'Thông báo khách vừa đặt hàng', category: 'marketing', surface: 'both', defaultEnabled: false },
  { num: 8, code: 'shoppable_video', title: 'Video ngắn kiểu TikTok mua ngay', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 9, code: 'subscription_pack', title: 'Đặt hàng định kỳ (Basic Pack)', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 10, code: 'ewarranty_care', title: 'Phiếu bảo hành & hướng dẫn giặt', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 11, code: 'ugc_gallery', title: 'Phòng trưng bày ảnh khách mặc thật', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 12, code: 'nps_csat', title: 'Khảo sát hài lòng sau nhận hàng (NPS)', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 13, code: 'store_credit', title: 'Ví khách hàng / Store Credit', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 14, code: 'share_wishlist', title: 'Wishlist chia sẻ qua đường dẫn', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 15, code: 'self_return_wizard', title: 'Đổi trả tự phục vụ theo mã đơn', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 16, code: 'abandoned_cart', title: 'Nhắc bỏ quên giỏ hàng tự động', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 17, code: 'cod_reconcile', title: 'Đối soát COD & phí ship theo CSV', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 18, code: 'production_batch', title: 'Lệnh sản xuất / gia công xưởng may', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 19, code: 'stocktake_mode', title: 'Kiểm kê kho bằng quét mã', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 20, code: 'supplier_ap', title: 'Công nợ nhà cung cấp & lịch trả', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 21, code: 'fraud_shield', title: 'Cảnh báo đơn bất thường / bom hàng', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 22, code: 'attendance_payroll', title: 'Chấm công, lương & hoa hồng nhân viên', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 23, code: 'task_board', title: 'Giao việc & checklist ca làm', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 24, code: 'popup_center', title: 'Trung tâm Popup sự kiện & Coupon', category: 'marketing', surface: 'both', defaultEnabled: false },
  { num: 25, code: 'product_flash_deal', title: 'Đồng hồ Flash Deal từng sản phẩm', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 26, code: 'backorder_queue', title: 'Hàng chờ đặt trước size hết hàng', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 27, code: 'fabric_compare', title: 'Bảng so sánh chất liệu vải trực quan', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 28, code: 'size_history', title: 'Đề xuất size theo lịch sử đơn cũ', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 29, code: 'scarcity_badge', title: 'Huy hiệu độ hiếm tự động', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 30, code: 'occasion_filter', title: 'Lọc theo dáng người / mục đích mặc', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 31, code: 'flip_360_view', title: 'Lật mặt trước–sau / xem 360°', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 32, code: 'macro_loupe', title: 'Kính lúp soi cận thớ vải', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 33, code: 'gift_progress', title: 'Thanh tiến độ mở khóa quà tặng giỏ', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 34, code: 'cart_upsell', title: 'Gợi ý mua thêm 1 chạm trong giỏ', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 35, code: 'express_checkout', title: 'Mua nhanh Express nhớ địa chỉ', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 36, code: 'split_payment', title: 'Tách thanh toán ví + CK / COD', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 37, code: 'province_eta', title: 'Ngày giao dự kiến theo tỉnh/thành', category: 'conversion', surface: 'storefront', defaultEnabled: true },
  { num: 38, code: 'group_buy', title: 'Mua nhóm / gom đơn bạn bè giá sỉ', category: 'conversion', surface: 'both', defaultEnabled: true },
  { num: 39, code: 'fit_profile', title: 'Hồ sơ số đo cá nhân (Fit Profile)', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 40, code: 'my_wardrobe', title: 'Tủ đồ đã mua (My Wardrobe)', category: 'community', surface: 'storefront', defaultEnabled: true },
  { num: 41, code: 'community_poll', title: 'Bình chọn mẫu sắp sản xuất', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 42, code: 'moodboards', title: 'Bộ sưu tập theo mùa / tâm trạng', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 43, code: 'student_ambassador', title: 'Trang Đại sứ sinh viên / CLB trường', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 44, code: 'trade_in', title: 'Thu cũ đổi mới (Trade-in Recycling)', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 45, code: 'bts_feed', title: 'Bảng tin hậu trường xưởng may (BTS)', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 46, code: 'lookbook_tags', title: 'Gắn tag & bình luận Lookbook', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 47, code: 'coa_serial', title: 'Chứng nhận chính hãng mã serial COA', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 48, code: 'video_reviews', title: 'Đánh giá video & lọc theo chiều cao', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 49, code: 'member_badges', title: 'Huy hiệu thành viên (Badges)', category: 'community', surface: 'storefront', defaultEnabled: true },
  { num: 50, code: 'gift_finder_quiz', title: 'Trắc nghiệm gợi ý quà tặng theo dịp', category: 'community', surface: 'both', defaultEnabled: true },
  { num: 51, code: 'bnpl_info', title: 'Trả góp / Mua trước trả sau (BNPL)', category: 'marketing', surface: 'both', defaultEnabled: true },
  { num: 52, code: 'happy_hour', title: 'Mã giảm theo khung giờ vàng', category: 'marketing', surface: 'both', defaultEnabled: true },
  { num: 53, code: 'payment_incentive', title: 'Ưu đãi khi chuyển khoản trước', category: 'marketing', surface: 'both', defaultEnabled: true },
  { num: 54, code: 'winback_auto', title: 'Ưu đãi kéo khách cũ >60 ngày quay lại', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 55, code: 'apology_voucher', title: 'Phát mã xin lỗi khi giao trễ', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 56, code: 'insert_qr', title: 'QR giảm giá kẹp gói hàng', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 57, code: 'banner_studio', title: 'Trình tạo banner / poster khuyến mãi', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 58, code: 'ab_testing', title: 'Thử nghiệm A/B tiêu đề & banner', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 59, code: 'ad_roas', title: 'Quản lý ngân sách Ads & ROAS/LTV', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 60, code: 'newsletter_segments', title: 'Bản tin Email theo phân khúc', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 61, code: 'catalog_feeds', title: 'Xuất Facebook & Google Catalog Feed', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 62, code: 'marketing_calendar', title: 'Lịch chiến dịch năm', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 63, code: 'push_prefs', title: 'Tùy chọn thông báo theo sở thích', category: 'marketing', surface: 'both', defaultEnabled: true },
  { num: 64, code: 'short_links', title: 'Link rút gọn gắn UTM thương hiệu', category: 'marketing', surface: 'admin', defaultEnabled: true },
  { num: 65, code: 'bin_locations', title: 'Sơ đồ vị trí kệ kho (Bin/Rack)', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 66, code: 'wave_picking', title: 'Nhặt hàng gộp theo đợt (Wave Picking)', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 67, code: 'parcel_weight', title: 'Cân nặng gói & cảnh báo lệch cước', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 68, code: 'packaging_inv', title: 'Quản lý vật tư đóng gói', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 69, code: 'multi_warehouse', title: 'Đa kho & chuyển kho nội bộ', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 70, code: 'reorder_forecast', title: 'Dự báo đặt hàng lại tự động', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 71, code: 'supplier_scorecard', title: 'Chấm điểm hiệu suất nhà cung cấp', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 72, code: 'bgrade_outlet', title: 'Kho hàng lỗi / Outlet B-grade', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 73, code: 'rtv_returns', title: 'Đổi trả xưởng / NCC (RTV)', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 74, code: 'courier_routes', title: 'Lập tuyến giao shipper nội bộ', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 75, code: 'bom_materials', title: 'Định mức nguyên phụ liệu (BOM)', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 76, code: 'qc_checklist', title: 'Nhật ký kiểm chất lượng lô (QC)', category: 'warehouse', surface: 'admin', defaultEnabled: true },
  { num: 77, code: 'pnl_statement', title: 'Báo cáo lãi lỗ chi tiết (P&L)', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 78, code: 'cashflow_forecast', title: 'Dự báo dòng tiền 30–90 ngày', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 79, code: 'eod_cash_close', title: 'Quỹ tiền mặt & chốt két cuối ngày', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 80, code: 'fixed_costs', title: 'Chi phí cố định & điểm hòa vốn', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 81, code: 'two_step_refund', title: 'Hoàn tiền ngân hàng duyệt 2 bước', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 82, code: 'contracts_vault', title: 'Lưu hợp đồng KOL/Xưởng & hạn', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 83, code: 'accounting_export', title: 'Xuất gói dữ liệu kế toán Excel/CSV', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 84, code: 'equipment_assets', title: 'Tài sản & thiết bị shop + bảo trì', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 85, code: 'dispute_log', title: 'Nhật ký khiếu nại & bồi thường', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 86, code: 'negative_margin', title: 'Cảnh báo biên lợi nhuận âm', category: 'finance', surface: 'admin', defaultEnabled: true },
  { num: 87, code: 'unified_inbox', title: 'Hộp thư khách hàng hợp nhất', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 88, code: 'round_robin', title: 'Phân công đơn & chat tự động', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 89, code: 'cskh_sla', title: 'Đo thời gian phản hồi SLA CSKH', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 90, code: 'internal_sop', title: 'Kho kiến thức nội bộ (SOP / Wiki)', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 91, code: 'leave_shift_swap', title: 'Nghỉ phép, đổi ca & tăng ca', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 92, code: 'kpi_bonus', title: 'Thưởng KPI tháng tự động', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 93, code: 'goal_tracker', title: 'Theo dõi mục tiêu doanh số trực quan', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 94, code: 'maintenance_mode', title: 'Chế độ bảo trì riêng thanh toán', category: 'hr_security', surface: 'both', defaultEnabled: false },
  { num: 95, code: 'granular_rbac', title: 'Ma trận phân quyền theo từng tab', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 96, code: 'ip_device_security', title: 'Giới hạn IP / thiết bị & nhật ký ĐN', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 97, code: 'backup_restore', title: 'Sao lưu & khôi phục dữ liệu 1 chạm', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 98, code: 'data_health', title: 'Kiểm tra sức khỏe dữ liệu shop', category: 'hr_security', surface: 'admin', defaultEnabled: true },
  { num: 99, code: 'multi_currency', title: 'Đa ngôn ngữ & quy đổi tiền tệ', category: 'hr_security', surface: 'both', defaultEnabled: true },
  { num: 100, code: 'morning_brief', title: 'Bảng tổng hợp sáng mỗi ngày', category: 'hr_security', surface: 'admin', defaultEnabled: true },
];

export interface GiftProgressTier {
  id: string;
  threshold: number;
  label: string;
  reward: string;
}

export interface BuyXGetYRule {
  id: string;
  title: string;
  minQty: number;
  discountType: 'pct_nth' | 'fixed';
  discountValue: number;
  active: boolean;
}

export interface MysteryBoxItem {
  id: string;
  title: string;
  description: string;
  price: number;
  retailValue: number;
  sizes: SizeOption[];
  remaining: number;
  active: boolean;
}

export interface ShoppableVideoItem {
  id: string;
  title: string;
  videoUrl: string;
  posterUrl: string;
  productId: string;
  caption: string;
  likes: number;
}

export interface CampaignItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  bannerUrl: string;
  voucherCode: string;
  active: boolean;
  clicks: number;
}

export interface ShortLinkItem {
  id: string;
  slug: string;
  targetUrl: string;
  utmSource: string;
  clicks: number;
  createdAt: string;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface CommunityPoll {
  id: string;
  question: string;
  active: boolean;
  options: PollOption[];
  createdAt: string;
}

export interface UgcSubmission {
  id: string;
  authorName: string;
  heightCm: number;
  weightKg: number;
  sizeWorn: SizeOption;
  productName: string;
  imageUrl: string;
  caption: string;
  approved: boolean;
  voucherCode: string;
  createdAt: string;
}

export interface NpsSurvey {
  id: string;
  orderCode: string;
  customerName: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface StoreCreditWallet {
  id: string;
  userKey: string;
  displayName: string;
  balance: number;
  history: Array<{ id: string; amount: number; reason: string; createdAt: string }>;
}

export interface FitProfileRecord {
  userId: string;
  heightCm: number;
  weightKg: number;
  shoulderCm: number;
  fitPref: 'slim' | 'regular' | 'oversized';
  recommendedSize: SizeOption;
  updatedAt: string;
}

export interface SharedWishlistRecord {
  code: string;
  ownerName: string;
  productIds: string[];
  createdAt: string;
}

export interface BackorderEntry {
  id: string;
  productId: string;
  productName: string;
  size: SizeOption;
  color: string;
  customerName: string;
  contact: string;
  createdAt: string;
}

export interface TradeInRequest {
  id: string;
  customerName: string;
  contact: string;
  itemCount: number;
  condition: string;
  status: 'pending' | 'approved' | 'completed';
  voucherCode: string;
  createdAt: string;
}

export interface AmbassadorApp {
  id: string;
  fullName: string;
  school: string;
  contact: string;
  socialUrl: string;
  referralCode: string;
  status: 'pending' | 'approved';
  createdAt: string;
}

export interface CoaSerialRecord {
  id: string;
  serialCode: string;
  productName: string;
  edition: string;
  issuedAt: string;
  ownerName: string;
  verifiedCount: number;
}

export interface SubscriptionPack {
  id: string;
  planName: string;
  cadence: 'monthly' | 'quarterly';
  size: SizeOption;
  colors: string;
  price: number;
  customerName: string;
  contact: string;
  active: boolean;
  createdAt: string;
}

export interface GroupBuyRoom {
  id: string;
  productId: string;
  productName: string;
  targetMembers: number;
  currentMembers: number;
  groupPrice: number;
  normalPrice: number;
  hostName: string;
  active: boolean;
}

export interface BtsPost {
  id: string;
  title: string;
  stage: string;
  summary: string;
  createdAt: string;
}

export interface MoodboardItem {
  id: string;
  title: string;
  mood: string;
  description: string;
  productIds: string[];
}

export interface SuiteGenericRecord {
  id: string;
  [key: string]: unknown;
}

export interface Suite100State {
  enabledFeatures: Record<string, boolean>;
  settings: {
    maintenanceMode: boolean;
    maintenanceMessage: string;
    goalMonthlyRevenue: number;
    socialProofEnabled: boolean;
    socialProofNames: string;
    popupEnabled: boolean;
    popupTitle: string;
    popupSubtitle: string;
    popupCode: string;
    happyHourEnabled: boolean;
    happyHourStart: string;
    happyHourEnd: string;
    happyHourCode: string;
    paymentIncentivePct: number;
    bnplEnabled: boolean;
    giftWrapEnabled: boolean;
    giftWrapFee: number;
    prepayBadgeText: string;
    allowIpList: string;
    defaultCurrency: 'VND' | 'USD' | 'JPY' | 'KRW';
    usdRate: number;
    jpyRate: number;
    krwRate: number;
    abVariantA: string;
    abVariantB: string;
    abViewsA: number;
    abViewsB: number;
    abConvA: number;
    abConvB: number;
  };
  giftProgressTiers: GiftProgressTier[];
  buyXGetYRules: BuyXGetYRule[];
  mysteryBoxes: MysteryBoxItem[];
  videos: ShoppableVideoItem[];
  campaigns: CampaignItem[];
  shortLinks: ShortLinkItem[];
  polls: CommunityPoll[];
  ugcGallery: UgcSubmission[];
  surveys: NpsSurvey[];
  wallets: StoreCreditWallet[];
  fitProfiles: FitProfileRecord[];
  sharedWishlists: SharedWishlistRecord[];
  backorders: BackorderEntry[];
  tradeIns: TradeInRequest[];
  ambassadors: AmbassadorApp[];
  coaSerials: CoaSerialRecord[];
  subscriptions: SubscriptionPack[];
  groupBuys: GroupBuyRoom[];
  btsPosts: BtsPost[];
  moodboards: MoodboardItem[];
  abandonedCarts: SuiteGenericRecord[];
  productionBatches: SuiteGenericRecord[];
  stocktakes: SuiteGenericRecord[];
  supplierDebts: SuiteGenericRecord[];
  fraudRules: SuiteGenericRecord[];
  binLocations: SuiteGenericRecord[];
  packagingItems: SuiteGenericRecord[];
  warehouses: SuiteGenericRecord[];
  bgradeItems: SuiteGenericRecord[];
  rtvRecords: SuiteGenericRecord[];
  courierRoutes: SuiteGenericRecord[];
  bomEntries: SuiteGenericRecord[];
  qcLogs: SuiteGenericRecord[];
  eodCashCloses: SuiteGenericRecord[];
  fixedCosts: SuiteGenericRecord[];
  refundApprovals: SuiteGenericRecord[];
  contracts: SuiteGenericRecord[];
  assets: SuiteGenericRecord[];
  disputes: SuiteGenericRecord[];
  attendanceLogs: SuiteGenericRecord[];
  tasks: SuiteGenericRecord[];
  sops: SuiteGenericRecord[];
  leaveRequests: SuiteGenericRecord[];
  kpiBonuses: SuiteGenericRecord[];
  adCampaigns: SuiteGenericRecord[];
  marketingCalendar: SuiteGenericRecord[];
  loginLogs: SuiteGenericRecord[];
  rbacMatrix: Record<string, { manager: boolean; staff: boolean }>;
  updatedAt: string;
}

export function createDefaultSuite100State(): Suite100State {
  const enabledFeatures: Record<string, boolean> = {};
  for (const f of SUITE_100_FEATURES) {
    enabledFeatures[f.code] = f.defaultEnabled;
  }
  const nowIso = new Date().toISOString();
  return {
    enabledFeatures,
    settings: {
      maintenanceMode: false,
      maintenanceMessage: 'Hệ thống đang kiểm kê kho nhanh trong 15 phút. Bạn vẫn có thể xem mẫu bình thường.',
      goalMonthlyRevenue: 250_000_000,
      socialProofEnabled: false,
      socialProofNames: 'Minh Anh (Q.1), Quốc Huy (Cầu Giấy), Thu Hà (Đà Nẵng), Gia Bảo (Bình Thạnh)',
      popupEnabled: false,
      popupTitle: 'Ưu đãi chào thành viên mới',
      popupSubtitle: 'Nhập mã khi thanh toán để giảm ngay 30.000₫ cho đơn đầu tiên từ 299.000₫.',
      popupCode: 'SOI30K',
      happyHourEnabled: true,
      happyHourStart: '12:00',
      happyHourEnd: '14:00',
      happyHourCode: 'TRUA10',
      paymentIncentivePct: 2,
      bnplEnabled: true,
      giftWrapEnabled: true,
      giftWrapFee: 25000,
      prepayBadgeText: 'Giảm thêm 2% khi chuyển khoản trước',
      allowIpList: '',
      defaultCurrency: 'VND',
      usdRate: 25400,
      jpyRate: 165,
      krwRate: 18.2,
      abVariantA: 'Cotton Heavyweight 280GSM — Mặc mát, giữ form',
      abVariantB: 'Đủ size S–XXL — Đổi size tận nơi miễn phí',
      abViewsA: 420,
      abViewsB: 418,
      abConvA: 19,
      abConvB: 26,
    },
    giftProgressTiers: [
      { id: 'gt-1', threshold: 399000, label: 'Tất cổ cao SỢI', reward: 'Tặng 1 đôi tất dệt kim' },
      { id: 'gt-2', threshold: 699000, label: 'Túi Tote Canvas', reward: 'Tặng 1 túi Tote Canvas dày' },
      { id: 'gt-3', threshold: 999000, label: 'Freeship + Box Quà', reward: 'Miễn phí ship & hộp quà cứng' },
    ],
    buyXGetYRules: [
      { id: 'bx-1', title: 'Mua 2 áo giảm 15% áo thứ 2', minQty: 2, discountType: 'pct_nth', discountValue: 15, active: true },
      { id: 'bx-2', title: 'Mua từ 4 áo giảm thẳng 80.000₫', minQty: 4, discountType: 'fixed', discountValue: 80000, active: true },
    ],
    mysteryBoxes: [
      {
        id: 'mb-1',
        title: 'Túi Mù Basic 2 Áo',
        description: 'Gồm 2 áo thun ngẫu nhiên dòng 250–280GSM đúng size bạn chọn.',
        price: 399000,
        retailValue: 650000,
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        remaining: 24,
        active: true,
      },
      {
        id: 'mb-2',
        title: 'Hộp Bí Mật Limited 3 Món',
        description: '2 áo Boxy phiên bản đặc biệt + 1 phụ kiện bất ngờ từ xưởng.',
        price: 649000,
        retailValue: 1050000,
        sizes: ['M', 'L', 'XL'],
        remaining: 10,
        active: true,
      },
    ],
    videos: [
      {
        id: 'vid-1',
        title: 'Test độ dày 280GSM ngoài nắng',
        videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
        posterUrl: '',
        productId: '',
        caption: 'Vải không nhăn, không xù lông sau 30 lần giặt.',
        likes: 128,
      },
    ],
    campaigns: [
      {
        id: 'camp-1',
        slug: 'heavyweight-2026',
        title: 'Chiến dịch Heavyweight 280GSM',
        subtitle: 'Form Boxy chuẩn châu Á — ưu đãi riêng qua link chiến dịch.',
        bannerUrl: '',
        voucherCode: 'SOI5',
        active: true,
        clicks: 42,
      },
    ],
    shortLinks: [
      { id: 'sl-1', slug: 'tet26', targetUrl: '/', utmSource: 'tiktok', clicks: 31, createdAt: nowIso },
    ],
    polls: [
      {
        id: 'poll-1',
        question: 'Bạn muốn SỢI ra mắt màu áo nào tiếp theo?',
        active: true,
        options: [
          { id: 'opt-1', label: 'Xanh Rêu Rừng (Forest Olive)', votes: 46 },
          { id: 'opt-2', label: 'Nâu Cà Phê Rang (Espresso)', votes: 62 },
          { id: 'opt-3', label: 'Xám Xi Măng Nhạt (Concrete)', votes: 38 },
        ],
        createdAt: nowIso,
      },
    ],
    ugcGallery: [
      {
        id: 'ugc-1',
        authorName: 'Minh Khôi',
        heightCm: 175,
        weightKg: 68,
        sizeWorn: 'L',
        productName: 'Obsidian Heavyweight Boxy Tee',
        imageUrl: '',
        caption: 'Lên form vai rũ rất đẹp, mặc đi làm hay đi cà phê đều ổn.',
        approved: true,
        voucherCode: 'UGC30K',
        createdAt: nowIso,
      },
    ],
    surveys: [],
    wallets: [],
    fitProfiles: [],
    sharedWishlists: [],
    backorders: [],
    tradeIns: [],
    ambassadors: [],
    coaSerials: [
      {
        id: 'coa-1',
        serialCode: 'SOI-LTD-0001',
        productName: 'Obsidian Heavyweight Drop 01',
        edition: 'Limited 1/100',
        issuedAt: nowIso,
        ownerName: 'SỢI STORE Vault',
        verifiedCount: 1,
      },
    ],
    subscriptions: [],
    groupBuys: [
      {
        id: 'gb-1',
        productId: '',
        productName: 'Combo 3 Áo Thun Trơn Cơ Bản',
        targetMembers: 5,
        currentMembers: 3,
        groupPrice: 239000,
        normalPrice: 299000,
        hostName: 'Nhóm Văn Phòng Q.1',
        active: true,
      },
    ],
    btsPosts: [
      {
        id: 'bts-1',
        title: 'Lô vải Compact Cotton mới về xưởng',
        stage: 'Cắt & Kiểm định',
        summary: 'Mỗi cuộn vải được đo định lượng GSM và kiểm lỗi sợi trước khi cắt rập.',
        createdAt: nowIso,
      },
    ],
    moodboards: [
      {
        id: 'mbd-1',
        title: 'Tối giản đi làm (Minimal Office)',
        mood: 'Thanh lịch · Dễ phối',
        description: 'Gom các tông đen, trắng kem, xám slate mặc cùng quần âu hoặc jean tối.',
        productIds: [],
      },
      {
        id: 'mbd-2',
        title: 'Cuối tuần năng động (Weekend Boxy)',
        mood: 'Thoải mái · Oversized',
        description: 'Form rộng rũ vai thoáng khí, phối quần short cargo hoặc sneaker.',
        productIds: [],
      },
    ],
    abandonedCarts: [],
    productionBatches: [
      { id: 'pb-1', batchCode: 'LO-2026-01', item: 'Heavyweight Tee Đen/Trắng', qty: 300, stage: 'Đang may', unitCost: 112000, dueDate: '2027-01-10' },
    ],
    stocktakes: [],
    supplierDebts: [
      { id: 'ap-1', supplier: 'Xưởng Dệt Kim An Phát', amount: 18500000, dueDate: '2027-01-05', status: 'pending', note: 'Lô vải 280GSM đợt 2' },
    ],
    fraudRules: [
      { id: 'fr-1', label: 'Đơn COD > 2.000.000₫ chưa có lịch sử', action: 'Yêu cầu cọc 20%', active: true },
      { id: 'fr-2', label: 'Khách có tỷ lệ hoàn >= 30%', action: 'Gắn cờ xác nhận gọi điện', active: true },
    ],
    binLocations: [
      { id: 'bin-1', code: 'A1-01', zone: 'Kệ Đen/Trắng', skuHint: 'SOI-HVY-BLK (S/M/L)' },
      { id: 'bin-2', code: 'A1-02', zone: 'Kệ Đen/Trắng', skuHint: 'SOI-HVY-BLK (XL/XXL)' },
    ],
    packagingItems: [
      { id: 'pkg-1', name: 'Hộp carton SỢI nắp gài', stock: 420, minStock: 100, unitCost: 4800 },
      { id: 'pkg-2', name: 'Túi zip mờ chống ẩm', stock: 680, minStock: 150, unitCost: 1800 },
      { id: 'pkg-3', name: 'Thiệp cảm ơn & hướng dẫn giặt', stock: 510, minStock: 120, unitCost: 1200 },
    ],
    warehouses: [
      { id: 'wh-1', name: 'Kho Chính TP.HCM', city: 'TP. Hồ Chí Minh', capacity: 5000, currentQty: 1840 },
      { id: 'wh-2', name: 'Kho Vệ Tinh Hà Nội', city: 'Hà Nội', capacity: 2500, currentQty: 720 },
    ],
    bgradeItems: [],
    rtvRecords: [],
    courierRoutes: [],
    bomEntries: [
      { id: 'bom-1', product: 'Heavyweight Boxy Tee 280GSM', fabricCost: 68000, sewingCost: 28000, trimCost: 9000, printCost: 0, packagingCost: 7800 },
    ],
    qcLogs: [
      { id: 'qc-1', batchCode: 'LO-2026-01', checkedQty: 100, passQty: 98, defectNote: '2 áo lệch chỉ vai nhẹ -> chuyển Outlet', status: 'passed', createdAt: nowIso },
    ],
    eodCashCloses: [],
    fixedCosts: [
      { id: 'fc-1', name: 'Thuê kho & studio', monthlyAmount: 18000000 },
      { id: 'fc-2', name: 'Phần mềm & hosting', monthlyAmount: 2500000 },
    ],
    refundApprovals: [],
    contracts: [],
    assets: [
      { id: 'as-1', name: 'Máy in nhiệt K80/A6 Xprinter', serial: 'XP-420B-01', nextMaintenance: '2027-03-01', status: 'good' },
    ],
    disputes: [],
    attendanceLogs: [],
    tasks: [
      { id: 'tk-1', title: 'Kiểm tồn size L/XL các mẫu bán chạy', assignee: 'Ca sáng', priority: 'high', done: false, createdAt: nowIso },
      { id: 'tk-2', title: 'Chụp ảnh đóng gói tất cả đơn COD > 500k', assignee: 'Kho', priority: 'medium', done: false, createdAt: nowIso },
    ],
    sops: [
      { id: 'sop-1', title: 'Quy trình đóng gói 4 bước chống sai size', category: 'Kho vận', content: '1. Quét mã đơn. 2. So lại màu/size trên tem. 3. Bỏ thiệp cảm ơn + túi zip. 4. Chụp ảnh gói hàng gắn mã đơn.' },
      { id: 'sop-2', title: 'Kịch bản xử lý khách muốn đổi size', category: 'CSKH', content: 'Kiểm tra size mới còn hàng -> tạo phiếu đổi nhanh -> thu hồi áo cũ khi shipper giao áo mới.' },
    ],
    leaveRequests: [],
    kpiBonuses: [],
    adCampaigns: [
      { id: 'ad-1', channel: 'TikTok Ads', name: 'Heavyweight 280GSM Test Vải', spend: 6500000, revenue: 28400000, orders: 74 },
      { id: 'ad-2', channel: 'Facebook Ads', name: 'Retargeting Giỏ Hàng 7 Ngày', spend: 3200000, revenue: 16900000, orders: 41 },
    ],
    marketingCalendar: [
      { id: 'mc-1', date: '2027-01-20', title: 'Drop Tết Nguyên Đán', channel: 'All Channels', status: 'planned' },
      { id: 'mc-2', date: '2027-03-08', title: 'Ưu đãi Quốc tế Phụ nữ 8/3', channel: 'FB / TikTok / Email', status: 'planned' },
    ],
    loginLogs: [],
    rbacMatrix: {
      orders: { manager: true, staff: true },
      warehouse: { manager: true, staff: true },
      marketing: { manager: true, staff: false },
      finance: { manager: false, staff: false },
      hr: { manager: true, staff: false },
      security: { manager: false, staff: false },
    },
    updatedAt: nowIso,
  };
}

export function computeGiftProgress(
  subtotal: number,
  tiers: GiftProgressTier[],
): { unlocked: GiftProgressTier[]; nextTier: GiftProgressTier | null; remaining: number; pct: number } {
  const safeSub = Math.max(0, Math.round(Number(subtotal) || 0));
  const sorted = [...tiers].filter((t) => t.threshold > 0).sort((a, b) => a.threshold - b.threshold);
  const unlocked = sorted.filter((t) => safeSub >= t.threshold);
  const nextTier = sorted.find((t) => safeSub < t.threshold) || null;
  const maxThreshold = sorted.length > 0 ? sorted[sorted.length - 1].threshold : 1;
  return {
    unlocked,
    nextTier,
    remaining: nextTier ? Math.max(0, nextTier.threshold - safeSub) : 0,
    pct: Math.min(100, Math.round((safeSub / maxThreshold) * 100)),
  };
}

export function computeBuyXGetYDiscount(
  items: Array<{ unitPrice: number; quantity: number }>,
  rules: BuyXGetYRule[],
): { discount: number; appliedRuleTitle: string | null } {
  const active = rules.filter((r) => r.active && r.minQty >= 2 && r.discountValue > 0);
  if (active.length === 0 || items.length === 0) return { discount: 0, appliedRuleTitle: null };
  const totalQty = items.reduce((s, i) => s + Math.max(0, i.quantity), 0);
  const minUnitPrice = Math.min(...items.filter((i) => i.quantity > 0).map((i) => Math.max(0, i.unitPrice)));
  let bestDiscount = 0;
  let bestTitle: string | null = null;
  for (const r of active) {
    if (totalQty < r.minQty) continue;
    const val =
      r.discountType === 'fixed'
        ? Math.round(r.discountValue)
        : Math.round((minUnitPrice * Math.min(100, r.discountValue)) / 100);
    if (val > bestDiscount) {
      bestDiscount = val;
      bestTitle = r.title;
    }
  }
  return { discount: bestDiscount, appliedRuleTitle: bestTitle };
}

export function recommendSizeFromFitProfile(input: {
  heightCm: number;
  weightKg: number;
  fitPref: 'slim' | 'regular' | 'oversized';
  lastOrderSize?: SizeOption;
}): SizeOption {
  const h = Number(input.heightCm) || 170;
  const w = Number(input.weightKg) || 62;
  const score = w * 1.15 + (h - 150) * 0.45;
  const sizes: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];
  let idx = 1;
  if (score < 74) idx = 0;
  else if (score < 84) idx = 1;
  else if (score < 94) idx = 2;
  else if (score < 105) idx = 3;
  else idx = 4;
  if (input.fitPref === 'oversized') idx = Math.min(4, idx + 1);
  if (input.fitPref === 'slim') idx = Math.max(0, idx - 1);
  if (input.lastOrderSize && sizes.includes(input.lastOrderSize)) {
    const prevIdx = sizes.indexOf(input.lastOrderSize);
    if (Math.abs(prevIdx - idx) === 1 && input.fitPref === 'regular') {
      return input.lastOrderSize;
    }
  }
  return sizes[idx];
}

export function estimateDeliveryWindow(province: string): { daysLabel: string; etaNote: string } {
  const p = (province || '').toLowerCase();
  if (p.includes('hồ chí minh') || p.includes('hcm') || p.includes('sài gòn')) {
    return { daysLabel: '1–2 ngày', etaNote: 'Hỗ trợ hỏa tốc nội thành trong 2–4 giờ' };
  }
  if (p.includes('bình dương') || p.includes('đồng nai') || p.includes('long an') || p.includes('cần thơ')) {
    return { daysLabel: '2–3 ngày', etaNote: 'Gửi thẳng từ Kho Chính TP.HCM' };
  }
  if (p.includes('hà nội') || p.includes('đà nẵng') || p.includes('hải phòng')) {
    return { daysLabel: '2–4 ngày', etaNote: 'Tuyến bay nhanh / Kho vệ tinh Hà Nội' };
  }
  return { daysLabel: '3–5 ngày', etaNote: 'Giao tận nơi toàn quốc, cho kiểm hàng' };
}

export function computeNegativeMarginAlert(input: {
  unitPrice: number;
  unitCost: number;
  voucherDiscount: number;
  shippingSubsidy: number;
  affiliateRatePct: number;
}): { netProfit: number; marginPct: number; isNegative: boolean } {
  const price = Math.max(0, Number(input.unitPrice) || 0);
  const cost = Math.max(0, Number(input.unitCost) || 0);
  const discount = Math.max(0, Number(input.voucherDiscount) || 0);
  const ship = Math.max(0, Number(input.shippingSubsidy) || 0);
  const aff = Math.round(((Math.max(0, price - discount)) * Math.max(0, input.affiliateRatePct || 0)) / 100);
  const netProfit = Math.round(price - discount - cost - ship - aff);
  const effectiveRev = Math.max(1, price - discount);
  return {
    netProfit,
    marginPct: Number(((netProfit / effectiveRev) * 100).toFixed(1)),
    isNegative: netProfit < 0,
  };
}

export function parseCodReconciliationCsv(
  csvText: string,
  orders: Array<{ orderCode: string; total: number; paymentMethod: string }>,
): Array<{ orderCode: string; expectedCod: number; carrierCod: number; diff: number; status: 'match' | 'short' | 'over' | 'missing' }> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const orderMap = new Map(orders.map((o) => [o.orderCode.trim().toUpperCase(), o]));
  const results: Array<{ orderCode: string; expectedCod: number; carrierCod: number; diff: number; status: 'match' | 'short' | 'over' | 'missing' }> = [];
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes('ordercode') || lower.includes('mã đơn') || lower.includes('madon')) continue;
    const parts = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
    const code = (parts[0] || '').toUpperCase();
    const carrierCod = Math.round(Number((parts[1] || '0').replace(/[^0-9.-]/g, '')) || 0);
    if (!code) continue;
    const order = orderMap.get(code);
    if (!order) {
      results.push({ orderCode: code, expectedCod: 0, carrierCod, diff: carrierCod, status: 'missing' });
      continue;
    }
    const expectedCod = order.paymentMethod === 'cod' ? Math.round(order.total) : 0;
    const diff = carrierCod - expectedCod;
    const status = diff === 0 ? 'match' : diff < 0 ? 'short' : 'over';
    results.push({ orderCode: code, expectedCod, carrierCod, diff, status });
  }
  return results;
}

export function computeBomUnitCost(entry: Record<string, unknown>): number {
  return (
    Math.max(0, Number(entry.fabricCost) || 0) +
    Math.max(0, Number(entry.sewingCost) || 0) +
    Math.max(0, Number(entry.trimCost) || 0) +
    Math.max(0, Number(entry.printCost) || 0) +
    Math.max(0, Number(entry.packagingCost) || 0)
  );
}

export function computeWavePickingList(orders: Order[]): Array<{ productName: string; color: string; size: SizeOption; totalQty: number }> {
  const map = new Map<string, { productName: string; color: string; size: SizeOption; totalQty: number }>();
  for (const o of orders) {
    if (o.status !== 'pending' && o.status !== 'confirmed') continue;
    for (const item of o.items || []) {
      const key = `${item.name}|${item.color}|${item.size}`;
      const existing = map.get(key) || { productName: item.name, color: item.color, size: item.size, totalQty: 0 };
      existing.totalQty += item.quantity;
      map.set(key, existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
}

export function computeSmartReorderForecast(
  products: Product[],
  orders: Order[],
  daysWindow = 30,
): Array<{ productId: string; name: string; sku: string; currentStock: number; soldQty: number; recommendedOrder: number; daysLeft: number }> {
  const soldMap = new Map<string, number>();
  const cutoff = Date.now() - Math.max(1, daysWindow) * 86_400_000;
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const ts = o.createdAt && typeof o.createdAt === 'object' && 'seconds' in o.createdAt
      ? (o.createdAt as { seconds: number }).seconds * 1000
      : Date.now();
    if (ts < cutoff) continue;
    for (const item of o.items || []) {
      soldMap.set(item.productId, (soldMap.get(item.productId) || 0) + item.quantity);
    }
  }
  return products
    .map((p) => {
      const currentStock = Object.values(p.stock || {}).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0);
      const soldQty = soldMap.get(p.id) || 0;
      const dailyRate = soldQty / Math.max(1, daysWindow);
      const daysLeft = dailyRate > 0 ? Math.round(currentStock / dailyRate) : 999;
      const targetStock = Math.ceil(dailyRate * 45);
      const recommendedOrder = Math.max(0, targetStock - currentStock);
      return { productId: p.id, name: p.name, sku: p.sku, currentStock, soldQty, recommendedOrder, daysLeft };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function computePnlStatement(input: {
  revenue: number;
  cogs: number;
  shippingAndPack: number;
  adSpend: number;
  affiliateCommission: number;
  fixedCosts: number;
  payroll: number;
}): { grossProfit: number; netProfit: number; netMarginPct: number } {
  const grossProfit = Math.round(input.revenue - input.cogs);
  const netProfit = Math.round(
    grossProfit - input.shippingAndPack - input.adSpend - input.affiliateCommission - input.fixedCosts - input.payroll,
  );
  return {
    grossProfit,
    netProfit,
    netMarginPct: input.revenue > 0 ? Number(((netProfit / input.revenue) * 100).toFixed(1)) : 0,
  };
}

export function computeCashflowForecast(input: {
  openingCash: number;
  pendingCod: number;
  expectedMonthlyRev: number;
  supplierDebtsDue: number;
  fixedMonthlyCosts: number;
}): { d30: number; d60: number; d90: number } {
  const monthlyBurn = input.fixedMonthlyCosts + input.supplierDebtsDue * 0.5;
  const d30 = Math.round(input.openingCash + input.pendingCod + input.expectedMonthlyRev * 0.65 - input.fixedMonthlyCosts - input.supplierDebtsDue);
  const d60 = Math.round(d30 + input.expectedMonthlyRev * 0.7 - monthlyBurn);
  const d90 = Math.round(d60 + input.expectedMonthlyRev * 0.75 - monthlyBurn);
  return { d30, d60, d90 };
}

export function computeBreakEvenRevenue(fixedCosts: number, grossMarginPct: number): number {
  const ratio = Math.max(0.05, Math.min(0.95, grossMarginPct / 100));
  return Math.round(Math.max(0, fixedCosts) / ratio);
}

export function computeCustomerBadges(orders: Order[], reviewCount = 0): Array<{ code: string; label: string }> {
  const valid = orders.filter((o) => o.status !== 'cancelled');
  const totalItems = valid.reduce((s, o) => s + (o.items || []).reduce((k, i) => k + i.quantity, 0), 0);
  const badges: Array<{ code: string; label: string }> = [];
  if (valid.length >= 1) badges.push({ code: 'first', label: 'Đơn đầu tiên' });
  if (valid.length >= 5) badges.push({ code: 'loyal', label: 'Khách quen 5+ đơn' });
  if (totalItems >= 5) badges.push({ code: 'collector', label: 'Sưu tầm 5+ áo' });
  if (reviewCount >= 1) badges.push({ code: 'reviewer', label: 'Reviewer tích cực' });
  return badges;
}

export function recommendGiftQuiz(
  answers: { recipient: string; budget: number; style: string },
  products: Product[],
): Product[] {
  const maxPrice = Math.max(200000, Number(answers.budget) || 500000);
  const s = (answers.style || '').toLowerCase();
  return [...products]
    .filter((p) => p.active && p.price <= maxPrice * 1.15)
    .sort((a, b) => {
      const aMatch = (a.name + ' ' + a.fit + ' ' + a.category).toLowerCase().includes(s) ? 1 : 0;
      const bMatch = (b.name + ' ' + b.fit + ' ' + b.category).toLowerCase().includes(s) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return Math.abs(a.price - maxPrice) - Math.abs(b.price - maxPrice);
    })
    .slice(0, 3);
}

export function runDataHealthCheck(products: Product[], orders: Order[]): Array<{ severity: 'ok' | 'warn' | 'error'; title: string; detail: string }> {
  const issues: Array<{ severity: 'ok' | 'warn' | 'error'; title: string; detail: string }> = [];
  const noImage = products.filter((p) => !p.imageUrl?.trim()).length;
  const noCost = products.filter((p) => !p.costPrice || p.costPrice <= 0).length;
  const skuCount = new Map<string, number>();
  for (const p of products) {
    const k = (p.sku || '').trim().toUpperCase();
    if (k) skuCount.set(k, (skuCount.get(k) || 0) + 1);
  }
  const dupSkus = Array.from(skuCount.values()).filter((c) => c > 1).length;
  const negStock = products.filter((p) => Object.values(p.stock || {}).some((v) => Number(v) < 0)).length;
  const missingPhone = orders.filter((o) => !(o.customerPhone || '').trim()).length;

  issues.push(noImage > 0 ? { severity: 'warn', title: 'Sản phẩm thiếu ảnh', detail: `${noImage} mẫu chưa có ảnh chính` } : { severity: 'ok', title: 'Ảnh sản phẩm đầy đủ', detail: 'Tất cả sản phẩm đều có ảnh' });
  issues.push(noCost > 0 ? { severity: 'warn', title: 'Sản phẩm thiếu giá vốn', detail: `${noCost} mẫu chưa điền giá vốn (ảnh hưởng P&L)` } : { severity: 'ok', title: 'Giá vốn đầy đủ', detail: 'Sẵn sàng tính P&L chính xác' });
  issues.push(dupSkus > 0 ? { severity: 'error', title: 'Trùng mã SKU', detail: `${dupSkus} mã SKU bị trùng giữa các sản phẩm` } : { severity: 'ok', title: 'Mã SKU duy nhất', detail: 'Không phát hiện trùng SKU' });
  issues.push(negStock > 0 ? { severity: 'error', title: 'Tồn kho âm', detail: `${negStock} mẫu có biến thể tồn âm` } : { severity: 'ok', title: 'Tồn kho hợp lệ', detail: 'Không có biến thể âm kho' });
  issues.push(missingPhone > 0 ? { severity: 'warn', title: 'Đơn thiếu SĐT giao hàng', detail: `${missingPhone} đơn cần kiểm tra lại` } : { severity: 'ok', title: 'Thông tin đơn chuẩn', detail: 'Tất cả đơn đều có SĐT' });
  return issues;
}

export function computeMorningBrief(input: {
  orders: Order[];
  products: Product[];
  pendingTasks: number;
  pendingReturns: number;
}): { headline: string; bullets: string[]; urgentCount: number } {
  const pendingOrders = input.orders.filter((o) => o.status === 'pending').length;
  const todayRev = input.orders
    .filter((o) => o.status !== 'cancelled')
    .slice(0, 10)
    .reduce((s, o) => s + o.total, 0);
  const lowStock = input.products.filter((p) => {
    const total = Object.values(p.stock || {}).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0);
    return total <= 10;
  }).length;
  const urgentCount = pendingOrders + input.pendingReturns + lowStock;
  return {
    headline: urgentCount > 0 ? `Có ${urgentCount} đầu việc ưu tiên hôm nay` : 'Kho vận và đơn hàng đều ổn định',
    bullets: [
      `${pendingOrders} đơn mới đang chờ xác nhận & đóng gói`,
      `${input.pendingReturns} yêu cầu đổi size / trả hàng chờ duyệt`,
      `${lowStock} mẫu sắp chạm ngưỡng tồn thấp (≤10 chiếc)`,
      `${input.pendingTasks} việc checklist ca làm chưa hoàn thành`,
      `Tổng 10 đơn gần nhất: ${Math.round(todayRev).toLocaleString('vi-VN')}₫`,
    ],
    urgentCount,
  };
}

export function buildFacebookCatalogCsv(products: Product[], origin = 'https://soistudio.vn'): string {
  const header = 'id,title,description,availability,condition,price,link,image_link,brand';
  const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
  const rows = products.map((p) => {
    const stock = Object.values(p.stock || {}).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0);
    return [
      esc(p.sku || p.id),
      esc(p.name),
      esc(p.description || p.material),
      stock > 0 ? 'in stock' : 'out of stock',
      'new',
      `${Math.round(p.price)} VND`,
      esc(`${origin}/?product=${encodeURIComponent(p.id)}`),
      esc(p.imageUrl || ''),
      esc('SỢI STORE'),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function buildAccountingCsv(orders: Order[]): string {
  const header = 'MaDon,TrangThai,PhuongThuc,KhachHang,SDT,TongTien,GiamGia,PhiShip';
  const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
  const rows = orders.map((o) =>
    [
      esc(o.orderCode),
      esc(o.status),
      esc(o.paymentMethod),
      esc(o.customerName || ''),
      esc(o.customerPhone || ''),
      Math.round(o.total),
      Math.round(o.discount || 0),
      Math.round(o.shippingFee || 0),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

export function computeCurrencyDisplay(
  vnd: number,
  currency: 'VND' | 'USD' | 'JPY' | 'KRW',
  rates: { usdRate: number; jpyRate: number; krwRate: number },
): string {
  const amount = Math.max(0, Number(vnd) || 0);
  if (currency === 'USD') return `$${(amount / Math.max(1, rates.usdRate)).toFixed(2)}`;
  if (currency === 'JPY') return `¥${Math.round(amount / Math.max(1, rates.jpyRate)).toLocaleString('en-US')}`;
  if (currency === 'KRW') return `₩${Math.round(amount / Math.max(1, rates.krwRate)).toLocaleString('en-US')}`;
  return `${Math.round(amount).toLocaleString('vi-VN')}₫`;
}

export function checkFraudRiskScore(input: {
  total: number;
  recentOrdersSamePhone: number;
  cancelRatePct: number;
  isCod: boolean;
}): { score: number; level: 'low' | 'medium' | 'high'; action: string } {
  let score = 0;
  if (input.isCod && input.total >= 2_000_000) score += 35;
  if (input.recentOrdersSamePhone >= 3) score += 30;
  if (input.cancelRatePct >= 30) score += 40;
  else if (input.cancelRatePct >= 15) score += 15;
  if (score >= 60) return { score: Math.min(100, score), level: 'high', action: 'Yêu cầu cọc trước 20%' };
  if (score >= 30) return { score, level: 'medium', action: 'Gọi xác nhận trước khi đóng' };
  return { score, level: 'low', action: 'Duyệt tự động' };
}

export const SUITE100_ARRAY_SECTION_KEYS: ReadonlyArray<keyof Suite100State> = [
  'giftProgressTiers',
  'buyXGetYRules',
  'mysteryBoxes',
  'videos',
  'campaigns',
  'shortLinks',
  'polls',
  'ugcGallery',
  'surveys',
  'wallets',
  'fitProfiles',
  'sharedWishlists',
  'backorders',
  'tradeIns',
  'ambassadors',
  'coaSerials',
  'subscriptions',
  'groupBuys',
  'btsPosts',
  'moodboards',
  'abandonedCarts',
  'productionBatches',
  'stocktakes',
  'supplierDebts',
  'fraudRules',
  'binLocations',
  'packagingItems',
  'warehouses',
  'bgradeItems',
  'rtvRecords',
  'courierRoutes',
  'bomEntries',
  'qcLogs',
  'eodCashCloses',
  'fixedCosts',
  'refundApprovals',
  'contracts',
  'assets',
  'disputes',
  'attendanceLogs',
  'tasks',
  'sops',
  'leaveRequests',
  'kpiBonuses',
  'adCampaigns',
  'marketingCalendar',
  'loginLogs',
];

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripUnsafeObjectKeys(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (UNSAFE_OBJECT_KEYS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

function clampSafeNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampSafeStr(v: unknown, fallback: string, max: number): string {
  if (typeof v !== 'string') return fallback;
  return v.slice(0, max);
}

export function sanitizeSuite100Settings(
  base: Suite100State['settings'],
  raw: unknown,
): Suite100State['settings'] {
  const s = stripUnsafeObjectKeys(raw);
  const currency =
    s.defaultCurrency === 'USD' ||
    s.defaultCurrency === 'JPY' ||
    s.defaultCurrency === 'KRW' ||
    s.defaultCurrency === 'VND'
      ? s.defaultCurrency
      : base.defaultCurrency;
  return {
    maintenanceMode: typeof s.maintenanceMode === 'boolean' ? s.maintenanceMode : base.maintenanceMode,
    maintenanceMessage: clampSafeStr(s.maintenanceMessage, base.maintenanceMessage, 320),
    goalMonthlyRevenue: Math.round(clampSafeNum(s.goalMonthlyRevenue, base.goalMonthlyRevenue, 1_000_000, 100_000_000_000)),
    socialProofEnabled: typeof s.socialProofEnabled === 'boolean' ? s.socialProofEnabled : base.socialProofEnabled,
    socialProofNames: clampSafeStr(s.socialProofNames, base.socialProofNames, 600),
    popupEnabled: typeof s.popupEnabled === 'boolean' ? s.popupEnabled : base.popupEnabled,
    popupTitle: clampSafeStr(s.popupTitle, base.popupTitle, 140),
    popupSubtitle: clampSafeStr(s.popupSubtitle, base.popupSubtitle, 320),
    popupCode: clampSafeStr(s.popupCode, base.popupCode, 40).trim().toUpperCase(),
    happyHourEnabled: typeof s.happyHourEnabled === 'boolean' ? s.happyHourEnabled : base.happyHourEnabled,
    happyHourStart: clampSafeStr(s.happyHourStart, base.happyHourStart, 10),
    happyHourEnd: clampSafeStr(s.happyHourEnd, base.happyHourEnd, 10),
    happyHourCode: clampSafeStr(s.happyHourCode, base.happyHourCode, 40).trim().toUpperCase(),
    paymentIncentivePct: clampSafeNum(s.paymentIncentivePct, base.paymentIncentivePct, 0, 50),
    bnplEnabled: typeof s.bnplEnabled === 'boolean' ? s.bnplEnabled : base.bnplEnabled,
    giftWrapEnabled: typeof s.giftWrapEnabled === 'boolean' ? s.giftWrapEnabled : base.giftWrapEnabled,
    giftWrapFee: Math.round(clampSafeNum(s.giftWrapFee, base.giftWrapFee, 0, 500_000)),
    prepayBadgeText: clampSafeStr(s.prepayBadgeText, base.prepayBadgeText, 160),
    allowIpList: clampSafeStr(s.allowIpList, base.allowIpList, 1000),
    defaultCurrency: currency,
    usdRate: clampSafeNum(s.usdRate, base.usdRate, 1000, 1_000_000),
    jpyRate: clampSafeNum(s.jpyRate, base.jpyRate, 1, 100_000),
    krwRate: clampSafeNum(s.krwRate, base.krwRate, 0.1, 100_000),
    abVariantA: clampSafeStr(s.abVariantA, base.abVariantA, 240),
    abVariantB: clampSafeStr(s.abVariantB, base.abVariantB, 240),
    abViewsA: Math.max(0, Math.round(clampSafeNum(s.abViewsA, base.abViewsA, 0, 100_000_000))),
    abViewsB: Math.max(0, Math.round(clampSafeNum(s.abViewsB, base.abViewsB, 0, 100_000_000))),
    abConvA: Math.max(0, Math.round(clampSafeNum(s.abConvA, base.abConvA, 0, 100_000_000))),
    abConvB: Math.max(0, Math.round(clampSafeNum(s.abConvB, base.abConvB, 0, 100_000_000))),
  };
}

export function sanitizeSuite100RbacMatrix(
  base: Suite100State['rbacMatrix'],
  raw: unknown,
): Suite100State['rbacMatrix'] {
  const clean = stripUnsafeObjectKeys(raw);
  const next: Suite100State['rbacMatrix'] = { ...base };
  for (const [k, v] of Object.entries(clean)) {
    const cleanKey = k.trim().slice(0, 40);
    if (!cleanKey || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const entry = v as Record<string, unknown>;
    const fallback = base[cleanKey] || { manager: false, staff: false };
    next[cleanKey] = {
      manager: typeof entry.manager === 'boolean' ? entry.manager : fallback.manager,
      staff: typeof entry.staff === 'boolean' ? entry.staff : fallback.staff,
    };
  }
  return next;
}

export function sanitizeSuite100State(raw: unknown): Suite100State {
  const base = createDefaultSuite100State();
  const parsed = stripUnsafeObjectKeys(raw) as Partial<Suite100State>;
  const rawEnabled = stripUnsafeObjectKeys(parsed.enabledFeatures);
  const enabledFeatures: Record<string, boolean> = { ...base.enabledFeatures };
  for (const [k, v] of Object.entries(rawEnabled)) {
    if (typeof v === 'boolean') enabledFeatures[k] = v;
  }

  const next: Suite100State = {
    ...base,
    enabledFeatures,
    settings: sanitizeSuite100Settings(base.settings, parsed.settings),
    rbacMatrix: sanitizeSuite100RbacMatrix(base.rbacMatrix, parsed.rbacMatrix),
    updatedAt: typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim() ? parsed.updatedAt : base.updatedAt,
  };

  const nextRec = next as unknown as Record<string, unknown>;
  const parsedRec = parsed as unknown as Record<string, unknown>;
  const baseRec = base as unknown as Record<string, unknown>;
  for (const key of SUITE100_ARRAY_SECTION_KEYS) {
    const keyStr = String(key);
    const val = parsedRec[keyStr];
    nextRec[keyStr] = Array.isArray(val) ? val : baseRec[keyStr];
  }

  return next;
}

