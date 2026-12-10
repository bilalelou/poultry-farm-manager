'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import AppShell from '@/components/AppShell';
import { Card } from '@/components/ui';
import { ChatMessageBubble, type UiChatMessage } from '@/components/chatbot/ChatMessageBubble';
import type { ChatActionLink, ChatMetricBadge } from '@/lib/chatbot-engine';
import {
  Bot,
  Send,
  RefreshCw,
  Trash2,
  Sparkles,
  AlertCircle,
  Loader2,
} from 'lucide-react';

interface ChatOverview {
  today: string;
  currencySymbol: string;
  totalBirds: number;
  layingHens: number;
  currentEggsStock: number;
  yesterdayEggs: number | null;
  activeIncubatorBatches: number;
  dueVaccinations: number;
  feedStockKg: number;
  coopTreasury: number;
  deadlineRemainingDays: number | null;
}

interface ChatPostResponse {
  reply?: {
    text: string;
    metrics?: ChatMetricBadge[];
    links?: ChatActionLink[];
    suggestions?: string[];
  };
  engine?: string;
  error?: string;
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString('ar-MA', { hour: '2-digit', minute: '2-digit' });
}

function buildWelcomeMessage(overview: ChatOverview | null, prompts: string[]): UiChatMessage {
  const summaryLine = overview
    ? `القطيع الحالي: **${overview.totalBirds} طير** | البيض الجاهز للبيع: **${overview.currentEggsStock} بيضة** | صندوق التعاونية: **${overview.coopTreasury} ${overview.currencySymbol}**`
    : 'أنا جاهز للإجابة عن كل أسئلتك حول المزرعة والتعاونية.';

  return {
    id: 'welcome',
    role: 'assistant',
    text: [
      'مرحباً بك في **المساعد الذكي لمزرعة «دجاجتي»**! 🐔',
      'يمكنك سؤالي بالعربية أو الدارجة عن: إنتاج البيض، القطيع والتلقيحات، دفعات الفقاسة، مخزون الأعلاف، المصاريف والأرباح، الديون، أو وضعية التعاونية القانونية.',
      summaryLine,
    ].join('\n'),
    timestamp: formatNowTime(),
    suggestions: prompts.length > 0 ? prompts : [
      'أعطني ملخص الوضع العام للمزرعة اليوم',
      'كم لدينا من البيض الجاهز للبيع وما إنتاج البارحة؟',
      'هل هناك تلقيحات مستحقة أو متأخرة للقطيع؟',
      'ما وضعية التعاونية وعدّاد مهلة التسمية؟',
    ],
  };
}

export default function ChatbotPage() {
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingContext, setLoadingContext] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<ChatOverview | null>(null);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [engineLabel, setEngineLabel] = useState<string>('local-analytics');
  const bottomRef = useRef<HTMLDivElement>(null);

  const applyContextPayload = useCallback(
    (data: { overview?: ChatOverview; prompts?: string[]; engine?: string }) => {
      const nextOverview = data.overview ?? null;
      const nextPrompts = data.prompts || [];
      setOverview(nextOverview);
      setQuickPrompts(nextPrompts);
      setEngineLabel(data.engine || 'local-analytics');
      setMessages((prev) => (prev.length === 0 ? [buildWelcomeMessage(nextOverview, nextPrompts)] : prev));
    },
    []
  );

  const fetchChatContext = useCallback(async () => {
    const res = await fetch('/api/chat', { cache: 'no-store' });
    const data = (await res.json()) as {
      overview?: ChatOverview;
      prompts?: string[];
      engine?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'تعذر تحميل بيانات المساعد');
    }
    return data;
  }, []);

  const loadContext = useCallback(async () => {
    setLoadingContext(true);
    setError(null);
    try {
      const data = await fetchChatContext();
      applyContextPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الاتصال بالمساعد الذكي');
      setMessages((prev) => (prev.length === 0 ? [buildWelcomeMessage(null, [])] : prev));
    } finally {
      setLoadingContext(false);
    }
  }, [fetchChatContext, applyContextPayload]);

  useEffect(() => {
    let active = true;
    fetchChatContext()
      .then((data) => {
        if (active) applyContextPayload(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذر الاتصال بالمساعد الذكي');
        setMessages((prev) => (prev.length === 0 ? [buildWelcomeMessage(null, [])] : prev));
      })
      .finally(() => {
        if (active) setLoadingContext(false);
      });
    return () => {
      active = false;
    };
  }, [fetchChatContext, applyContextPayload]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function sendMessage(textToSend?: string) {
    const cleanText = (textToSend ?? input).trim();
    if (!cleanText || sending) return;

    setError(null);
    if (!textToSend) setInput('');

    const userMsg: UiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: cleanText,
      timestamp: formatNowTime(),
    };

    const historySnapshot = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: cleanText, history: historySnapshot }),
      });
      const data = (await res.json()) as ChatPostResponse;
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'حدث خطأ أثناء معالجة السؤال');
      }

      const assistantMsg: UiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply.text,
        timestamp: formatNowTime(),
        metrics: data.reply.metrics,
        links: data.reply.links,
        suggestions: data.reply.suggestions,
        engine: data.engine,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الحصول على رد من الخادم');
    } finally {
      setSending(false);
    }
  }

  function handleResetConversation() {
    setError(null);
    setMessages([buildWelcomeMessage(overview, quickPrompts)]);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto flex flex-col gap-4 h-[calc(100vh-8.5rem)]">
        {/* Header & Live Overview Strip */}
        <Card className="p-4 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-600 text-white flex items-center justify-center shadow-sm">
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-800 flex items-center gap-2">
                  <span>المساعد الذكي للمزرعة (Chatbot)</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                    <Sparkles className="w-3 h-3" />
                    {engineLabel === 'local-analytics' ? 'متصل ببيانات القاعدة الحية' : engineLabel}
                  </span>
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  اسأل عن الإنتاج، الفقاسة، التلقيحات، الأعلاف، المصاريف، والتعاونية لتحصل على إجابات فورية من أرقامك الفعلية
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadContext()}
                disabled={loadingContext || sending}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingContext ? 'animate-spin' : ''}`} />
                تحديث البيانات
              </button>
              <button
                type="button"
                onClick={handleResetConversation}
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                محادثة جديدة
              </button>
            </div>
          </div>

          {overview && (
            <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <div className="bg-slate-50 rounded-xl px-3 py-2">
                <span className="text-slate-500 block">القطيع</span>
                <span className="font-bold text-slate-800">{overview.totalBirds} طير</span>
              </div>
              <div className="bg-emerald-50/70 rounded-xl px-3 py-2">
                <span className="text-emerald-700 block">البيض الجاهز</span>
                <span className="font-bold text-emerald-900">{overview.currentEggsStock} بيضة</span>
              </div>
              <div className="bg-blue-50/70 rounded-xl px-3 py-2">
                <span className="text-blue-700 block">مخزون العلف</span>
                <span className="font-bold text-blue-900">{overview.feedStockKg} كغ</span>
              </div>
              <div className={`rounded-xl px-3 py-2 ${overview.dueVaccinations > 0 ? 'bg-amber-50' : 'bg-slate-50'}`}>
                <span className={overview.dueVaccinations > 0 ? 'text-amber-700 block' : 'text-slate-500 block'}>
                  تلقيحات مستحقة
                </span>
                <span className="font-bold text-slate-800">{overview.dueVaccinations}</span>
              </div>
              <div className="bg-slate-50 rounded-xl px-3 py-2 col-span-2 sm:col-span-1">
                <span className="text-slate-500 block">صندوق التعاونية</span>
                <span className="font-bold text-slate-800">
                  {overview.coopTreasury} {overview.currencySymbol}
                </span>
              </div>
            </div>
          )}
        </Card>

        {/* Messages Thread */}
        <Card className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-50/60">
          {messages.map((msg) => (
            <ChatMessageBubble
              key={msg.id}
              message={msg}
              disabled={sending}
              onSelectSuggestion={(prompt) => void sendMessage(prompt)}
            />
          ))}

          {sending && (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl rounded-tr-sm px-4 py-3 text-sm text-slate-500 inline-flex items-center gap-2 shadow-sm">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>جاري تحليل بيانات المزرعة...</span>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div ref={bottomRef} />
        </Card>

        {/* Composer */}
        <Card className="p-3 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-end gap-2.5"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="اكتب سؤالك هنا... (مثال: كم عدد البيض الجاهز للبيع؟ أو هل هناك تلقيحات متأخرة؟)"
              className="flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>إرسال</span>
            </button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
