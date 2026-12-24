import { useState } from 'react';
import { Check, Plus, Trash2, Wallet } from 'lucide-react';
import { formatVND } from '../../utils/commerce';
import type { SuiteTabProps } from './types';

export function SuiteCommunityTab({
  state,
  onAddRecord,
  onPatchRecord,
  onDeleteRecord,
  onAdjustWallet,
}: SuiteTabProps) {
  // Wallet adjust (#13)
  const [wKey, setWKey] = useState('');
  const [wName, setWName] = useState('');
  const [wAmount, setWAmount] = useState('50000');
  const [wReason, setWReason] = useState('Hoàn tiền đổi trả vào ví');

  // COA serial (#47)
  const [coaCode, setCoaCode] = useState('');
  const [coaProd, setCoaProd] = useState('Obsidian Heavyweight Drop');

  // BTS post (#45)
  const [btsTitle, setBtsTitle] = useState('');
  const [btsSummary, setBtsSummary] = useState('');

  // Poll (#41)
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Xanh Than, Nâu Đất, Kem Gạo');

  const avgNps =
    state.surveys.length > 0
      ? (state.surveys.reduce((s, x) => s + x.score, 0) / state.surveys.length).toFixed(1)
      : '—';

  return (
    <div className="space-y-6">
      {/* #13 Store Credit Wallets + #12 NPS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-emerald-600" />
            <h3 className="font-display text-sm font-bold text-slate-900">
              #13 Ví khách hàng / Store Credit ({state.wallets.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input value={wKey} onChange={(e) => setWKey(e.target.value)} placeholder="Email hoặc SĐT khách" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
            <input value={wName} onChange={(e) => setWName(e.target.value)} placeholder="Tên khách" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
            <input type="number" value={wAmount} onChange={(e) => setWAmount(e.target.value)} placeholder="Số tiền (+/-)" className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs" />
            <input value={wReason} onChange={(e) => setWReason(e.target.value)} placeholder="Lý do" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!wKey.trim() || !Number(wAmount)) return;
              void onAdjustWallet({ userKey: wKey.trim(), displayName: wName.trim() || wKey.trim(), amount: Number(wAmount), reason: wReason.trim() });
              setWKey('');
              setWName('');
            }}
            className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Cộng / Trừ số dư ví
          </button>
          <ul className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto">
            {state.wallets.map((w) => (
              <li key={w.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-semibold text-slate-900">{w.displayName}</p>
                  <p className="text-[11px] text-slate-500">{w.userKey}</p>
                </div>
                <span className="font-mono font-bold text-emerald-700">{formatVND(w.balance)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">#12 Khảo sát NPS / CSAT</h3>
            <span className="font-mono text-xs font-bold text-[#1D4ED8]">TB: {avgNps}/10</span>
          </div>
          {state.surveys.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có khảo sát nào. Khách gửi từ mục Tài khoản.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto">
              {state.surveys.map((sv) => (
                <li key={sv.id} className="py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{sv.customerName} {sv.orderCode ? `· ${sv.orderCode}` : ''}</span>
                    <span className={`font-mono font-bold ${sv.score >= 8 ? 'text-emerald-700' : sv.score <= 5 ? 'text-rose-600' : 'text-amber-600'}`}>
                      {sv.score}/10
                    </span>
                  </div>
                  {sv.comment && <p className="text-[11px] text-slate-600">{sv.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* #11 UGC Gallery Moderation + #41 Community Polls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">
            #11 Duyệt ảnh khách mặc thật / UGC ({state.ugcGallery.length})
          </h3>
          <ul className="divide-y divide-slate-100 text-xs max-h-56 overflow-y-auto">
            {state.ugcGallery.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
                    {u.authorName} · {u.productName} ({u.sizeWorn})
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {u.heightCm}cm/{u.weightKg}kg · Mã cảm ơn: <span className="font-mono">{u.voucherCode}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onPatchRecord('ugcGallery', u.id, { approved: !u.approved })}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${
                      u.approved ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    <Check className="h-3 w-3" /> {u.approved ? 'Đã duyệt' : 'Duyệt'}
                  </button>
                  <button type="button" onClick={() => void onDeleteRecord('ugcGallery', u.id)} className="text-rose-600 p-1" aria-label="Xóa UGC">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#41 Bình chọn mẫu sắp sản xuất</h3>
          <input value={pollQ} onChange={(e) => setPollQ(e.target.value)} placeholder="Câu hỏi bình chọn mới" className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
          <div className="flex gap-2">
            <input value={pollOpts} onChange={(e) => setPollOpts(e.target.value)} placeholder="Các lựa chọn, cách nhau dấu phẩy" className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs" />
            <button
              type="button"
              onClick={() => {
                const opts = pollOpts.split(',').map((s) => s.trim()).filter(Boolean);
                if (!pollQ.trim() || opts.length < 2) return;
                void onAddRecord('polls', {
                  question: pollQ.trim(),
                  active: true,
                  options: opts.map((label, i) => ({ id: `opt-${Date.now()}-${i}`, label, votes: 0 })),
                });
                setPollQ('');
              }}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Tạo
            </button>
          </div>
          {state.polls.map((poll) => (
            <div key={poll.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">{poll.question}</p>
                <button type="button" onClick={() => void onDeleteRecord('polls', poll.id)} className="text-rose-600" aria-label="Xóa bình chọn">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {poll.options.map((o) => (
                <div key={o.id} className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>{o.label}</span>
                  <span className="font-mono font-bold text-[#1D4ED8]">{o.votes} phiếu</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* #47 COA Serials + #45 BTS + #26 Backorders / #44 Trade-in / #43 Ambassadors / #16 Abandoned */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#47 Serial chính hãng COA</h3>
          <input value={coaCode} onChange={(e) => setCoaCode(e.target.value.toUpperCase())} placeholder="VD: SOI-LTD-0002" className="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs" />
          <div className="flex gap-2">
            <input value={coaProd} onChange={(e) => setCoaProd(e.target.value)} placeholder="Tên phiên bản" className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs" />
            <button
              type="button"
              onClick={() => {
                if (!coaCode.trim()) return;
                void onAddRecord('coaSerials', {
                  serialCode: coaCode.trim().toUpperCase(),
                  productName: coaProd.trim() || 'Limited Tee',
                  edition: 'Limited Edition',
                  issuedAt: new Date().toISOString(),
                  ownerName: 'Chưa kích hoạt',
                  verifiedCount: 0,
                });
                setCoaCode('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              Cấp mã
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs max-h-36 overflow-y-auto">
            {state.coaSerials.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-1.5">
                <span className="font-mono font-bold text-[#1D4ED8]">{c.serialCode}</span>
                <span className="text-[11px] text-slate-500">{c.verifiedCount} lượt tra</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#45 Bảng tin xưởng may (BTS)</h3>
          <input value={btsTitle} onChange={(e) => setBtsTitle(e.target.value)} placeholder="Tiêu đề bài cập nhật" className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
          <textarea value={btsSummary} onChange={(e) => setBtsSummary(e.target.value)} rows={2} placeholder="Mô tả ngắn công đoạn..." className="w-full rounded-lg border border-slate-200 p-2 text-xs" />
          <button
            type="button"
            onClick={() => {
              if (!btsTitle.trim()) return;
              void onAddRecord('btsPosts', { title: btsTitle.trim(), stage: 'Xưởng sản xuất', summary: btsSummary.trim() });
              setBtsTitle('');
              setBtsSummary('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white"
          >
            Đăng bản tin
          </button>
          <ul className="divide-y divide-slate-100 text-xs max-h-28 overflow-y-auto">
            {state.btsPosts.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-1.5 gap-2">
                <span className="truncate font-medium text-slate-800">{b.title}</span>
                <button type="button" onClick={() => void onDeleteRecord('btsPosts', b.id)} className="text-rose-600" aria-label="Xóa BTS">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">Hàng chờ cộng đồng</h3>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between">
            <span>#26 Giữ suất size hết / Túi mù</span>
            <strong className="font-mono text-[#1D4ED8]">{state.backorders.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between">
            <span>#44 Yêu cầu Thu cũ đổi mới</span>
            <strong className="font-mono text-[#1D4ED8]">{state.tradeIns.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between">
            <span>#43 Hồ sơ Đại sứ sinh viên</span>
            <strong className="font-mono text-[#1D4ED8]">{state.ambassadors.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between">
            <span>#16 Giỏ bỏ quên chờ nhắc</span>
            <strong className="font-mono text-amber-700">{state.abandonedCarts.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between">
            <span>#39 Hồ sơ Fit Profile</span>
            <strong className="font-mono text-emerald-700">{state.fitProfiles.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between">
            <span>#9 Đăng ký gói định kỳ</span>
            <strong className="font-mono text-emerald-700">{state.subscriptions.length}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
