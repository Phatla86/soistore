import { useEffect } from 'react';
import { FileText, ShieldCheck, Truck, Undo2, X } from 'lucide-react';
import type { ShopInfo } from '../types';
import { formatVND } from '../utils/commerce';
import { BodyPortal } from './BodyPortal';

export type PolicyTabId = 'privacy' | 'terms' | 'returns' | 'shipping';

interface PolicyModalProps {
  open: boolean;
  activeTab: PolicyTabId;
  onChangeTab: (tab: PolicyTabId) => void;
  onClose: () => void;
  shopInfo: ShopInfo;
}

const POLICY_TABS: Array<{ id: PolicyTabId; label: string; icon: typeof ShieldCheck }> = [
  { id: 'privacy', label: 'Bảo mật', icon: ShieldCheck },
  { id: 'terms', label: 'Điều khoản', icon: FileText },
  { id: 'returns', label: 'Kiểm hàng & Đổi trả', icon: Undo2 },
  { id: 'shipping', label: 'Vận chuyển & Thanh toán', icon: Truck },
];

export function PolicyModal({
  open,
  activeTab,
  onChangeTab,
  onClose,
  shopInfo,
}: PolicyModalProps) {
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
  const returnDays = shopInfo.returnDays || 7;
  const freeShip = shopInfo.freeShipThreshold || 499000;
  const shipFee = shopInfo.shippingFee || 30000;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Chính sách cửa hàng"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-2 border-[#141413] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E0] px-5 py-4">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
              {brand} · CHÍNH SÁCH CHÍNH THỨC
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold text-[#141413]">
              Chính sách &amp; Quyền lợi khách hàng
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ chính sách"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#141413] hover:bg-[#F7F7F5]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto border-b border-[#E4E4E0] bg-[#FAF8F4] px-4 py-2.5">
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
                    ? 'border-[#141413] bg-[#141413] text-white'
                    : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-[#27272A]">
          {activeTab === 'privacy' && (
            <div className="space-y-3">
              <h3 className="font-display text-base font-extrabold text-[#141413]">
                1. Chính sách bảo mật thông tin cá nhân
              </h3>
              <p>
                <strong>{brand}</strong> cam kết bảo mật tuyệt đối dữ liệu cá nhân của khách hàng bao gồm họ tên, số điện thoại, địa chỉ giao hàng, email và lịch sử đơn mua.
              </p>
              <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                <li>
                  <strong>Mục đích thu thập:</strong> Xác nhận đơn hàng, vận chuyển qua đơn vị giao nhận (GHN, GHTK, Viettel Post), hỗ trợ đổi size và tích điểm thành viên.
                </li>
                <li>
                  <strong>Phạm vi chia sẻ:</strong> Chỉ cung cấp thông tin giao nhận cần thiết cho đối tác vận chuyển và cổng thanh toán. Không bán hoặc chia sẻ cho bên thứ ba vì mục đích thương mại.
                </li>
                <li>
                  <strong>Lưu trữ &amp; bảo vệ:</strong> Toàn bộ dữ liệu được mã hóa qua HTTPS/TLS và phân quyền truy cập nghiêm ngặt trên hạ tầng bảo mật.
                </li>
                <li>
                  <strong>Quyền của khách hàng:</strong> Bạn có thể yêu cầu chỉnh sửa hoặc xóa thông tin cá nhân bất cứ lúc nào qua hotline{' '}
                  <strong>{shopInfo.hotline || '0901 234 567'}</strong> hoặc email{' '}
                  <strong>{shopInfo.email || 'hello@soistore.vn'}</strong>.
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-3">
              <h3 className="font-display text-base font-extrabold text-[#141413]">
                2. Điều khoản sử dụng dịch vụ
              </h3>
              <p>
                Khi truy cập và đặt mua tại website của <strong>{brand}</strong>, quý khách đồng ý tuân thủ các quy định sau:
              </p>
              <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                <li>
                  <strong>Đặt hàng &amp; xác nhận:</strong> Đơn hàng có hiệu lực khi hệ thống tạo mã đơn và gửi xác nhận. {brand} có quyền liên hệ xác minh đối với đơn COD giá trị lớn hoặc đặt trùng nhiều đơn liên tiếp.
                </li>
                <li>
                  <strong>Giá bán &amp; ưu đãi:</strong> Giá niêm yết đã bao gồm công hoàn thiện và kiểm định chất vải 250–300GSM. Mỗi đơn áp dụng tối đa 1 mã voucher hợp lệ theo điều kiện công bố.
                </li>
                <li>
                  <strong>Bản quyền thiết kế:</strong> Toàn bộ hình ảnh lookbook, họa tiết in, và nhận diện thương hiệu thuộc quyền sở hữu của {brand}.
                </li>
                <li>
                  <strong>Giải quyết khiếu nại:</strong> Mọi phát sinh được tiếp nhận và xử lý trong vòng 24 giờ làm việc ({shopInfo.workingHours || '08:30 – 21:30'}).
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'returns' && (
            <div className="space-y-3">
              <h3 className="font-display text-base font-extrabold text-[#141413]">
                3. Chính sách kiểm hàng &amp; đổi trả trong {returnDays} ngày
              </h3>
              <p>{shopInfo.returnPolicy || `Hỗ trợ đổi size và đổi mẫu miễn phí công xử lý trong vòng ${returnDays} ngày kể từ khi nhận hàng.`}</p>
              <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                <li>
                  <strong>Đồng kiểm khi nhận hàng:</strong> Quý khách được quyền mở gói kiểm tra đúng mẫu, đúng màu, đúng size và chất lượng đường may trước khi thanh toán cho shipper.
                </li>
                <li>
                  <strong>Điều kiện đổi size / đổi mẫu:</strong> Sản phẩm chưa qua giặt ủi, chưa dính mùi lạ, còn nguyên tem mác trong vòng <strong>{returnDays} ngày</strong> kể từ ngày giao thành công.
                </li>
                <li>
                  <strong>Lỗi từ nhà sản xuất:</strong> {brand} chịu 100% phí vận chuyển 2 chiều nếu giao nhầm mẫu, nhầm size, rách vải hoặc lỗi hình in.
                </li>
                <li>
                  <strong>Cách gửi yêu cầu nhanh:</strong> Vào mục <em>Tài khoản → Đơn hàng</em> hoặc quét mã QR trên tag áo để gửi yêu cầu đổi size trong 30 giây.
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'shipping' && (
            <div className="space-y-3">
              <h3 className="font-display text-base font-extrabold text-[#141413]">
                4. Chính sách vận chuyển &amp; thanh toán
              </h3>
              <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
                <li>
                  <strong>Thời gian giao hàng:</strong> Nội thành TP.HCM / Hà Nội từ 1–2 ngày; các tỉnh thành khác từ 2–4 ngày làm việc.
                </li>
                <li>
                  <strong>Biểu phí giao hàng:</strong> Phí tiêu chuẩn{' '}
                  <strong className="font-mono">{formatVND(shipFee)}</strong> (hoặc theo cước thực tế GHN / GHTK / Viettel Post).{' '}
                  {freeShip > 0 ? (
                    <>
                      <strong>Miễn phí vận chuyển toàn quốc</strong> cho đơn từ{' '}
                      <strong className="font-mono">{formatVND(freeShip)}</strong>.
                    </>
                  ) : null}
                </li>
                <li>
                  <strong>Hình thức thanh toán:</strong>
                  <ul className="mt-1 list-circle space-y-1 pl-5">
                    {shopInfo.enableVietQR && <li>Chuyển khoản VietQR 24/7 (tự động đối soát nhanh).</li>}
                    {shopInfo.enableCard && <li>Thanh toán thẻ nội địa / quốc tế online.</li>}
                    {shopInfo.enableCOD && <li>Thanh toán tiền mặt khi nhận hàng (COD).</li>}
                  </ul>
                </li>
                {Number(shopInfo.codDepositThreshold) > 0 && (
                  <li>
                    <strong>Quy định cọc đơn COD giá trị cao:</strong> Đơn COD từ{' '}
                    <strong className="font-mono">{formatVND(Number(shopInfo.codDepositThreshold))}</strong> trở lên áp dụng đặt cọc trước{' '}
                    <strong>{shopInfo.codDepositPct || 20}%</strong> qua VietQR để giữ hàng và ưu tiên đóng gói.
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E0] bg-[#FAF8F4] px-5 py-3 text-xs text-[#52525B]">
          <span>
            Hỗ trợ nhanh: <strong className="text-[#141413]">{shopInfo.hotline || '0901 234 567'}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
          >
            Đã hiểu
          </button>
        </div>
      </div>
      </div>
    </BodyPortal>
  );
}
