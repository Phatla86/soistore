import { useEffect, useMemo, useRef, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  Award,
  CheckCircle2,
  Gift,
  GraduationCap,
  HeartHandshake,
  Layers,
  Recycle,
  ShieldCheck,
  Camera,
  Users,
  Video,
  Vote,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatVND } from '../utils/commerce';
import { recommendGiftQuiz, type Suite100State } from '../utils/suite100';
import type { SizeOption } from '../types';

export type HubTab =
  | 'mystery'
  | 'polls'
  | 'ugc'
  | 'quiz'
  | 'group'
  | 'sub'
  | 'trade_in'
  | 'ambassador'
  | 'coa'
  | 'care'
  | 'video'
  | 'bts';

interface CustomerSuiteHubModalProps {
  open: boolean;
  initialTab?: HubTab;
  onClose: () => void;
  onSelectProduct?: (productId: string) => void;
}

const HUB_TABS: Array<{ id: HubTab; label: string; icon: typeof Gift }> = [
  { id: 'mystery', label: 'Túi mù', icon: Gift },
  { id: 'polls', label: 'Bình chọn mẫu', icon: Vote },
  { id: 'ugc', label: 'Khách mặc thật', icon: Camera },
  { id: 'quiz', label: 'Tìm quà nhanh', icon: HeartHandshake },
  { id: 'group', label: 'Mua nhóm', icon: Users },
  { id: 'sub', label: 'Định kỳ', icon: Layers },
  { id: 'video', label: 'Video mặc thật', icon: Video },
  { id: 'trade_in', label: 'Thu cũ đổi mới', icon: Recycle },
  { id: 'ambassador', label: 'Đại sứ SV', icon: GraduationCap },
  { id: 'coa', label: 'Xác thực COA', icon: ShieldCheck },
  { id: 'care', label: 'Bảo quản & Giặt', icon: Award },
  { id: 'bts', label: 'Hậu trường xưởng', icon: CheckCircle2 },
];

type PublicSuiteData = Pick<
  Suite100State,
  'mysteryBoxes' | 'polls' | 'ugcGallery' | 'groupBuys' | 'videos' | 'btsPosts' | 'moodboards' | 'campaigns'
>;

export function CustomerSuiteHubModal({
  open,
  initialTab = 'mystery',
  onClose,
  onSelectProduct,
}: CustomerSuiteHubModalProps) {
  const { products, user, notify } = useApp();
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [data, setData] = useState<PublicSuiteData | null>(null);

  // Forms
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [size, setSize] = useState<SizeOption>('L');
  const [cadence, setCadence] = useState<'monthly' | 'quarterly'>('monthly');
  const [school, setSchool] = useState('');
  const [serialInput, setSerialInput] = useState('');
  const [coaResult, setCoaResult] = useState<string>('');
  const [ugcProduct, setUgcProduct] = useState('');
  const [ugcHeight, setUgcHeight] = useState('170');
  const [ugcWeight, setUgcWeight] = useState('62');
  const [quizBudget, setQuizBudget] = useState('450000');
  const [quizStyle, setQuizStyle] = useState('boxy');

  const wasOpenRef = useRef(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (user?.displayName && !name) setName(user.displayName);
      if (user?.email && !contact) setContact(user.email);
    }
    let active = true;
    void fetch('/api/suite/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json) setData(json as PublicSuiteData);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const quizResults = useMemo(
    () => recommendGiftQuiz({ recipient: 'bạn', budget: Number(quizBudget) || 450000, style: quizStyle }, products),
    [quizBudget, quizStyle, products],
  );

  if (!open) return null;

  const reload = async () => {
    const r = await fetch('/api/suite/public');
    if (r.ok) setData((await r.json()) as PublicSuiteData);
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Khám phá và đặc quyền SỢI STORE"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-transparent bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111113]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-[#27272A]">
          <div>
            <h2 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
              Khám phá & Đặc quyền SỢI STORE
            </h2>
            <p className="text-xs text-stone-500 dark:text-[#A1A1AA]">
              Túi mù, bình chọn mẫu mới, tìm quà nhanh, mua nhóm, thu cũ đổi mới & xác thực chính hãng.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-[#27272A] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto border-b border-stone-100 px-4 py-2.5 no-scrollbar dark:border-[#27272A] md:flex-wrap">
          {HUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold whitespace-nowrap ${
                  active
                    ? 'bg-[#141413] text-white dark:bg-[#FAFAFA] dark:text-[#09090B]'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#FAFAFA]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-sm">
          {tab === 'mystery' && (
            <div className="space-y-4">
              {!data ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[0, 1].map((idx) => (
                    <div key={idx} className="space-y-3 rounded-xl border border-stone-200 p-4 dark:border-[#27272A]">
                      <div className="soi-skeleton h-5 w-2/3 rounded" />
                      <div className="soi-skeleton h-4 w-full rounded" />
                      <div className="soi-skeleton h-9 w-full rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : (data.mysteryBoxes || []).length === 0 ? (
                <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/70 p-6 text-center dark:border-[#27272A] dark:bg-[#18181B]">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    <Gift className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-[#141413] dark:text-[#FAFAFA]">
                      Đợt Túi Mù hiện tại đang chuẩn bị mở bán
                    </h3>
                    <p className="mx-auto mt-1 max-w-md text-xs text-stone-600 dark:text-[#A1A1AA]">
                      Các suất Túi Mù Cotton 280GSM phiên bản giới hạn sẽ sớm lên kệ. Trong lúc chờ đợi, bạn có thể khám phá ngay bộ sưu tập đang bán chạy hoặc bình chọn mẫu mới!
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex h-9 items-center justify-center rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      Khám phá bộ sưu tập
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('polls')}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-xs font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
                    >
                      Bình chọn mẫu Drop mới
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(data.mysteryBoxes || []).map((box) => (
                    <div key={box.id} className="space-y-2 rounded-xl border border-stone-200 p-4 dark:border-[#27272A] dark:bg-[#18181B]/60">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display font-bold text-[#141413] dark:text-[#FAFAFA]">{box.title}</h3>
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Còn {box.remaining}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-[#A1A1AA]">{box.description}</p>
                      <p className="font-mono text-sm font-bold text-[#1D4ED8] dark:text-blue-400">
                        {formatVND(box.price)}{' '}
                        <span className="text-xs font-normal text-stone-400 line-through dark:text-[#71717A]">
                          {formatVND(box.retailValue)}
                        </span>
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Họ tên" className="h-9 rounded-lg border border-stone-200 px-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]" />
                        <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="SĐT nhận hàng" className="h-9 rounded-lg border border-stone-200 px-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]" />
                      </div>
                      <div className="flex gap-2">
                        <select value={size} onChange={(e) => setSize(e.target.value as SizeOption)} className="h-9 rounded-lg border border-stone-200 bg-white px-2 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
                          {box.sizes.map((s) => <option key={s} value={s}>Size {s}</option>)}
                        </select>
                        <button
                          type="button"
                          disabled={box.remaining <= 0}
                          onClick={async () => {
                            const r = await fetch('/api/suite/mystery-box/order', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ boxId: box.id, size, customerName: name, contact }),
                            });
                            const j = (await r.json().catch(() => ({}))) as { error?: string };
                            if (!r.ok) { notify(j.error || 'Chưa thể giữ suất.', 'error'); return; }
                            notify('Đã giữ suất Túi Mù thành công! Shop sẽ liên hệ xác nhận.', 'success');
                            await reload();
                          }}
                          className="h-9 flex-1 rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                        >
                          {box.remaining > 0 ? 'Giữ suất Túi Mù' : 'Đã hết suất'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'polls' && (
            <div className="space-y-4">
              {(data?.polls || []).map((poll) => {
                const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0) || 1;
                return (
                  <div key={poll.id} className="space-y-3 rounded-xl border border-stone-200 p-4 dark:border-[#27272A] dark:bg-[#18181B]/60">
                    <h3 className="font-display font-bold text-[#141413] dark:text-[#FAFAFA]">{poll.question}</h3>
                    <div className="space-y-2">
                      {poll.options.map((opt) => {
                        const pct = Math.round((opt.votes / totalVotes) * 100);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={async () => {
                              try {
                                const r = await fetch(`/api/suite/polls/${poll.id}/vote`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ optionId: opt.id }),
                                });
                                if (r.ok) {
                                  notify(`Đã bình chọn "${opt.label}".`, 'success');
                                  await reload();
                                } else {
                                  const j = (await r.json().catch(() => ({}))) as { error?: string };
                                  notify(j.error || 'Chưa thể ghi nhận bình chọn.', 'error');
                                }
                              } catch {
                                notify('Không thể kết nối máy chủ để bình chọn.', 'error');
                              }
                            }}
                            className="relative w-full overflow-hidden rounded-lg border border-stone-200 px-3 py-2.5 text-left text-xs hover:border-[#1D4ED8] dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-blue-400"
                          >
                            <div className="absolute inset-y-0 left-0 bg-blue-50 transition-all dark:bg-blue-950/50" style={{ width: `${pct}%` }} />
                            <div className="relative flex justify-between font-semibold text-stone-900 dark:text-[#FAFAFA]">
                              <span>{opt.label}</span>
                              <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{opt.votes} ({pct}%)</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'ugc' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(data?.ugcGallery || []).map((u) => (
                  <div key={u.id} className="space-y-1 rounded-xl border border-stone-200 p-4 text-xs dark:border-[#27272A] dark:bg-[#18181B]/60">
                    <p className="font-bold text-[#141413] dark:text-[#FAFAFA]">{u.authorName} · Size {u.sizeWorn}</p>
                    <p className="text-stone-500 dark:text-[#A1A1AA]">{u.productName} ({u.heightCm}cm / {u.weightKg}kg)</p>
                    <p className="text-stone-700 dark:text-zinc-300">{u.caption}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-2.5 rounded-xl bg-stone-50 p-4 dark:border dark:border-[#27272A] dark:bg-[#18181B]">
                <h4 className="text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">Gửi ảnh mặc thật — Nhận mã giảm giá cảm ơn</h4>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên của bạn" className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
                  <input value={ugcProduct} onChange={(e) => setUgcProduct(e.target.value)} placeholder="Tên mẫu áo" className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
                  <input value={ugcHeight} onChange={(e) => setUgcHeight(e.target.value)} placeholder="Cao (cm)" className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
                  <input value={ugcWeight} onChange={(e) => setUgcWeight(e.target.value)} placeholder="Nặng (kg)" className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await fetch('/api/suite/ugc', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        authorName: name,
                        productName: ugcProduct || 'Heavyweight Tee',
                        heightCm: Number(ugcHeight),
                        weightKg: Number(ugcWeight),
                        sizeWorn: size,
                        caption: 'Form chuẩn, vải mát!',
                      }),
                    });
                    if (r.ok) {
                      const j = (await r.json()) as { entry: { voucherCode: string } };
                      notify(`Cảm ơn bạn! Mã ưu đãi dự kiến sau khi duyệt: ${j.entry.voucherCode}`, 'success');
                      setUgcProduct('');
                    } else {
                      notify('Vui lòng điền tên và mẫu áo.', 'error');
                    }
                  }}
                  className="h-9 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white"
                >
                  Gửi bài chia sẻ
                </button>
              </div>
            </div>
          )}

          {tab === 'quiz' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-stone-700 dark:text-[#E4E4E7]">
                  Ngân sách mỗi áo
                  <select value={quizBudget} onChange={(e) => setQuizBudget(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
                    <option value="250000">Dưới 250.000₫</option>
                    <option value="350000">Khoảng 350.000₫</option>
                    <option value="500000">Khoảng 500.000₫</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-stone-700 dark:text-[#E4E4E7]">
                  Phong cách người nhận
                  <select value={quizStyle} onChange={(e) => setQuizStyle(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
                    <option value="boxy">Boxy / Oversized năng động</option>
                    <option value="slim">Ôm nhẹ / Tối giản đi làm</option>
                    <option value="cotton">Cơ bản dễ phối mỗi ngày</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {quizResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectProduct?.(p.id);
                      onClose();
                    }}
                    className="rounded-xl border border-stone-200 p-3 text-left hover:border-[#1D4ED8] dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-blue-400"
                  >
                    <p className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">{p.name}</p>
                    <p className="mt-1 font-mono text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">{formatVND(p.price)}</p>
                    <p className="mt-0.5 text-[11px] text-stone-500 dark:text-[#A1A1AA]">{p.material}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'group' && (
            <div className="space-y-3">
              {(data?.groupBuys || []).map((g) => (
                <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-4 dark:border-[#27272A] dark:bg-[#18181B]/60">
                  <div>
                    <p className="font-bold text-[#141413] dark:text-[#FAFAFA]">{g.productName}</p>
                    <p className="text-xs text-stone-500 dark:text-[#A1A1AA]">
                      {g.hostName} · Đã gom {g.currentMembers}/{g.targetMembers} người · Giá nhóm{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatVND(g.groupPrice)}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await fetch('/api/suite/group-buy/join', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: g.id }),
                        });
                        if (r.ok) {
                          notify('Đã tham gia nhóm mua chung!', 'success');
                          await reload();
                        } else {
                          const j = (await r.json().catch(() => ({}))) as { error?: string };
                          notify(j.error || 'Chưa thể tham gia nhóm.', 'error');
                        }
                      } catch {
                        notify('Không thể kết nối máy chủ.', 'error');
                      }
                    }}
                    className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    Tham gia nhóm
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'sub' && (
            <div className="max-w-md space-y-3 rounded-xl border border-stone-200 p-5 dark:border-[#27272A] dark:bg-[#18181B]/60">
              <h3 className="font-display font-bold text-[#141413] dark:text-[#FAFAFA]">Đăng ký Basic Pack định kỳ</h3>
              <p className="text-xs text-stone-600 dark:text-[#A1A1AA]">Tự động giao áo thun trơn mới mỗi tháng hoặc mỗi quý giá tiết kiệm hơn 20%.</p>
              <select value={cadence} onChange={(e) => setCadence(e.target.value as 'monthly' | 'quarterly')} className="h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]">
                <option value="monthly">Hàng tháng — 2 áo (449.000₫)</option>
                <option value="quarterly">Hàng quý — 4 áo (849.000₫)</option>
              </select>
              <select value={size} onChange={(e) => setSize(e.target.value as SizeOption)} className="h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]">
                {(['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]).map((s) => <option key={s} value={s}>Size {s}</option>)}
              </select>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Họ tên" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="SĐT / Email" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <button
                type="button"
                onClick={async () => {
                  const r = await fetch('/api/suite/subscriptions', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cadence, size, customerName: name, contact }),
                  });
                  if (r.ok) notify('Đã đăng ký gói Basic định kỳ!', 'success');
                  else notify('Vui lòng nhập đầy đủ thông tin.', 'error');
                }}
                className="h-10 w-full rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white"
              >
                Đăng ký ngay
              </button>
            </div>
          )}

          {tab === 'video' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(data?.videos || []).map((v) => (
                <div key={v.id} className="overflow-hidden rounded-xl border border-stone-200 dark:border-[#27272A] dark:bg-[#18181B]">
                  <video src={v.videoUrl} controls className="h-48 w-full bg-black object-cover" />
                  <div className="p-3 text-xs">
                    <p className="font-bold text-[#141413] dark:text-[#FAFAFA]">{v.title}</p>
                    <p className="text-stone-500 dark:text-[#A1A1AA]">{v.caption}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'trade_in' && (
            <div className="max-w-md space-y-3 rounded-xl border border-stone-200 p-5 dark:border-[#27272A] dark:bg-[#18181B]/60">
              <h3 className="font-display font-bold text-[#141413] dark:text-[#FAFAFA]">Thu cũ đổi mới — Tái chế xanh</h3>
              <p className="text-xs text-stone-600 dark:text-[#A1A1AA]">Gửi áo thun SỢI đã qua sử dụng để nhận mã giảm ngay 50.000₫/áo cho đơn mới.</p>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Họ tên" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="SĐT / Email" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <button
                type="button"
                onClick={async () => {
                  const r = await fetch('/api/suite/trade-in', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ customerName: name, contact, itemCount: 1 }),
                  });
                  if (r.ok) {
                    const j = (await r.json()) as { entry: { voucherCode: string } };
                    notify(`Đã tiếp nhận! Mã giảm dự kiến: ${j.entry.voucherCode}`, 'success');
                  } else {
                    notify('Vui lòng nhập đủ họ tên và liên hệ.', 'error');
                  }
                }}
                className="h-10 w-full rounded-lg bg-emerald-700 text-xs font-semibold text-white"
              >
                Gửi yêu cầu Thu cũ đổi mới
              </button>
            </div>
          )}

          {tab === 'ambassador' && (
            <div className="max-w-md space-y-3 rounded-xl border border-stone-200 p-5 dark:border-[#27272A] dark:bg-[#18181B]/60">
              <h3 className="font-display font-bold text-[#141413] dark:text-[#FAFAFA]">Đăng ký Đại sứ Sinh viên / CLB</h3>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Họ và tên" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Trường đại học / CLB" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="SĐT / Email" className="h-10 w-full rounded-lg border border-stone-200 px-3 text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
              <button
                type="button"
                onClick={async () => {
                  const r = await fetch('/api/suite/ambassadors', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ fullName: name, school, contact }),
                  });
                  if (r.ok) {
                    const j = (await r.json()) as { entry: { referralCode: string } };
                    notify(`Đã gửi hồ sơ! Mã trường dự kiến: ${j.entry.referralCode}`, 'success');
                    setSchool('');
                  } else {
                    notify('Vui lòng nhập đủ thông tin.', 'error');
                  }
                }}
                className="h-10 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
              >
                Nộp đơn Đại sứ
              </button>
            </div>
          )}

          {tab === 'coa' && (
            <div className="max-w-md space-y-3 rounded-xl border border-stone-200 p-5 dark:border-[#27272A] dark:bg-[#18181B]/60">
              <h3 className="font-display font-bold text-[#141413] dark:text-[#FAFAFA]">Xác thực áo Limited (Mã COA)</h3>
              <p className="text-xs text-stone-500 dark:text-[#A1A1AA]">Thử mã mẫu: <code className="font-mono text-[#1D4ED8] dark:text-blue-400">SOI-LTD-0001</code></p>
              <div className="flex gap-2">
                <input value={serialInput} onChange={(e) => setSerialInput(e.target.value.toUpperCase())} placeholder="SOI-LTD-0001" className="h-10 flex-1 rounded-lg border border-stone-200 px-3 font-mono text-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]" />
                <button
                  type="button"
                  onClick={async () => {
                    const r = await fetch('/api/suite/coa/verify', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ serialCode: serialInput }),
                    });
                    const j = (await r.json().catch(() => ({}))) as { coa?: { productName: string; edition: string; verifiedCount: number }; error?: string };
                    if (r.ok && j.coa) setCoaResult(`Chính hãng: ${j.coa.productName} · ${j.coa.edition} (${j.coa.verifiedCount} lượt tra)`);
                    else setCoaResult(j.error || 'Không tìm thấy mã serial.');
                  }}
                  className="h-10 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
                >
                  Kiểm tra
                </button>
              </div>
              {coaResult && <p className="rounded-lg bg-stone-50 p-3 text-xs font-semibold text-stone-800 dark:bg-[#111113] dark:text-[#FAFAFA]">{coaResult}</p>}
            </div>
          )}

          {tab === 'care' && (
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="space-y-1.5 rounded-xl border border-stone-200 p-4 dark:border-[#27272A] dark:bg-[#18181B]/60">
                <h4 className="font-bold text-[#141413] dark:text-[#FAFAFA]">Hướng dẫn giặt giữ form 280GSM</h4>
                <p className="text-stone-600 dark:text-[#A1A1AA]">• Lộn trái áo trước khi giặt máy chế độ nhẹ dưới 30°C.</p>
                <p className="text-stone-600 dark:text-[#A1A1AA]">• Không dùng thuốc tẩy mạnh, phơi ngang nơi râm mát.</p>
                <p className="text-stone-600 dark:text-[#A1A1AA]">• Ủi hơi nước mặt trái để giữ bề mặt sợi mịn.</p>
              </div>
              <div className="space-y-1.5 rounded-xl border border-stone-200 p-4 dark:border-[#27272A] dark:bg-[#18181B]/60">
                <h4 className="font-bold text-[#141413] dark:text-[#FAFAFA]">Chính sách bảo hành đường may & hình in</h4>
                <p className="text-stone-600 dark:text-[#A1A1AA]">• Bảo hành 90 ngày đối với bung chỉ, xù lông bất thường.</p>
                <p className="text-stone-600 dark:text-[#A1A1AA]">• Bảo hành 12 tháng đối với bong tróc hình in.</p>
                <p className="text-stone-600 dark:text-[#A1A1AA]">• Miễn phí đổi size tận nhà trong 7 ngày đầu.</p>
              </div>
            </div>
          )}

          {tab === 'bts' && (
            <div className="space-y-3">
              {(data?.btsPosts || []).map((b) => (
                <div key={b.id} className="space-y-1 rounded-xl border border-stone-200 p-4 text-xs dark:border-[#27272A] dark:bg-[#18181B]/60">
                  <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300">
                    {b.stage}
                  </span>
                  <h4 className="text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">{b.title}</h4>
                  <p className="text-stone-600 dark:text-[#A1A1AA]">{b.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}
