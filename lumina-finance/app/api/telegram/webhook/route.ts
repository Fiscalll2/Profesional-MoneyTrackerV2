// ============================================================
// LUMINA-FINANCE v2 — Telegram Webhook Handler
// Hybrid Router: Regex (fast) + AI (NVIDIA NIM)
// Timezone: Asia/Makassar (WITA / UTC+8)
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import type { TelegramUpdate, TelegramMessage } from '@/types/finance';
import {
  getOrCreateProfile,
  adjustBalance,
  createTransaction,
  getLastTransaction,
  deleteTransaction,
  getUnpaidReminders,
  getAllReminders,
  createReminder,
  markReminderPaid,
  getSavingGoals,
  createSavingGoal,
  updateSavingGoalAmount,
  checkAndFireBudgetAlert,
  resetAllUserData,
  uploadReceipt,
  formatRupiah,
  formatWITA,
} from '@/lib/supabase';
import {
  parseNaturalLanguage,
  parseVoiceNote,
  parseReceiptImage,
  parseIndonesianAmount,
} from '@/lib/nvidia';

// ─── Telegram Bot API Helper ──────────────────────────────────

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function sendMessage(
  chatId: number,
  text: string,
  parseMode: 'Markdown' | 'HTML' = 'Markdown'
): Promise<void> {
  try {
    await fetch(`${TELEGRAM_API}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      }),
    });
  } catch (err) {
    console.error('[Telegram] sendMessage error:', err);
  }
}

async function getTelegramFileUrl(fileId: string): Promise<string | null> {
  try {
    const res = await fetch(`${TELEGRAM_API}/getFile?file_id=${fileId}`);
    const data = await res.json();
    if (!data.ok) return null;
    return `https://api.telegram.org/file/bot${BOT_TOKEN}/${data.result.file_path}`;
  } catch {
    return null;
  }
}

async function downloadFileAsBase64(
  url: string
): Promise<{ base64: string; buffer: Buffer } | null> {
  try {
    const res = await fetch(url);
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    return { base64: buffer.toString('base64'), buffer };
  } catch {
    return null;
  }
}

// ─── Pending Reset Confirmation Store (in-memory, per chat) ──

const pendingResetConfirmations = new Map<number, number>(); // chatId -> timestamp

// ─── Regex Patterns ───────────────────────────────────────────

const REGEX = {
  income: /^masukkan\s+(.+)/i,
  expense: /^pengeluaran\s+(.+)/i,
  lunas: /^lunas$/i,
  undo: /^(undo|batal)$/i,
  reminder: /^reminder$/i,
  reset: /^reset$/i,
  resetConfirm: /^YA,\s*SAYA\s*YAKIN$/,
  savingNabung: /^nabung\s+buat\s+(.+?)\s+([\d.,]+(?:\s*(?:ribu|rb|juta|jt|k))?)/i,
};

// ─── Budget Alert Notification ────────────────────────────────

async function sendBudgetAlertIfNeeded(
  userId: string,
  chatId: number
): Promise<void> {
  try {
    const milestone = await checkAndFireBudgetAlert(userId);
    if (!milestone) return;

    const messages: Record<string, string> = {
      '80': `⚠️ *PERINGATAN BUDGET*\n\nBos, lo udah pakai *80%* dari budget bulanan lo!\nSaatnya mulai hemat ya 🙏`,
      '90': `🚨 *ALERT BUDGET KRITIS*\n\nAduh Bos, budget lo tinggal *10%* lagi!\nHati-hati pengeluarannya ya 😰`,
      '100': `🔴 *BUDGET HABIS!*\n\nBos, budget bulanan lo udah *HABIS* 100%!\nGue saranin stop pengeluaran dulu ya 🛑`,
    };

    await sendMessage(chatId, messages[milestone] ?? '');
  } catch (err) {
    console.error('[Alert] sendBudgetAlertIfNeeded error:', err);
  }
}

// ─── Handler: Income ──────────────────────────────────────────

async function handleIncome(
  userId: string,
  chatId: number,
  amountText: string,
  updateId: number,
  note?: string
): Promise<void> {
  const amount = parseIndonesianAmount(amountText);
  if (!amount || amount <= 0) {
    await sendMessage(chatId, '❌ Bos, jumlahnya ga valid nih. Contoh: `Masukkan 500000` atau `Masukkan 500rb`');
    return;
  }

  try {
    const newBalance = await adjustBalance(userId, amount);
    await createTransaction({
      user_id: userId,
      amount,
      type: 'income',
      category: null,
      note: note ?? null,
      receipt_url: null,
      telegram_update_id: updateId,
    });

    await sendMessage(
      chatId,
      `✅ *Income Masuk!*\n\n💰 +${formatRupiah(amount)}\n💳 Saldo: *${formatRupiah(newBalance)}*\n\n_Mantap Bos, terus semangat cari cuan!_ 🚀`
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'DUPLICATE_UPDATE_ID') return;
    console.error('[Handler] handleIncome error:', err);
    await sendMessage(chatId, '❌ Gagal catat income nih Bos, coba lagi ya 🙏');
  }
}

// ─── Handler: Expense ─────────────────────────────────────────

async function handleExpense(
  userId: string,
  chatId: number,
  amountText: string,
  updateId: number,
  category?: string,
  note?: string
): Promise<void> {
  const amount = parseIndonesianAmount(amountText);
  if (!amount || amount <= 0) {
    await sendMessage(chatId, '❌ Bos, jumlahnya ga valid nih. Contoh: `Pengeluaran 50000` atau `Pengeluaran 50rb`');
    return;
  }

  try {
    const newBalance = await adjustBalance(userId, -amount);
    await createTransaction({
      user_id: userId,
      amount,
      type: 'expense',
      category: (category as import('@/types/finance').ExpenseCategory) ?? 'lainnya',
      note: note ?? null,
      receipt_url: null,
      telegram_update_id: updateId,
    });

    await sendMessage(
      chatId,
      `📤 *Pengeluaran Dicatat!*\n\n💸 -${formatRupiah(amount)}\n💳 Saldo: *${formatRupiah(newBalance)}*\n${category ? `🏷️ Kategori: ${category}` : ''}\n\n_Catat terus ya Bos biar keuangan lo terkontrol!_ 📊`
    );

    // Check budget alerts after expense
    await sendBudgetAlertIfNeeded(userId, chatId);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'DUPLICATE_UPDATE_ID') return;
    if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
      await sendMessage(chatId, '❌ *Saldo Tidak Mencukupi*\n\nBos, saldo lo ga cukup buat pengeluaran ini! 😅');
      return;
    }
    console.error('[Handler] handleExpense error:', err);
    await sendMessage(chatId, '❌ Gagal catat pengeluaran nih Bos, coba lagi ya 🙏');
  }
}

// ─── Handler: Lunas (Sequential Settle) ──────────────────────

async function handleLunas(userId: string, chatId: number): Promise<void> {
  try {
    const unpaidReminders = await getUnpaidReminders(userId);

    if (unpaidReminders.length === 0) {
      await sendMessage(chatId, '🎉 *Yeay!* Ga ada tagihan yang belum dibayar Bos! Lo bebas hutang! 🥳');
      return;
    }

    const profile = await getOrCreateProfile(userId);
    let currentBalance = profile.global_balance;
    const settled: typeof unpaidReminders = [];
    const skipped: typeof unpaidReminders = [];

    // FIFO: Loop through reminders, settle if balance sufficient
    for (const reminder of unpaidReminders) {
      if (currentBalance >= reminder.amount) {
        currentBalance -= reminder.amount;
        settled.push(reminder);
      } else {
        skipped.push(reminder);
      }
    }

    if (settled.length === 0) {
      await sendMessage(
        chatId,
        `❌ *Saldo Tidak Mencukupi*\n\nBos, saldo lo (${formatRupiah(currentBalance)}) ga cukup buat bayar tagihan pertama (${formatRupiah(unpaidReminders[0].amount)}) 😅`
      );
      return;
    }

    // Apply settlements
    for (const reminder of settled) {
      await markReminderPaid(reminder.id);
      await adjustBalance(userId, -reminder.amount);
      await createTransaction({
        user_id: userId,
        amount: reminder.amount,
        type: 'expense',
        category: 'tagihan',
        note: `Lunas: ${reminder.description}`,
        receipt_url: null,
        telegram_update_id: null,
      });
    }

    const finalProfile = await getOrCreateProfile(userId);
    const settledList = settled
      .map((r) => `✅ ${r.description} — ${formatRupiah(r.amount)}`)
      .join('\n');
    const skippedList =
      skipped.length > 0
        ? '\n\n⏭️ *Dilewati (saldo kurang):*\n' +
          skipped.map((r) => `❌ ${r.description} — ${formatRupiah(r.amount)}`).join('\n')
        : '';

    await sendMessage(
      chatId,
      `💳 *Tagihan Dilunasi!*\n\n${settledList}${skippedList}\n\n💰 Saldo Akhir: *${formatRupiah(finalProfile.global_balance)}*`
    );

    await sendBudgetAlertIfNeeded(userId, chatId);
  } catch (err) {
    console.error('[Handler] handleLunas error:', err);
    await sendMessage(chatId, '❌ Gagal proses pelunasan nih Bos 🙏');
  }
}

// ─── Handler: Undo ────────────────────────────────────────────

async function handleUndo(userId: string, chatId: number): Promise<void> {
  try {
    const lastTx = await getLastTransaction(userId);

    if (!lastTx) {
      await sendMessage(chatId, '🤷 Ga ada transaksi yang bisa di-undo Bos!');
      return;
    }

    // Reverse the balance effect
    const delta =
      lastTx.type === 'income' ? -lastTx.amount : lastTx.amount;

    await adjustBalance(userId, delta);
    await deleteTransaction(lastTx.id);

    const profile = await getOrCreateProfile(userId);
    const typeLabel =
      lastTx.type === 'income'
        ? '💰 Income'
        : lastTx.type === 'expense'
        ? '💸 Pengeluaran'
        : '🏦 Tabungan';

    await sendMessage(
      chatId,
      `↩️ *Undo Berhasil!*\n\n${typeLabel}: ${formatRupiah(lastTx.amount)} dibatalkan\n💳 Saldo: *${formatRupiah(profile.global_balance)}*\n\n_Transaksi terakhir udah dihapus Bos!_ ✅`
    );
  } catch (err) {
    console.error('[Handler] handleUndo error:', err);
    await sendMessage(chatId, '❌ Gagal undo transaksi nih Bos 🙏');
  }
}

// ─── Handler: Reminder List ───────────────────────────────────

async function handleReminderList(userId: string, chatId: number): Promise<void> {
  try {
    const reminders = await getAllReminders(userId);
    const unpaid = reminders.filter((r) => !r.is_paid);

    if (unpaid.length === 0) {
      await sendMessage(chatId, '🎉 Ga ada tagihan yang belum dibayar Bos! Mantap! 🥳');
      return;
    }

    const totalTagihan = unpaid.reduce((sum, r) => sum + r.amount, 0);
    const list = unpaid
      .map((r, i) => `${i + 1}. ${r.description}\n   💸 ${formatRupiah(r.amount)}`)
      .join('\n\n');

    await sendMessage(
      chatId,
      `📋 *Daftar Tagihan Belum Lunas*\n\n${list}\n\n━━━━━━━━━━━━━━━\n💰 *Total Tagihan: ${formatRupiah(totalTagihan)}*\n\nKetik \`lunas\` buat bayar semua yang bisa dibayar ya Bos! 💳`
    );
  } catch (err) {
    console.error('[Handler] handleReminderList error:', err);
    await sendMessage(chatId, '❌ Gagal ambil daftar reminder nih Bos 🙏');
  }
}

// ─── Handler: Reset ───────────────────────────────────────────

async function handleReset(userId: string, chatId: number): Promise<void> {
  // Set pending confirmation with 60s timeout
  pendingResetConfirmations.set(chatId, Date.now());

  await sendMessage(
    chatId,
    `⚠️ *PERINGATAN KERAS!*\n\nBos, lo mau hapus *SEMUA DATA* keuangan lo?\n\nIni termasuk:\n• Semua transaksi\n• Semua reminder\n• Semua target tabungan\n• Saldo akan direset ke 0\n\n*Ini ga bisa di-undo!*\n\nKetik tepat: \`YA, SAYA YAKIN\` untuk konfirmasi\n_(Berlaku 60 detik)_`
  );
}

async function handleResetConfirm(userId: string, chatId: number): Promise<void> {
  const pendingTime = pendingResetConfirmations.get(chatId);

  if (!pendingTime || Date.now() - pendingTime > 60_000) {
    pendingResetConfirmations.delete(chatId);
    await sendMessage(chatId, '⏰ Konfirmasi reset sudah kadaluarsa Bos. Ketik `reset` lagi kalau mau.');
    return;
  }

  pendingResetConfirmations.delete(chatId);

  try {
    await resetAllUserData(userId);
    await sendMessage(
      chatId,
      `🗑️ *Reset Berhasil!*\n\nSemua data keuangan lo udah dihapus Bos.\nSaldo: *Rp 0*\n\nMulai fresh start ya! 💪`
    );
  } catch (err) {
    console.error('[Handler] handleResetConfirm error:', err);
    await sendMessage(chatId, '❌ Gagal reset data nih Bos 🙏');
  }
}

// ─── Handler: Saving (Nabung) ─────────────────────────────────

async function handleSaving(
  userId: string,
  chatId: number,
  itemName: string,
  amountText: string,
  updateId: number
): Promise<void> {
  const amount = parseIndonesianAmount(amountText);
  if (!amount || amount <= 0) {
    await sendMessage(chatId, '❌ Bos, jumlah tabungannya ga valid nih 😅');
    return;
  }

  try {
    // Check if saving goal exists for this item
    const goals = await getSavingGoals(userId);
    const existingGoal = goals.find(
      (g) => g.item_name.toLowerCase() === itemName.toLowerCase()
    );

    // Check balance
    const profile = await getOrCreateProfile(userId);
    if (profile.global_balance < amount) {
      await sendMessage(chatId, `❌ *Saldo Tidak Mencukupi*\n\nBos, saldo lo (${formatRupiah(profile.global_balance)}) ga cukup buat nabung ${formatRupiah(amount)} 😅`);
      return;
    }

    // Deduct from balance
    const newBalance = await adjustBalance(userId, -amount);

    // Record transaction
    await createTransaction({
      user_id: userId,
      amount,
      type: 'saving',
      category: null,
      note: `Nabung buat: ${itemName}`,
      receipt_url: null,
      telegram_update_id: updateId,
    });

    let goalInfo = '';
    if (existingGoal) {
      const updated = await updateSavingGoalAmount(existingGoal.id, amount);
      const progress = Math.min(
        (updated.current_amount / updated.target_amount) * 100,
        100
      );
      const progressBar = generateProgressBar(progress);
      goalInfo = `\n\n${existingGoal.icon} *${existingGoal.item_name}*\n${progressBar} ${progress.toFixed(1)}%\n${formatRupiah(updated.current_amount)} / ${formatRupiah(updated.target_amount)}`;

      if (updated.current_amount >= updated.target_amount) {
        goalInfo += '\n\n🎉 *TARGET TERCAPAI! SELAMAT BOS!* 🎊';
      }
    } else {
      goalInfo = `\n\n💡 _Belum ada target untuk "${itemName}". Mau set target? Hubungi admin ya Bos!_`;
    }

    await sendMessage(
      chatId,
      `🏦 *Nabung Berhasil!*\n\n💰 -${formatRupiah(amount)} → Tabungan "${itemName}"\n💳 Saldo: *${formatRupiah(newBalance)}*${goalInfo}`
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'DUPLICATE_UPDATE_ID') return;
    console.error('[Handler] handleSaving error:', err);
    await sendMessage(chatId, '❌ Gagal catat tabungan nih Bos 🙏');
  }
}

// ─── Progress Bar Generator ───────────────────────────────────

function generateProgressBar(percent: number, length = 10): string {
  const filled = Math.round((percent / 100) * length);
  const empty = length - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

// ─── Handler: AI-Based Messages ──────────────────────────────

async function handleAIMessage(
  userId: string,
  chatId: number,
  text: string,
  updateId: number
): Promise<void> {
  try {
    const result = await parseNaturalLanguage(text);

    switch (result.intent) {
      case 'income':
        if (result.amount) {
          await handleIncome(
            userId,
            chatId,
            result.amount.toString(),
            updateId,
            result.note ?? undefined
          );
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;

      case 'expense':
        if (result.amount) {
          await handleExpense(
            userId,
            chatId,
            result.amount.toString(),
            updateId,
            result.category,
            result.note ?? undefined
          );
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;

      case 'saving':
        if (result.amount && result.saving_item) {
          await handleSaving(
            userId,
            chatId,
            result.saving_item,
            result.amount.toString(),
            updateId
          );
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;

      case 'reminder_add':
        if (result.amount && result.reminder_description) {
          await createReminder({
            user_id: userId,
            description: result.reminder_description,
            amount: result.amount,
            is_paid: false,
          });
          await sendMessage(
            chatId,
            `📌 *Reminder Ditambahkan!*\n\n📝 ${result.reminder_description}\n💸 ${formatRupiah(result.amount)}\n\n_Gue ingetin lo ya Bos!_ ✅`
          );
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;

      case 'query': {
        const profile = await getOrCreateProfile(userId);
        const budgetUsed =
          profile.monthly_budget > 0
            ? ((profile.global_balance / profile.monthly_budget) * 100)
            : 0;

        const { chatWithLumina } = await import('@/lib/nvidia');
        const reply = await chatWithLumina(text, {
          balance: profile.global_balance,
          monthlyBudget: profile.monthly_budget,
          budgetUsed,
        });
        await sendMessage(chatId, reply);
        break;
      }

      default:
        await sendMessage(chatId, result.reply);
    }
  } catch (err) {
    console.error('[Handler] handleAIMessage error:', err);
    await sendMessage(chatId, '❌ Waduh ada error nih Bos, coba lagi ya 🙏');
  }
}

// ─── Handler: Photo (Receipt OCR) ────────────────────────────

async function handlePhoto(
  userId: string,
  chatId: number,
  message: TelegramMessage,
  updateId: number
): Promise<void> {
  try {
    await sendMessage(chatId, '📸 Oke Bos, gue lagi baca struk lo... sebentar ya! 🔍');

    // Get highest resolution photo
    const photos = message.photo!;
    const bestPhoto = photos[photos.length - 1];
    const fileUrl = await getTelegramFileUrl(bestPhoto.file_id);

    if (!fileUrl) {
      await sendMessage(chatId, '❌ Gagal download foto nih Bos 😅');
      return;
    }

    const fileData = await downloadFileAsBase64(fileUrl);
    if (!fileData) {
      await sendMessage(chatId, '❌ Gagal proses foto nih Bos 😅');
      return;
    }

    // Upload to Supabase Storage
    const receiptPath = await uploadReceipt(
      userId,
      fileData.buffer,
      'image/jpeg',
      `receipt_${updateId}.jpg`
    );

    // OCR with NVIDIA
    const ocrResult = await parseReceiptImage(fileData.base64, 'image/jpeg');

    await sendMessage(chatId, ocrResult.reply);

    // If total detected, auto-record as expense
    if (ocrResult.total && ocrResult.total > 0) {
      try {
        const newBalance = await adjustBalance(userId, -ocrResult.total);
        await createTransaction({
          user_id: userId,
          amount: ocrResult.total,
          type: 'expense',
          category: 'belanja',
          note: ocrResult.merchant
            ? `Belanja di ${ocrResult.merchant}`
            : 'Belanja (dari struk)',
          receipt_url: receiptPath,
          telegram_update_id: updateId,
        });

        await sendMessage(
          chatId,
          `✅ *Otomatis Dicatat!*\n\n💸 -${formatRupiah(ocrResult.total)}\n🏪 ${ocrResult.merchant ?? 'Unknown'}\n💳 Saldo: *${formatRupiah(newBalance)}*`
        );

        await sendBudgetAlertIfNeeded(userId, chatId);
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
          await sendMessage(chatId, `❌ *Saldo Tidak Mencukupi*\n\nBos, saldo lo ga cukup buat bayar ${formatRupiah(ocrResult.total)} ini 😅`);
        } else if (err instanceof Error && err.message !== 'DUPLICATE_UPDATE_ID') {
          throw err;
        }
      }
    }
  } catch (err) {
    console.error('[Handler] handlePhoto error:', err);
    await sendMessage(chatId, '❌ Gagal proses struk nih Bos 🙏');
  }
}

// ─── Handler: Voice Note ──────────────────────────────────────

async function handleVoice(
  userId: string,
  chatId: number,
  message: TelegramMessage,
  updateId: number
): Promise<void> {
  try {
    await sendMessage(chatId, '🎤 Oke Bos, gue lagi dengerin voice note lo... sebentar ya! 👂');

    const voice = message.voice!;
    const fileUrl = await getTelegramFileUrl(voice.file_id);

    if (!fileUrl) {
      await sendMessage(chatId, '❌ Gagal download voice note nih Bos 😅');
      return;
    }

    const fileData = await downloadFileAsBase64(fileUrl);
    if (!fileData) {
      await sendMessage(chatId, '❌ Gagal proses voice note nih Bos 😅');
      return;
    }

    const result = await parseVoiceNote(
      fileData.base64,
      voice.mime_type ?? 'audio/ogg'
    );

    if (result.transcript) {
      await sendMessage(chatId, `📝 *Transkripsi:* "${result.transcript}"`);
    }

    // Route based on intent
    switch (result.intent) {
      case 'income':
        if (result.amount) {
          await handleIncome(userId, chatId, result.amount.toString(), updateId, result.note ?? undefined);
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;
      case 'expense':
        if (result.amount) {
          await handleExpense(userId, chatId, result.amount.toString(), updateId, result.category, result.note ?? undefined);
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;
      case 'saving':
        if (result.amount && result.saving_item) {
          await handleSaving(userId, chatId, result.saving_item, result.amount.toString(), updateId);
        } else {
          await sendMessage(chatId, result.reply);
        }
        break;
      default:
        await sendMessage(chatId, result.reply);
    }
  } catch (err) {
    console.error('[Handler] handleVoice error:', err);
    await sendMessage(chatId, '❌ Gagal proses voice note nih Bos 🙏');
  }
}

// ─── Help Message ─────────────────────────────────────────────

async function sendHelp(chatId: number): Promise<void> {
  await sendMessage(
    chatId,
    `🌟 *LUMINA-FINANCE v2*\n_Asisten Keuangan Pribadi Lo_\n\n━━━━━━━━━━━━━━━\n📥 *PEMASUKAN*\n\`Masukkan [jumlah]\`\nContoh: \`Masukkan 500rb\`\n\n📤 *PENGELUARAN*\n\`Pengeluaran [jumlah]\`\nContoh: \`Pengeluaran 50000\`\n\n🏦 *NABUNG*\n\`Nabung buat [item] [jumlah]\`\nContoh: \`Nabung buat PS5 500rb\`\n\n💳 *LUNAS TAGIHAN*\n\`lunas\` — Bayar semua tagihan (FIFO)\n\n📋 *CEK TAGIHAN*\n\`reminder\` — Lihat semua tagihan\n\n↩️ *BATAL*\n\`undo\` atau \`batal\`\n\n🗑️ *RESET*\n\`reset\` — Hapus semua data\n\n━━━━━━━━━━━━━━━\n🤖 *AI FEATURES*\n• Kirim pesan natural bahasa Indonesia\n• Kirim foto struk untuk OCR otomatis\n• Kirim voice note untuk input suara\n\n_Gue siap bantu lo manage keuangan Bos!_ 💪`
  );
}

// ─── Main Webhook Handler ─────────────────────────────────────

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const update: TelegramUpdate = await req.json();

    // Only process message updates
    const message = update.message ?? update.edited_message;
    if (!message) {
      return NextResponse.json({ ok: true });
    }

    const chatId = message.chat.id;
    const userId = message.from?.id?.toString() ?? chatId.toString();
    const updateId = update.update_id;
    const text = message.text?.trim() ?? message.caption?.trim() ?? '';

    // ── Idempotency: Check if update already processed ──────
    // (handled at transaction level via telegram_update_id unique constraint)

    // ── Handle Reset Confirmation ────────────────────────────
    if (REGEX.resetConfirm.test(text)) {
      await handleResetConfirm(userId, chatId);
      return NextResponse.json({ ok: true });
    }

    // ── Handle Photo (Receipt OCR) ───────────────────────────
    if (message.photo && message.photo.length > 0) {
      await handlePhoto(userId, chatId, message, updateId);
      return NextResponse.json({ ok: true });
    }

    // ── Handle Voice Note ────────────────────────────────────
    if (message.voice) {
      await handleVoice(userId, chatId, message, updateId);
      return NextResponse.json({ ok: true });
    }

    if (!text) {
      return NextResponse.json({ ok: true });
    }

    // ── REGEX ROUTER (Fast Path) ─────────────────────────────

    // Income: "Masukkan [amount]"
    const incomeMatch = text.match(REGEX.income);
    if (incomeMatch) {
      await handleIncome(userId, chatId, incomeMatch[1], updateId);
      return NextResponse.json({ ok: true });
    }

    // Expense: "Pengeluaran [amount]"
    const expenseMatch = text.match(REGEX.expense);
    if (expenseMatch) {
      await handleExpense(userId, chatId, expenseMatch[1], updateId);
      return NextResponse.json({ ok: true });
    }

    // Lunas: Sequential settle
    if (REGEX.lunas.test(text)) {
      await handleLunas(userId, chatId);
      return NextResponse.json({ ok: true });
    }

    // Undo / Batal
    if (REGEX.undo.test(text)) {
      await handleUndo(userId, chatId);
      return NextResponse.json({ ok: true });
    }

    // Reminder list
    if (REGEX.reminder.test(text)) {
      await handleReminderList(userId, chatId);
      return NextResponse.json({ ok: true });
    }

    // Reset
    if (REGEX.reset.test(text)) {
      await handleReset(userId, chatId);
      return NextResponse.json({ ok: true });
    }

    // Nabung buat [item] [amount] (Regex fast path)
    const savingMatch = text.match(REGEX.savingNabung);
    if (savingMatch) {
      await handleSaving(userId, chatId, savingMatch[1], savingMatch[2], updateId);
      return NextResponse.json({ ok: true });
    }

    // Help commands
    if (/^(\/start|\/help|help|bantuan)$/i.test(text)) {
      await sendHelp(chatId);
      return NextResponse.json({ ok: true });
    }

    // ── AI ROUTER (Slow Path — NVIDIA NIM) ──────────────────
    await handleAIMessage(userId, chatId, text, updateId);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[Webhook] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 200 });
    // Return 200 to prevent Telegram from retrying
  }
}

// ─── GET: Webhook verification ────────────────────────────────

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    ok: true,
    service: 'LUMINA-FINANCE v2',
    timezone: 'Asia/Makassar (WITA/UTC+8)',
    timestamp: new Date().toISOString(),
  });
}
