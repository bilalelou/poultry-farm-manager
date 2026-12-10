'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Bot, User, Copy, Check, ArrowUpLeft, Sparkles } from 'lucide-react';
import type { ChatActionLink, ChatMetricBadge } from '@/lib/chatbot-engine';
import { cn } from '@/lib/utils';

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  metrics?: ChatMetricBadge[];
  links?: ChatActionLink[];
  suggestions?: string[];
  engine?: string;
}

const METRIC_TONE_STYLES: Record<NonNullable<ChatMetricBadge['tone']>, string> = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

/**
 * تحويل آمن للنص مع إبراز النصوص العريضة (**...**) دون أي حقن HTML
 */
function renderSafeFormattedLines(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={lineIdx} className={cn('leading-relaxed', lineIdx > 0 && 'mt-1.5', !line.trim() && 'h-2')}>
        {parts.map((part, partIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={partIdx} className="font-bold text-slate-900">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={partIdx}>{part}</React.Fragment>;
        })}
      </p>
    );
  });
}

interface ChatMessageBubbleProps {
  message: UiChatMessage;
  onSelectSuggestion: (prompt: string) => void;
  disabled?: boolean;
}

export function ChatMessageBubble({
  message,
  onSelectSuggestion,
  disabled = false,
}: ChatMessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.warn('Clipboard copy failed:', err);
    }
  }

  return (
    <div className={cn('flex gap-3 items-start', isUser ? 'flex-row-reverse' : 'flex-row')}>
      <div
        className={cn(
          'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm',
          isUser ? 'bg-blue-600 text-white' : 'bg-emerald-600 text-white'
        )}
      >
        {isUser ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
      </div>

      <div className={cn('max-w-3xl space-y-2.5', isUser ? 'items-end text-right' : 'flex-1')}>
        <div
          className={cn(
            'rounded-2xl px-4 py-3 text-sm shadow-sm border',
            isUser
              ? 'bg-blue-600 text-white border-blue-600 rounded-tl-sm'
              : 'bg-white text-slate-700 border-slate-200 rounded-tr-sm'
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>
          ) : (
            <div className="space-y-0.5">{renderSafeFormattedLines(message.text)}</div>
          )}

          {!isUser && message.metrics && message.metrics.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {message.metrics.map((m, idx) => (
                <div
                  key={`${m.label}-${idx}`}
                  className={cn(
                    'rounded-xl border px-2.5 py-2 text-center',
                    METRIC_TONE_STYLES[m.tone || 'slate']
                  )}
                >
                  <p className="text-[11px] opacity-80 truncate">{m.label}</p>
                  <p className="text-xs sm:text-sm font-bold mt-0.5 truncate">{m.value}</p>
                </div>
              ))}
            </div>
          )}

          {!isUser && message.links && message.links.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-2">
              {message.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  <span>{link.label}</span>
                  <ArrowUpLeft className="w-3.5 h-3.5" />
                </Link>
              ))}
            </div>
          )}

          <div
            className={cn(
              'mt-2 flex items-center justify-between gap-3 text-[11px]',
              isUser ? 'text-blue-100' : 'text-slate-400'
            )}
          >
            <span>{message.timestamp}</span>
            {!isUser && (
              <div className="flex items-center gap-2">
                {message.engine && (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                    <Sparkles className="w-2.5 h-2.5" />
                    {message.engine === 'local-analytics' ? 'تحليل مباشر من القاعدة' : message.engine}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-700 transition-colors"
                  title="نسخ الرد"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {!isUser && message.suggestions && message.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {message.suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={disabled}
                onClick={() => onSelectSuggestion(suggestion)}
                className="text-xs px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 transition-colors disabled:opacity-50"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
