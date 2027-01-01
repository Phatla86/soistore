import { useEffect } from 'react';
import { FileText, ShieldCheck, Truck, Undo2, X } from 'lucide-react';
import type { ShopInfo } from '../types';
import { useI18n } from '../contexts/LanguageContext';
import { formatVND, FREESHIP_THRESHOLD_VND } from '../utils/commerce';
import { localizeWorkingHours } from '../utils/cmsLocalization';
import { BodyPortal } from './BodyPortal';

export type PolicyTabId = 'privacy' | 'terms' | 'returns' | 'shipping';

interface PolicyModalProps {
  open: boolean;
  activeTab: PolicyTabId;
  onChangeTab: (tab: PolicyTabId) => void;
  onClose: () => void;
  shopInfo: ShopInfo;
}

const POLICY_TABS: Array<{ id: PolicyTabId; labelVi: string; labelEn: string; icon: typeof ShieldCheck }> = [
  { id: 'privacy', labelVi: 'Bảo mật', labelEn: 'Privacy', icon: ShieldCheck },
  { id: 'terms', labelVi: 'Điều khoản', labelEn: 'Terms', icon: FileText },
  { id: 'returns', labelVi: 'Kiểm hàng & Đổi trả', labelEn: 'Returns & Exchanges', icon: Undo2 },
  { id: 'shipping', labelVi: 'Vận chuyển & Thanh toán', labelEn: 'Shipping & Payment', icon: Truck },
];

export function PolicyModal({
  open,
  activeTab,
  onChangeTab,
  onClose,
  shopInfo,
}: PolicyModalProps) {
  const { language } = useI18n();
  const isEn = language === 'en';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const brand = shopInfo.brandName || 'SỢI STORE';
  const returnDays = shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7;
  const freeShip =
    Number.isFinite(shopInfo.freeShipThreshold) && shopInfo.freeShipThreshold > 0
      ? shopInfo.freeShipThreshold
      : FREESHIP_THRESHOLD_VND;
  const shipFee = shopInfo.shippingFee || 30000;
  const hours = localizeWorkingHours(shopInfo.workingHours || '08:30 – 21:30 (T2 – CN)', language);

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-6 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? 'Store Policies' : 'Chính sách cửa hàng'}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-2 border-[#141413] bg-white shadow-2xl dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100">
          <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E0] px-5 py-4 dark:border-zinc-800">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
                {brand} · {isEn ? 'OFFICIAL POLICIES' : 'CHÍNH SÁCH CHÍNH THỨC'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-extrabold text-[#141413] dark:text-zinc-50">
                {isEn ? 'Store Policies & Customer Rights' : 'Chính sách & Quyền lợi khách hàng'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close policies' : 'Đóng cửa sổ chính sách'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#141413] hover:bg-[#F7F7F5] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-b border-[#E4E4E0] bg-[#FAF8F4] px-4 py-2.5 dark:border-zinc-800 dark:bg-[#18181B]">
            {POLICY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                      : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? tab.labelEn : tab.labelVi}
                </button>
              );
            })}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-[#27272A] dark:text-zinc-300">
            {activeTab === 'privacy' && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-extrabold text-[#141413] dark:text-zinc-50">
                  {isEn ? '1. Personal Data Privacy Policy' : '1. Chính sách bảo mật thông tin cá nhân'}
                </h3>
                <p>
                  {isEn ? (
                    <>
                      <strong>{brand}</strong> is committed to safeguarding your personal information, including full name, phone number, shipping address, email, and order history.
                    </>
                  ) : (
                    <>
                      <strong>{brand}</strong> cam kết bảo mật tuyệt đối dữ liệu cá nhân của khách hàng bao gồm họ tên, số điện thoại, địa chỉ giao hàng, email và lịch sử đơn mua.
                    </>
                  )}
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                  <li>
                    <strong>{isEn ? 'Purpose of collection:' : 'Mục đích thu thập:'}</strong>{' '}
                    {isEn
                      ? 'Order confirmation, shipping fulfillment via partner couriers (GHN, GHTK, Viettel Post), size exchanges, and member loyalty points.'
                      : 'Xác nhận đơn hàng, vận chuyển qua đơn vị giao nhận (GHN, GHTK, Viettel Post), hỗ trợ đổi size và tích điểm thành viên.'}
                  </li>
                  <li>
                    <strong>{isEn ? 'Data sharing scope:' : 'Phạm vi chia sẻ:'}</strong>{' '}
                    {isEn
                      ? 'Only essential delivery and payment details are shared with shipping carriers and payment gateways. We never sell customer data to third parties.'
                      : 'Chỉ cung cấp thông tin giao nhận cần thiết cho đối tác vận chuyển và cổng thanh toán. Không bán hoặc chia sẻ cho bên thứ ba vì mục đích thương mại.'}
                  </li>
                  <li>
                    <strong>{isEn ? 'Security & storage:' : 'Lưu trữ & bảo vệ:'}</strong>{' '}
                    {isEn
                      ? 'All data is encrypted over HTTPS/TLS with strict role-based access control.'
                      : 'Toàn bộ dữ liệu được mã hóa qua HTTPS/TLS và phân quyền truy cập nghiêm ngặt trên hạ tầng bảo mật.'}
                  </li>
                  <li>
                    <strong>{isEn ? 'Your rights:' : 'Quyền của khách hàng:'}</strong>{' '}
                    {isEn ? 'You may request updates or deletion of your personal data anytime via hotline ' : 'Bạn có thể yêu cầu chỉnh sửa hoặc xóa thông tin cá nhân bất cứ lúc nào qua hotline '}
                    <strong>{shopInfo.hotline || '0901 234 567'}</strong> {isEn ? 'or email' : 'hoặc email'}{' '}
                    <strong>{shopInfo.email || 'donhang@soistore.id.vn'}</strong>.
                  </li>
                </ul>
              </div>
            )}

            {activeTab === 'terms' && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-extrabold text-[#141413] dark:text-zinc-50">
                  {isEn ? '2. Terms of Service' : '2. Điều khoản sử dụng dịch vụ'}
                </h3>
                <p>
                  {isEn ? (
                    <>
                      By browsing and ordering from <strong>{brand}</strong>, you agree to the following terms:
                    </>
                  ) : (
                    <>
                      Khi truy cập và đặt mua tại website của <strong>{brand}</strong>, quý khách đồng ý tuân thủ các quy định sau:
                    </>
                  )}
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                  <li>
                    <strong>{isEn ? 'Order confirmation:' : 'Đặt hàng & xác nhận:'}</strong>{' '}
                    {isEn
                      ? `Orders become active once an order ID is issued. ${brand} reserves the right to verify high-value COD orders or duplicate submissions.`
                      : `Đơn hàng có hiệu lực khi hệ thống tạo mã đơn và gửi xác nhận. ${brand} có quyền liên hệ xác minh đối với đơn COD giá trị lớn hoặc đặt trùng nhiều đơn liên tiếp.`}
                  </li>
                  <li>
                    <strong>{isEn ? 'Pricing & promotions:' : 'Giá bán & ưu đãi:'}</strong>{' '}
                    {isEn
                      ? 'Listed prices include 250–300GSM cotton fabric inspection and finishing. Up to one valid voucher code may be applied per order.'
                      : 'Giá niêm yết đã bao gồm công hoàn thiện và kiểm định chất vải 250–300GSM. Mỗi đơn áp dụng tối đa 1 mã voucher hợp lệ theo điều kiện công bố.'}
                  </li>
                  <li>
                    <strong>{isEn ? 'Intellectual property:' : 'Bản quyền thiết kế:'}</strong>{' '}
                    {isEn
                      ? `All lookbook photography, print graphics, and brand assets belong exclusively to ${brand}.`
                      : `Toàn bộ hình ảnh lookbook, họa tiết in, và nhận diện thương hiệu thuộc quyền sở hữu của ${brand}.`}
                  </li>
                  <li>
                    <strong>{isEn ? 'Dispute resolution:' : 'Giải quyết khiếu nại:'}</strong>{' '}
                    {isEn
                      ? `All inquiries are handled within 24 business hours (${hours}).`
                      : `Mọi phát sinh được tiếp nhận và xử lý trong vòng 24 giờ làm việc (${hours}).`}
                  </li>
                </ul>
              </div>
            )}

            {activeTab === 'returns' && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-extrabold text-[#141413] dark:text-zinc-50">
                  {isEn
                    ? `3. Inspection & ${returnDays}-Day Exchange Policy`
                    : `3. Chính sách kiểm hàng & đổi trả trong ${returnDays} ngày`}
                </h3>
                <p>
                  {isEn
                    ? `Free size and style exchanges within ${returnDays} days of delivery.`
                    : shopInfo.returnPolicy || `Hỗ trợ đổi size và đổi mẫu miễn phí công xử lý trong vòng ${returnDays} ngày kể từ khi nhận hàng.`}
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                  <li>
                    <strong>{isEn ? 'Inspect on delivery:' : 'Đồng kiểm khi nhận hàng:'}</strong>{' '}
                    {isEn
                      ? 'You may open your parcel to verify style, color, size, and stitching quality before paying the courier.'
                      : 'Quý khách được quyền mở gói kiểm tra đúng mẫu, đúng màu, đúng size và chất lượng đường may trước khi thanh toán cho shipper.'}
                  </li>
                  <li>
                    <strong>{isEn ? 'Exchange eligibility:' : 'Điều kiện đổi size / đổi mẫu:'}</strong>{' '}
                    {isEn ? (
                      <>
                        Items must be unwashed, odor-free, with original tags attached within <strong>{returnDays} days</strong> of delivery.
                      </>
                    ) : (
                      <>
                        Sản phẩm chưa qua giặt ủi, chưa dính mùi lạ, còn nguyên tem mác trong vòng <strong>{returnDays} ngày</strong> kể từ ngày giao thành công.
                      </>
                    )}
                  </li>
                  <li>
                    <strong>{isEn ? 'Manufacturing defects:' : 'Lỗi từ nhà sản xuất:'}</strong>{' '}
                    {isEn
                      ? `${brand} covers 100% of round-trip shipping for wrong styles, wrong sizes, fabric tears, or print defects.`
                      : `${brand} chịu 100% phí vận chuyển 2 chiều nếu giao nhầm mẫu, nhầm size, rách vải hoặc lỗi hình in.`}
                  </li>
                  <li>
                    <strong>{isEn ? 'Quick request:' : 'Cách gửi yêu cầu nhanh:'}</strong>{' '}
                    {isEn ? (
                      <>
                        Go to <em>Account → Orders</em> or scan the QR code on the garment tag to request an exchange in 30 seconds.
                      </>
                    ) : (
                      <>
                        Vào mục <em>Tài khoản → Đơn hàng</em> hoặc quét mã QR trên tag áo để gửi yêu cầu đổi size trong 30 giây.
                      </>
                    )}
                  </li>
                </ul>
              </div>
            )}

            {activeTab === 'shipping' && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-extrabold text-[#141413] dark:text-zinc-50">
                  {isEn ? '4. Shipping & Payment Policy' : '4. Chính sách vận chuyển & thanh toán'}
                </h3>
                <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                  <li>
                    <strong>{isEn ? 'Delivery timeframe:' : 'Thời gian giao hàng:'}</strong>{' '}
                    {isEn
                      ? 'Inner Ho Chi Minh City / Hanoi: 1–2 business days; other provinces nationwide: 2–4 business days.'
                      : 'Nội thành TP.HCM / Hà Nội từ 1–2 ngày; các tỉnh thành khác từ 2–4 ngày làm việc.'}
                  </li>
                  <li>
                    <strong>{isEn ? 'Shipping rates:' : 'Biểu phí giao hàng:'}</strong>{' '}
                    {isEn ? 'Standard fee ' : 'Phí tiêu chuẩn '}
                    <strong className="font-mono">{formatVND(shipFee, language)}</strong>{' '}
                    {isEn ? '(or live GHN / GHTK / Viettel Post carrier rates). ' : '(hoặc theo cước thực tế GHN / GHTK / Viettel Post). '}
                    {freeShip > 0 ? (
                      isEn ? (
                        <>
                          <strong>Free nationwide shipping</strong> on orders from{' '}
                          <strong className="font-mono">{formatVND(freeShip, language)}</strong>.
                        </>
                      ) : (
                        <>
                          <strong>Miễn phí vận chuyển toàn quốc</strong> cho đơn từ{' '}
                          <strong className="font-mono">{formatVND(freeShip, language)}</strong>.
                        </>
                      )
                    ) : null}
                  </li>
                  <li>
                    <strong>{isEn ? 'Payment methods:' : 'Hình thức thanh toán:'}</strong>
                    <ul className="mt-1 list-circle space-y-1 pl-5">
                      {shopInfo.enableVietQR && (
                        <li>
                          {isEn
                            ? '24/7 VietQR bank transfer (automatic instant verification).'
                            : 'Chuyển khoản VietQR 24/7 (tự động đối soát nhanh).'}
                        </li>
                      )}
                      {shopInfo.enableCard && (
                        <li>
                          {isEn
                            ? 'Domestic & international online card payments.'
                            : 'Thanh toán thẻ nội địa / quốc tế online.'}
                        </li>
                      )}
                      {shopInfo.enableCOD && (
                        <li>
                          {isEn ? 'Cash on Delivery (COD).' : 'Thanh toán tiền mặt khi nhận hàng (COD).'}
                        </li>
                      )}
                    </ul>
                  </li>
                  {Number(shopInfo.codDepositThreshold) > 0 && (
                    <li>
                      <strong>{isEn ? 'High-value COD deposit:' : 'Quy định cọc đơn COD giá trị cao:'}</strong>{' '}
                      {isEn ? (
                        <>
                          COD orders from{' '}
                          <strong className="font-mono">{formatVND(Number(shopInfo.codDepositThreshold), language)}</strong>{' '}
                          require a <strong>{shopInfo.codDepositPct || 20}%</strong> VietQR deposit to reserve stock and prioritize packing.
                        </>
                      ) : (
                        <>
                          Đơn COD từ{' '}
                          <strong className="font-mono">{formatVND(Number(shopInfo.codDepositThreshold), language)}</strong> trở lên áp dụng đặt cọc trước{' '}
                          <strong>{shopInfo.codDepositPct || 20}%</strong> qua VietQR để giữ hàng và ưu tiên đóng gói.
                        </>
                      )}
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E0] bg-[#FAF8F4] px-5 py-3 text-xs text-[#52525B] dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400">
            <span>
              {isEn ? 'Fast support:' : 'Hỗ trợ nhanh:'}{' '}
              <strong className="text-[#141413] dark:text-zinc-100">{shopInfo.hotline || '0901 234 567'}</strong>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              {isEn ? 'Got It' : 'Đã hiểu'}
            </button>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
