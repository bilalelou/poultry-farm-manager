import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth-server';
import { buildFarmChatSnapshot } from '@/lib/chatbot-context';
import {
  generateFarmChatReply,
  getDefaultChatPrompts,
  type ChatHistoryTurn,
  type FarmChatSnapshot,
} from '@/lib/chatbot-engine';

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'يرجى كتابة سؤال أولاً').max(2000, 'الرسالة طويلة جداً'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .max(10)
    .optional(),
});

type LlmEngine = 'gemini' | 'openai' | 'local-analytics';

function detectConfiguredProvider(): LlmEngine {
  if (process.env.GEMINI_API_KEY?.trim()) return 'gemini';
  if (process.env.OPENAI_API_KEY?.trim()) return 'openai';
  return 'local-analytics';
}

function buildSystemInstruction(snapshot: FarmChatSnapshot): string {
  return [
    'أنت المساعد الذكي لمزرعة الدواجن والتعاونية الفلاحية "دجاجتي" (تعاونية مراعي الوادي).',
    'أجب دائماً باللغة العربية الواضحة (ويمكنك فهم الدارجة المغربية)، واعتمد حصرياً على الأرقام الحقيقية الموجودة في لقطة البيانات التالية دون اختلاق أي رقم.',
    'قدّم إجابات عملية مختصرة ومنظمة بنقاط واضحة.',
    `بيانات المزرعة الحية (${snapshot.today}): ${JSON.stringify(snapshot)}`,
  ].join('\n');
}

async function queryOptionalLlm(
  message: string,
  history: ChatHistoryTurn[],
  snapshot: FarmChatSnapshot
): Promise<{ text: string; engine: LlmEngine } | null> {
  const provider = detectConfiguredProvider();
  if (provider === 'local-analytics') return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    if (provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY!.trim();
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const contents = [
        ...history.slice(-6).map((h) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.content }],
        })),
        { role: 'user', parts: [{ text: message }] },
      ];
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: buildSystemInstruction(snapshot) }] },
          contents,
          generationConfig: { temperature: 0.3, maxOutputTokens: 900 },
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      return text ? { text, engine: 'gemini' } : null;
    }

    const openAiKey = process.env.OPENAI_API_KEY!.trim();
    const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openAiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 900,
        messages: [
          { role: 'system', content: buildSystemInstruction(snapshot) },
          ...history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
          { role: 'user', content: message },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json?.choices?.[0]?.message?.content?.trim();
    return text ? { text, engine: 'openai' } : null;
  } catch (llmErr) {
    console.warn('Optional LLM fallback to local analytics:', llmErr);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const snapshot = await buildFarmChatSnapshot();
    return NextResponse.json({
      engine: detectConfiguredProvider(),
      prompts: getDefaultChatPrompts(snapshot),
      overview: {
        today: snapshot.today,
        currencySymbol: snapshot.currencySymbol,
        totalBirds: snapshot.flock.totalBirds,
        layingHens: snapshot.flock.layingHens,
        currentEggsStock: snapshot.production.currentEggsStock,
        yesterdayEggs: snapshot.production.yesterdayEggs,
        activeIncubatorBatches: snapshot.incubator.activeCount,
        dueVaccinations: snapshot.vaccinations.dueCount,
        feedStockKg: snapshot.feed.currentStockKg,
        coopTreasury: snapshot.cooperative.treasuryBalance,
        deadlineRemainingDays: snapshot.cooperative.deadlineCountdown?.remainingDays ?? null,
      },
    });
  } catch (err) {
    console.error('Chat context GET error:', err);
    return NextResponse.json(
      { error: 'تعذر تحميل ملخص المساعد الذكي' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات الرسالة غير صالحة' },
      { status: 400 }
    );
  }

  try {
    const snapshot = await buildFarmChatSnapshot();
    const localReply = generateFarmChatReply(parsed.data.message, snapshot);

    let finalText = localReply.text;
    let usedEngine: LlmEngine = 'local-analytics';

    const llmRes = await queryOptionalLlm(
      parsed.data.message,
      parsed.data.history || [],
      snapshot
    );
    if (llmRes) {
      finalText = llmRes.text;
      usedEngine = llmRes.engine;
    }

    return NextResponse.json({
      reply: {
        ...localReply,
        text: finalText,
      },
      engine: usedEngine,
      generatedAt: snapshot.generatedAt,
    });
  } catch (err) {
    console.error('Chat POST error:', err);
    return NextResponse.json(
      { error: 'تعذر معالجة رسالتك حالياً، حاول مجدداً' },
      { status: 500 }
    );
  }
}
