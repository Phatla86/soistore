import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Bot, Headphones, MessageCircle, RefreshCw, Send, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

const GUEST_CHAT_KEY = 'soi_studio_chat_guest_id_v1';

function getOrCreateGuestRoomId(): string {
  try {
    const existing = localStorage.getItem(GUEST_CHAT_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) return existing;
    const generated = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem(GUEST_CHAT_KEY, generated);
    return generated;
  } catch {
    return `guest_${Date.now().toString(36)}`;
  }
}

interface BotMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  suggestHandoff?: boolean;
}

export function SupportChatWidget({
  hasMobileBuyBar = false,
  showBackToTop = false,
}: {
  hasMobileBuyBar?: boolean;
  showBackToTop?: boolean;
}) {
  const {
    user,
    profile,
    products,
    vouchers,
    shopInfo,
    wsConnected,
    chatMessages,
    joinChatRoom,
    sendChatMessage,
  } = useApp();
  const brandName = shopInfo.brandName || 'SỢI STORE';
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'bot' | 'staff'>('bot');
  const [draft, setDraft] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [botMessages, setBotMessages] = useState<BotMessage[]>([
    {
      id: 'welcome',
      role: 'bot',
      text: `Chào bạn! Mình là trợ lý AI 24/7 của ${brandName}. Bạn cần tư vấn chọn size, kiểm tra ưu đãi combo hay hỏi về giao hàng?`,
    },
  ]);
  const [botLoading, setBotLoading] = useState(false);
  const [scrollHidden, setScrollHidden] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth < 768 && window.scrollY <= 240 : false),
  );
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOpenChat = () => setOpen(true);
    window.addEventListener('soi:open-support-chat', onOpenChat);
    return () => window.removeEventListener('soi:open-support-chat', onOpenChat);
  }, []);

  useEffect(() => {
    const updateVisibility = () => {
      const currY = window.scrollY;
      const isDesktop = window.innerWidth >= 768;
      if (isDesktop || open || hasMobileBuyBar) {
        setScrollHidden(false);
      } else {
        setScrollHidden(currY <= 240);
      }
    };
    updateVisibility();
    window.addEventListener('scroll', updateVisibility, { passive: true });
    window.addEventListener('resize', updateVisibility, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateVisibility);
      window.removeEventListener('resize', updateVisibility);
    };
  }, [open, hasMobileBuyBar]);

  const roomId = useMemo(
    () => (user ? `cust_${user.uid}` : getOrCreateGuestRoomId()),
    [user],
  );
  const senderName = (profile?.displayName || user?.displayName || 'Khách hàng').slice(0, 60);

  useEffect(() => {
    if (open && mode === 'staff') {
      joinChatRoom(roomId, 'customer', senderName);
    }
  }, [open, mode, roomId, senderName, joinChatRoom, wsConnected]);

  const handleManualReconnect = () => {
    setReconnecting(true);
    window.dispatchEvent(new CustomEvent('soi:ws-reconnect'));
    window.setTimeout(() => {
      joinChatRoom(roomId, 'customer', senderName);
      setReconnecting(false);
    }, 1200);
  };

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, botMessages, mode, open]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');

    if (mode === 'staff') {
      sendChatMessage(roomId, text, 'customer', senderName);
      return;
    }

    const userEntry: BotMessage = { id: `u-${Date.now()}`, role: 'user', text };
    setBotMessages((prev) => [...prev, userEntry]);
    setBotLoading(true);
    try {
      const catalogSummary = products
        .slice(0, 12)
        .map((p) => `${p.name} (${p.fit}, ${p.price.toLocaleString('vi-VN')}đ)`)
        .join('; ');
      const voucherSummary = vouchers
        .filter((v) => v.active)
        .map((v) => `${v.code}: ${v.title}`)
        .join('; ');

      const resp = await fetch('/api/ai/support-bot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, catalogSummary, voucherSummary }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        suggestHandoff?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.reply) {
        setBotMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: 'bot',
            text: data.error || 'Trợ lý AI đang bận. Bạn có thể chuyển sang chat trực tiếp với nhân viên.',
            suggestHandoff: true,
          },
        ]);
      } else {
        setBotMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: 'bot',
            text: data.reply!,
            suggestHandoff: Boolean(data.suggestHandoff),
          },
        ]);
      }
    } catch {
      setBotMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          text: 'Chưa kết nối được trợ lý AI. Bạn có thể chuyển sang trò chuyện trực tiếp với nhân viên CSKH.',
          suggestHandoff: true,
        },
      ]);
    } finally {
      setBotLoading(false);
    }
  };

  const roomMessages = chatMessages.filter((m) => m.roomId === roomId);

  return (
    <div
      className={`fixed right-3 flex flex-col items-center gap-2 md:bottom-5 md:right-5 md:items-end ${
        open ? 'z-40' : 'z-30'
      } ${
        hasMobileBuyBar
          ? 'bottom-[calc(8.4rem+env(safe-area-inset-bottom,0px))]'
          : 'bottom-[calc(80px+env(safe-area-inset-bottom,0px))]'
      }`}
    >
      {!open && showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Quay về đầu trang"
          className="soi-toast-in inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E3DDD2] bg-[#FAF8F4]/95 text-[#141413] shadow-sm backdrop-blur-xs transition-colors hover:border-[#141413] hover:text-[#1D4ED8]"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {open ? (
        <section
          aria-label={`Hỗ trợ trực tuyến ${brandName}`}
          className="soi-modal-in flex h-[460px] w-[min(360px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white shadow-2xl"
        >
          <header className="bg-[#141413] px-4 py-3 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display text-base font-bold leading-tight">Hỗ trợ {brandName}</p>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/75">
                  <span>
                    {mode === 'bot'
                      ? 'Trợ lý AI 24/7'
                      : wsConnected
                        ? 'Nhân viên trực tuyến'
                        : 'Mất kết nối'}
                  </span>
                  {mode === 'staff' && !wsConnected && (
                    <button
                      type="button"
                      onClick={handleManualReconnect}
                      disabled={reconnecting}
                      className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold text-[#D9FF00] hover:bg-white/25 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-2.5 w-2.5 ${reconnecting ? 'animate-spin' : ''}`} aria-hidden="true" />
                      Thử kết nối lại
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng khung chat hỗ trợ"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-white/10 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setMode('bot')}
                className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md transition-colors ${
                  mode === 'bot' ? 'bg-white text-[#141413]' : 'text-white/80 hover:text-white'
                }`}
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                AI 24/7
              </button>
              <button
                type="button"
                onClick={() => setMode('staff')}
                className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md transition-colors ${
                  mode === 'staff' ? 'bg-white text-[#141413]' : 'text-white/80 hover:text-white'
                }`}
              >
                <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                Nhân viên
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#F7F7F5] p-3.5 text-xs">
            {mode === 'bot' ? (
              <>
                {botMessages.map((msg) => (
                  <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <span className="mb-0.5 text-[10px] font-medium text-[#52525B]">
                      {msg.role === 'user' ? 'Bạn' : 'AI SỢI'}
                    </span>
                    <div
                      className={`max-w-[88%] rounded-xl px-3.5 py-2 leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#1D4ED8] text-white'
                          : 'border border-[#E4E4E0] bg-white text-[#141413]'
                      }`}
                    >
                      {msg.text}
                      {msg.suggestHandoff && (
                        <button
                          type="button"
                          onClick={() => setMode('staff')}
                          className="mt-2 block text-[11px] font-semibold text-[#1D4ED8] underline underline-offset-2"
                        >
                          Chuyển sang chat với nhân viên CSKH →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {botLoading && (
                  <p className="text-[11px] text-[#52525B]">Trợ lý AI đang trả lời...</p>
                )}
              </>
            ) : roomMessages.length === 0 ? (
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-3.5 leading-relaxed text-[#52525B]">
                Chào {senderName}! Tin nhắn của bạn sẽ được gửi trực tiếp tới đội ngũ CSKH {brandName}
                {user ? ' và lưu lại lịch sử trong tài khoản.' : '.'}
              </div>
            ) : (
              roomMessages.map((msg) => {
                const mine = msg.senderRole === 'customer';
                return (
                  <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <span className="mb-0.5 text-[10px] font-medium text-[#52525B]">
                      {mine ? 'Bạn' : msg.senderName}
                    </span>
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2 leading-relaxed ${
                        mine
                          ? 'bg-[#1D4ED8] text-white'
                          : 'border border-[#E4E4E0] bg-white text-[#141413]'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-[#E4E4E0] bg-white p-2.5">
            <label htmlFor="support-chat-input" className="sr-only">Nhập tin nhắn hỗ trợ</label>
            <input
              id="support-chat-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={mode === 'bot' ? 'Hỏi về size, combo, voucher...' : 'Nhắn cho nhân viên CSKH...'}
              maxLength={500}
              className="h-10 flex-1 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || (mode === 'staff' ? !wsConnected : botLoading)}
              aria-label="Gửi tin nhắn"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1D4ED8] text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở chat hỗ trợ trực tuyến"
          className={`inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-full bg-[#141413]/95 text-xs font-semibold text-white shadow-md backdrop-blur-xs transition-all duration-300 hover:scale-[1.03] hover:bg-[#1D4ED8] sm:h-9 sm:w-auto sm:px-3.5 ${
            scrollHidden ? 'pointer-events-none translate-y-3 opacity-0 md:pointer-events-auto md:translate-y-0 md:opacity-100' : 'translate-y-0 opacity-100'
          }`}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Hỗ trợ</span>
        </button>
      )}
    </div>
  );
}
