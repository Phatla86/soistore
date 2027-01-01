import { useState } from 'react';
import { Check, Plus, Trash2, Wallet } from 'lucide-react';
import { useI18n } from '../../contexts/LanguageContext';
import { formatVND } from '../../utils/commerce';
import type { SuiteTabProps } from './types';

export function SuiteCommunityTab({
  state,
  onAddRecord,
  onPatchRecord,
  onDeleteRecord,
  onAdjustWallet,
}: SuiteTabProps) {
  const { tr } = useI18n();
  // Wallet adjust (#13)
  const [wKey, setWKey] = useState('');
  const [wName, setWName] = useState('');
  const [wAmount, setWAmount] = useState('50000');
  const [wReason, setWReason] = useState('');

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
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('#13 Ví khách hàng / Store Credit', '#13 Customer Wallets / Store Credit')} ({state.wallets.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input value={wKey} onChange={(e) => setWKey(e.target.value)} placeholder={tr('Email hoặc SĐT khách', 'Customer email or phone')} className="h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input value={wName} onChange={(e) => setWName(e.target.value)} placeholder={tr('Tên khách', 'Customer name')} className="h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input type="number" value={wAmount} onChange={(e) => setWAmount(e.target.value)} placeholder={tr('Số tiền (+/-)', 'Amount (+/-)')} className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input value={wReason} onChange={(e) => setWReason(e.target.value)} placeholder={tr('Lý do (VD: Hoàn tiền đổi trả)', 'Reason (e.g. Return refund)')} className="h-9 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!wKey.trim() || !Number(wAmount)) return;
              void onAdjustWallet({
                userKey: wKey.trim(),
                displayName: wName.trim() || wKey.trim(),
                amount: Number(wAmount),
                reason: wReason.trim() || tr('Hoàn tiền đổi trả vào ví', 'Return refund to store credit'),
              });
              setWKey('');
              setWName('');
            }}
            className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {tr('Cộng / Trừ số dư ví', 'Credit / Debit Wallet')}
          </button>
          <ul className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto dark:divide-zinc-800">
            {state.wallets.map((w) => (
              <li key={w.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{w.displayName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{w.userKey}</p>
                </div>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{formatVND(w.balance)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('#12 Khảo sát NPS / CSAT', '#12 NPS / CSAT Surveys')}
            </h3>
            <span className="font-mono text-xs font-bold text-[#1D4ED8] dark:text-blue-400">{tr('TB', 'Avg')}: {avgNps}/10</span>
          </div>
          {state.surveys.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tr('Chưa có khảo sát nào. Khách gửi từ mục Tài khoản.', 'No survey responses yet. Customers submit from Account.')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto dark:divide-zinc-800">
              {state.surveys.map((sv) => (
                <li key={sv.id} className="py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">{sv.customerName} {sv.orderCode ? `· ${sv.orderCode}` : ''}</span>
                    <span className={`font-mono font-bold ${sv.score >= 8 ? 'text-emerald-700 dark:text-emerald-400' : sv.score <= 5 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {sv.score}/10
                    </span>
                  </div>
                  {sv.comment && <p className="text-[11px] text-slate-600 dark:text-zinc-400">{sv.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* #11 UGC Gallery Moderation + #41 Community Polls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#11 Duyệt ảnh khách mặc thật / UGC', '#11 Customer Fit Photos / UGC Moderation')} ({state.ugcGallery.length})
          </h3>
          <ul className="divide-y divide-slate-100 text-xs max-h-56 overflow-y-auto dark:divide-zinc-800">
            {state.ugcGallery.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                    {u.authorName} · {u.productName} ({u.sizeWorn})
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                    {u.heightCm}cm/{u.weightKg}kg · {tr('Mã cảm ơn', 'Thank-you code')}: <span className="font-mono">{u.voucherCode}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onPatchRecord('ugcGallery', u.id, { approved: !u.approved })}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${
                      u.approved
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}
                  >
                    <Check className="h-3 w-3" /> {u.approved ? tr('Đã duyệt', 'Approved') : tr('Duyệt', 'Approve')}
                  </button>
                  <button type="button" onClick={() => void onDeleteRecord('ugcGallery', u.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa UGC', 'Delete UGC')}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#41 Bình chọn mẫu sắp sản xuất', '#41 Upcoming Drop Community Polls')}
          </h3>
          <input value={pollQ} onChange={(e) => setPollQ(e.target.value)} placeholder={tr('Câu hỏi bình chọn mới', 'New poll question')} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          <div className="flex gap-2">
            <input value={pollOpts} onChange={(e) => setPollOpts(e.target.value)} placeholder={tr('Các lựa chọn, cách nhau dấu phẩy', 'Options, comma-separated')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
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
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" /> {tr('Tạo', 'Create')}
            </button>
          </div>
          {state.polls.map((poll) => (
            <div key={poll.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs space-y-1.5 dark:border-zinc-700 dark:bg-zinc-800/60">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-900 dark:text-zinc-100">{poll.question}</p>
                <button type="button" onClick={() => void onDeleteRecord('polls', poll.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa bình chọn', 'Delete poll')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {poll.options.map((o) => (
                <div key={o.id} className="flex items-center justify-between text-[11px] text-slate-600 dark:text-zinc-300">
                  <span>{o.label}</span>
                  <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{o.votes} {tr('phiếu', 'votes')}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* #47 COA Serials + #45 BTS + #26 Backorders / #44 Trade-in / #43 Ambassadors / #16 Abandoned */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#47 Serial chính hãng COA', '#47 Authenticity COA Serials')}
          </h3>
          <input value={coaCode} onChange={(e) => setCoaCode(e.target.value.toUpperCase())} placeholder={tr('VD: SOI-LTD-0002', 'E.g. SOI-LTD-0002')} className="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          <div className="flex gap-2">
            <input value={coaProd} onChange={(e) => setCoaProd(e.target.value)} placeholder={tr('Tên phiên bản', 'Edition name')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <button
              type="button"
              onClick={() => {
                if (!coaCode.trim()) return;
                void onAddRecord('coaSerials', {
                  serialCode: coaCode.trim().toUpperCase(),
                  productName: coaProd.trim() || 'Limited Tee',
                  edition: 'Limited Edition',
                  issuedAt: new Date().toISOString(),
                  ownerName: tr('Chưa kích hoạt', 'Not Activated'),
                  verifiedCount: 0,
                });
                setCoaCode('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Cấp mã', 'Issue')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs max-h-36 overflow-y-auto dark:divide-zinc-800">
            {state.coaSerials.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-1.5">
                <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{c.serialCode}</span>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">{c.verifiedCount} {tr('lượt tra', 'lookups')}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#45 Bảng tin xưởng may (BTS)', '#45 Factory Behind-the-Scenes (BTS)')}
          </h3>
          <input value={btsTitle} onChange={(e) => setBtsTitle(e.target.value)} placeholder={tr('Tiêu đề bài cập nhật', 'Update title')} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          <textarea value={btsSummary} onChange={(e) => setBtsSummary(e.target.value)} rows={2} placeholder={tr('Mô tả ngắn công đoạn...', 'Short stage summary...')} className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          <button
            type="button"
            onClick={() => {
              if (!btsTitle.trim()) return;
              void onAddRecord('btsPosts', { title: btsTitle.trim(), stage: tr('Xưởng sản xuất', 'Production Floor'), summary: btsSummary.trim() });
              setBtsTitle('');
              setBtsSummary('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {tr('Đăng bản tin', 'Publish Post')}
          </button>
          <ul className="divide-y divide-slate-100 text-xs max-h-28 overflow-y-auto dark:divide-zinc-800">
            {state.btsPosts.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-1.5 gap-2">
                <span className="truncate font-medium text-slate-800 dark:text-zinc-200">{b.title}</span>
                <button type="button" onClick={() => void onDeleteRecord('btsPosts', b.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa BTS', 'Delete BTS post')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('Hàng chờ cộng đồng', 'Community Queues')}
          </h3>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between dark:bg-zinc-800/60">
            <span>{tr('#26 Giữ suất size hết / Túi mù', '#26 Out-of-stock / Mystery Box Backorders')}</span>
            <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{state.backorders.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between dark:bg-zinc-800/60">
            <span>{tr('#44 Yêu cầu Thu cũ đổi mới', '#44 Trade-In Requests')}</span>
            <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{state.tradeIns.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between dark:bg-zinc-800/60">
            <span>{tr('#43 Hồ sơ Đại sứ sinh viên', '#43 Student Ambassador Applications')}</span>
            <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{state.ambassadors.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between dark:bg-zinc-800/60">
            <span>{tr('#16 Giỏ bỏ quên chờ nhắc', '#16 Abandoned Carts Pending')}</span>
            <strong className="font-mono text-amber-700 dark:text-amber-400">{state.abandonedCarts.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between dark:bg-zinc-800/60">
            <span>{tr('#39 Hồ sơ Fit Profile', '#39 Fit Profiles')}</span>
            <strong className="font-mono text-emerald-700 dark:text-emerald-400">{state.fitProfiles.length}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5 flex justify-between dark:bg-zinc-800/60">
            <span>{tr('#9 Đăng ký gói định kỳ', '#9 Subscription Signups')}</span>
            <strong className="font-mono text-emerald-700 dark:text-emerald-400">{state.subscriptions.length}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
