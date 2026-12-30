import { useEffect, useState } from 'react';
import { BookOpen, Clock, X } from 'lucide-react';
import type { JournalArticle } from '../utils/features';
import { BodyPortal } from './BodyPortal';

interface JournalModalProps {
  open: boolean;
  articles: JournalArticle[];
  onClose: () => void;
}

export function JournalModal({ open, articles, onClose }: JournalModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selected = articles.find((a) => a.id === selectedId) || null;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Tạp chí SỢI STORE"
      onClick={onClose}
    >
      <div
        className="soi-modal-in max-h-[88dvh] w-full max-w-3xl overflow-auto rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-[#E4E4E0] pb-3">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1D4ED8]">
              <BookOpen className="h-3.5 w-3.5" />
              Tạp chí & Bảo quản vải
            </p>
            <h2 className="font-display text-xl font-bold text-[#141413]">
              {selected ? selected.title : 'Cẩm nang áo thun tối giản'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tạp chí"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4E4E0] text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {selected ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              ← Quay lại danh sách bài viết
            </button>
            <div className="flex items-center gap-3 text-xs text-[#52525B]">
              <span className="rounded-md bg-[#FAF8F4] px-2 py-0.5 font-semibold text-[#141413]">
                {selected.category}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {selected.readTimeMin} phút đọc
              </span>
              <span>{selected.publishedAt}</span>
            </div>
            {selected.coverImageUrl && (
              <img
                src={selected.coverImageUrl}
                alt={selected.title}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="block max-h-64 w-full rounded-xl object-cover"
              />
            )}
            <p className="whitespace-pre-line text-sm leading-7 text-[#141413]">{selected.content}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {articles.map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => setSelectedId(art.id)}
                className="flex flex-col rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-4 text-left transition-colors hover:border-[#1D4ED8]"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#52525B]">
                  <span className="font-semibold text-[#1D4ED8]">{art.category}</span>
                  <span>{art.readTimeMin} phút đọc</span>
                </div>
                <h3 className="mt-2 font-display text-sm font-bold leading-snug text-[#141413]">
                  {art.title}
                </h3>
                <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#52525B]">
                  {art.excerpt}
                </p>
                <span className="mt-auto pt-3 text-xs font-semibold text-[#141413]">Đọc bài →</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
    </BodyPortal>
  );
}
