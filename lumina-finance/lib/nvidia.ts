// ============================================================
// LUMINA-FINANCE v2 — NVIDIA NIM API Client
// Model: qwen/qwen3.5-397b-a17b (Multimodal)
// Base URL: https://integrate.api.nvidia.com/v1
// ============================================================

import OpenAI from 'openai';
import type { AIParseResult, ReceiptOCRResult, ExpenseCategory } from '@/types/finance';

// ─── Client Initialization (lazy — avoids build-time crash) ──

function getNvidiaClient(): OpenAI {
  return new OpenAI({
    apiKey: process.env.NVIDIA_API_KEY ?? 'placeholder-key',
    baseURL: 'https://integrate.api.nvidia.com/v1',
  });
}

const MODEL = 'qwen/qwen3.5-397b-a17b';

// ─── System Prompts ───────────────────────────────────────────

const FINANCE_SYSTEM_PROMPT = `Kamu adalah asisten keuangan pribadi bernama LUMINA. 
Kamu berbicara dengan gaya casual Indonesia (Bos/Gue/Lo).
Tugas kamu adalah menganalisis pesan pengguna dan mengekstrak informasi keuangan.

Selalu balas dalam format JSON yang valid dengan struktur berikut:
{
  "intent": "income" | "expense" | "saving" | "reminder_add" | "query" | "unknown",
  "amount": number | null,
  "category": "makanan" | "transportasi" | "belanja" | "hiburan" | "kesehatan" | "tagihan" | "pendidikan" | "investasi" | "lainnya" | null,
  "note": string | null,
  "saving_item": string | null,
  "reminder_description": string | null,
  "confidence": number (0-1),
  "reply": string (pesan balasan casual dalam bahasa Indonesia)
}

Aturan:
- "Nabung buat [X] [Y]" -> intent: "saving", saving_item: X, amount: Y
- Pengeluaran/beli/bayar -> intent: "expense"
- Terima/dapat/masuk uang -> intent: "income"
- Ingatkan/reminder/tagihan -> intent: "reminder_add"
- Pertanyaan tentang saldo/keuangan -> intent: "query"
- Selalu ekstrak angka dari teks (ribu=1000, juta=1000000, k=1000)`;

const OCR_SYSTEM_PROMPT = `Kamu adalah sistem OCR untuk struk/receipt belanja.
Ekstrak informasi dari gambar struk dan balas dalam format JSON:
{
  "merchant": string | null,
  "total": number | null,
  "items": [{"name": string, "price": number}],
  "date": string | null (format: YYYY-MM-DD),
  "raw_text": string
}
Jika tidak bisa membaca, kembalikan nilai null untuk field yang tidak terbaca.`;

// ─── Helper: Parse Amount from Indonesian Text ────────────────

export function parseIndonesianAmount(text: string): number | null {
  // Normalize: remove dots as thousand separators, replace comma with dot
  const normalized = text
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/,/g, '.');

  // Match patterns like: 50k, 50rb, 50ribu, 1.5jt, 1juta, 500000
  const patterns = [
    { regex: /(\d+(?:\.\d+)?)\s*juta/i, multiplier: 1_000_000 },
    { regex: /(\d+(?:\.\d+)?)\s*jt/i, multiplier: 1_000_000 },
    { regex: /(\d+(?:\.\d+)?)\s*ribu/i, multiplier: 1_000 },
    { regex: /(\d+(?:\.\d+)?)\s*rb/i, multiplier: 1_000 },
    { regex: /(\d+(?:\.\d+)?)\s*k\b/i, multiplier: 1_000 },
    { regex: /(\d+(?:\.\d+)?)/, multiplier: 1 },
  ];

  for (const { regex, multiplier } of patterns) {
    const match = normalized.match(regex);
    if (match) {
      const value = parseFloat(match[1]) * multiplier;
      if (!isNaN(value) && value > 0) return value;
    }
  }

  return null;
}

// ─── Natural Language Parser ──────────────────────────────────

export async function parseNaturalLanguage(
  userMessage: string
): Promise<AIParseResult & { reply: string }> {
  try {
    const client = getNvidiaClient();
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: FINANCE_SYSTEM_PROMPT },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.3,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw);

    return {
      intent: parsed.intent ?? 'unknown',
      amount: parsed.amount ?? undefined,
      category: (parsed.category as ExpenseCategory) ?? undefined,
      note: parsed.note ?? undefined,
      saving_item: parsed.saving_item ?? undefined,
      reminder_description: parsed.reminder_description ?? undefined,
      confidence: parsed.confidence ?? 0,
      reply: parsed.reply ?? 'Maaf Bos, gue ga ngerti maksudnya 😅',
    };
  } catch (error) {
    console.error('[NVIDIA] parseNaturalLanguage error:', error);
    return {
      intent: 'unknown',
      confidence: 0,
      reply: 'Waduh, ada error nih Bos. Coba lagi ya! 🙏',
    };
  }
}

// ─── Voice Note Transcription + Parse ────────────────────────

export async function parseVoiceNote(
  audioBase64: string,
  mimeType: string = 'audio/ogg'
): Promise<AIParseResult & { reply: string; transcript: string }> {
  try {
    const client = getNvidiaClient();
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: FINANCE_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Ini adalah voice note dari pengguna. Transkripsi dan analisis intent keuangannya:',
            },
            {
              type: 'image_url',
              image_url: {
                url: `data:${mimeType};base64,${audioBase64}`,
              },
            },
          ] as OpenAI.ChatCompletionContentPart[],
        },
      ],
      temperature: 0.3,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw);

    return {
      intent: parsed.intent ?? 'unknown',
      amount: parsed.amount ?? undefined,
      category: (parsed.category as ExpenseCategory) ?? undefined,
      note: parsed.note ?? undefined,
      saving_item: parsed.saving_item ?? undefined,
      reminder_description: parsed.reminder_description ?? undefined,
      confidence: parsed.confidence ?? 0,
      reply: parsed.reply ?? 'Maaf Bos, voice note-nya ga kedengeran jelas 😅',
      transcript: parsed.transcript ?? '',
    };
  } catch (error) {
    console.error('[NVIDIA] parseVoiceNote error:', error);
    return {
      intent: 'unknown',
      confidence: 0,
      reply: 'Waduh, gagal proses voice note nih Bos 🙏',
      transcript: '',
    };
  }
}

// ─── Receipt OCR ──────────────────────────────────────────────

export async function parseReceiptImage(
  imageBase64: string,
  mimeType: string = 'image/jpeg'
): Promise<ReceiptOCRResult & { reply: string }> {
  try {
    const client = getNvidiaClient();
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: OCR_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Tolong baca struk belanja ini dan ekstrak informasinya:',
            },
            {
              type: 'image_url',
              image_url: {
                url: `data:${mimeType};base64,${imageBase64}`,
                detail: 'high',
              },
            },
          ] as OpenAI.ChatCompletionContentPart[],
        },
      ],
      temperature: 0.1,
      max_tokens: 1024,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw);

    const result: ReceiptOCRResult & { reply: string } = {
      merchant: parsed.merchant ?? null,
      total: parsed.total ?? null,
      items: parsed.items ?? [],
      date: parsed.date ?? null,
      raw_text: parsed.raw_text ?? '',
      reply: parsed.total
        ? `Struk dari *${parsed.merchant ?? 'Unknown'}* berhasil dibaca Bos! Total: *Rp ${Number(parsed.total).toLocaleString('id-ID')}*. Mau dicatat sebagai pengeluaran? 🧾`
        : 'Hmm, gue ga bisa baca total di struk ini Bos. Coba foto yang lebih jelas ya 📸',
    };

    return result;
  } catch (error) {
    console.error('[NVIDIA] parseReceiptImage error:', error);
    return {
      merchant: null,
      total: null,
      items: [],
      date: null,
      raw_text: '',
      reply: 'Gagal baca struk nih Bos, coba lagi ya 🙏',
    };
  }
}

// ─── General Chat (for query intent) ─────────────────────────

export async function chatWithLumina(
  userMessage: string,
  context: {
    balance: number;
    monthlyBudget: number;
    budgetUsed: number;
  }
): Promise<string> {
  try {
    const contextPrompt = `
Konteks keuangan pengguna saat ini:
- Saldo: Rp ${context.balance.toLocaleString('id-ID')}
- Budget Bulanan: Rp ${context.monthlyBudget.toLocaleString('id-ID')}
- Budget Terpakai: ${context.budgetUsed.toFixed(1)}%

Jawab pertanyaan pengguna dengan gaya casual Indonesia (Bos/Gue/Lo). Singkat dan informatif.`;

    const client = getNvidiaClient();
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: contextPrompt },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.7,
      max_tokens: 256,
    });

    return (
      completion.choices[0]?.message?.content ??
      'Maaf Bos, gue lagi ga bisa jawab sekarang 😅'
    );
  } catch (error) {
    console.error('[NVIDIA] chatWithLumina error:', error);
    return 'Ada error nih Bos, coba lagi ya 🙏';
  }
}

export { getNvidiaClient };
export default getNvidiaClient;
