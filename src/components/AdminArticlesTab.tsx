import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  Calendar,
  Clock,
  Sparkles,
  ExternalLink,
  Eye,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { JournalArticle } from '../utils/features';

interface AdminArticlesTabProps {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function AdminArticlesTab({ notify }: AdminArticlesTabProps) {
  const { getAdminAuthHeaders } = useApp();
  const [articles, setArticles] = useState<JournalArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form states
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Xu hướng thời trang');
  const [readTimeMin, setReadTimeMin] = useState('3');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');

  const fetchArticles = async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/admin', { headers });
      if (resp.ok) {
        const data = await resp.json();
        setArticles(Array.isArray(data.articles) ? data.articles : []);
      }
    } catch {
      notify('Không thể tải danh sách bài viết.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchArticles();
  }, [getAdminAuthHeaders]);

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      notify('Vui lòng nhập tiêu đề và nội dung bài viết.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: title.trim(),
          category: category.trim(),
          readTimeMin: Number(readTimeMin) || 3,
          coverImageUrl: coverImageUrl.trim() || 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=800',
          excerpt: excerpt.trim() || title.trim(),
          content: content.trim(),
        }),
      });
      if (resp.ok) {
        notify('Đã đăng bài viết mới thành công!', 'success');
        setShowModal(false);
        setTitle('');
        setCoverImageUrl('');
        setExcerpt('');
        setContent('');
        await fetchArticles();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể đăng bài viết.', 'error');
      }
    } catch {
      notify('Lỗi kết nối máy chủ khi đăng bài.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/articles/${id}`, {
        method: 'DELETE',
        headers,
      });
      if (resp.ok) {
        notify('Đã xóa bài viết.', 'info');
        await fetchArticles();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể xóa bài viết.', 'error');
      }
    } catch {
      notify('Lỗi khi xóa bài viết.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-[#1D4ED8]" />
            Quản lý Bài viết & Tạp chí (Blog / Journal)
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Dành cho Quản lý & Chủ shop · Đăng bài viết phong cách, cẩm nang phối đồ và tin tức thời trang
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
        >
          <Plus className="h-4 w-4" />
          Đăng bài viết mới
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {articles.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400">
            Chưa có bài viết nào được đăng. Bấm "Đăng bài viết mới" để tạo bài đầu tiên.
          </div>
        ) : (
          articles.map((art) => (
            <div
              key={art.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              <img
                src={art.coverImageUrl || 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=800'}
                alt={art.title}
                className="h-44 w-full object-cover bg-slate-100"
              />
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-[#1D4ED8]">
                    {art.category}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {art.readTimeMin} phút đọc
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-slate-900 line-clamp-2">{art.title}</h3>
                <p className="mt-1 text-xs text-slate-600 line-clamp-2 flex-1">{art.excerpt}</p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                  <span>
                    {Number.isFinite(Date.parse(art.publishedAt))
                      ? new Date(art.publishedAt).toLocaleDateString('vi-VN')
                      : 'Vừa đăng'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteArticle(art.id)}
                    className="text-rose-600 hover:text-rose-700 font-semibold"
                  >
                    Xóa bài
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Đăng bài viết mới</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateArticle} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tiêu đề bài viết *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ví dụ: Bí quyết phối đồ cùng áo thun Oversize tôn dáng"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Chuyên mục</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Xu hướng thời trang">Xu hướng thời trang</option>
                    <option value="Phối đồ & Tips">Phối đồ & Tips</option>
                    <option value="Chất liệu & Bảo quản">Chất liệu & Bảo quản</option>
                    <option value="Câu chuyện thương hiệu">Câu chuyện thương hiệu</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Thời gian đọc (phút)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={readTimeMin}
                    onChange={(e) => setReadTimeMin(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Đường dẫn ảnh bìa (Cover URL)</label>
                <input
                  type="url"
                  value={coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Đoạn tóm tắt (Excerpt)</label>
                <textarea
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Tóm tắt ngắn 1-2 câu về bài viết..."
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nội dung bài viết *</label>
                <textarea
                  required
                  rows={6}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Nội dung chi tiết bài viết..."
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 rounded-lg border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-lg bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {saving ? 'Đang lưu...' : 'Xuất bản bài viết'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
