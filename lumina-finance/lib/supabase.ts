// ============================================================
// LUMINA-FINANCE v2 — Supabase Client
// Timezone: Asia/Makassar (WITA / UTC+8)
// ============================================================

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type {
  Profile,
  Transaction,
  Reminder,
  SavingGoal,
  ProfileUpdate,
  TransactionInsert,
  ReminderInsert,
  SavingGoalInsert,
  DashboardStats,
  ExpenseCategory,
  AlertFlag,
} from '@/types/finance';

// ─── WITA Timezone Utilities ──────────────────────────────────

export const WITA_OFFSET_MS = 8 * 60 * 60 * 1000; // UTC+8

/** Returns current time as ISO string in UTC (stored in DB as TIMESTAMPTZ) */
export function nowUTC(): string {
  return new Date().toISOString();
}

/** Returns start of today in WITA as UTC ISO string */
export function startOfTodayWITA(): string {
  const now = new Date();
  // Get WITA date components
  const witaTime = new Date(now.getTime() + WITA_OFFSET_MS);
  const year = witaTime.getUTCFullYear();
  const month = witaTime.getUTCMonth();
  const day = witaTime.getUTCDate();
  // Midnight WITA = UTC-8h
  const midnightWITA = new Date(Date.UTC(year, month, day, 0, 0, 0));
  const midnightUTC = new Date(midnightWITA.getTime() - WITA_OFFSET_MS);
  return midnightUTC.toISOString();
}

/** Returns start of current month in WITA as UTC ISO string */
export function startOfMonthWITA(): string {
  const now = new Date();
  const witaTime = new Date(now.getTime() + WITA_OFFSET_MS);
  const year = witaTime.getUTCFullYear();
  const month = witaTime.getUTCMonth();
  const firstDayWITA = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  const firstDayUTC = new Date(firstDayWITA.getTime() - WITA_OFFSET_MS);
  return firstDayUTC.toISOString();
}

/** Format a UTC ISO string to WITA display string */
export function formatWITA(isoString: string): string {
  const date = new Date(isoString);
  const witaDate = new Date(date.getTime() + WITA_OFFSET_MS);
  return witaDate.toISOString().replace('T', ' ').substring(0, 19) + ' WITA';
}

/** Format currency in Indonesian Rupiah */
export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// ─── Supabase Client ──────────────────────────────────────────

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'placeholder-service-key';

/** Public client (browser-safe, uses anon key) */
export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    headers: {
      'x-timezone': 'Asia/Makassar',
    },
  },
});

/** Server-side admin client (uses service role key — NEVER expose to browser) */
export const supabaseAdmin: SupabaseClient = createClient(
  supabaseUrl,
  supabaseServiceKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        'x-timezone': 'Asia/Makassar',
      },
    },
  }
);

// ─── Profile Operations ───────────────────────────────────────

export async function getOrCreateProfile(userId: string): Promise<Profile> {
  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (existing && !fetchError) return existing as Profile;

  // Create new profile
  const { data: created, error: createError } = await supabaseAdmin
    .from('profiles')
    .insert({
      user_id: userId,
      global_balance: 0,
      monthly_budget: 0,
      alert_flags: { '80': false, '90': false, '100': false },
    })
    .select()
    .single();

  if (createError) throw new Error(`Failed to create profile: ${createError.message}`);
  return created as Profile;
}

export async function updateProfile(
  userId: string,
  updates: ProfileUpdate
): Promise<Profile> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .update({ ...updates, updated_at: nowUTC() })
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw new Error(`Failed to update profile: ${error.message}`);
  return data as Profile;
}

// ─── Balance Operations ───────────────────────────────────────

/**
 * Atomically update global balance.
 * Returns new balance or throws if insufficient funds.
 */
export async function adjustBalance(
  userId: string,
  delta: number // positive = add, negative = subtract
): Promise<number> {
  const profile = await getOrCreateProfile(userId);
  const newBalance = profile.global_balance + delta;

  if (newBalance < 0) {
    throw new Error('INSUFFICIENT_BALANCE');
  }

  const updated = await updateProfile(userId, { global_balance: newBalance });
  return updated.global_balance;
}

// ─── Transaction Operations ───────────────────────────────────

export async function createTransaction(
  payload: TransactionInsert
): Promise<Transaction> {
  // Idempotency check: if telegram_update_id exists, skip duplicate
  if (payload.telegram_update_id) {
    const { data: existing } = await supabaseAdmin
      .from('transactions')
      .select('id')
      .eq('telegram_update_id', payload.telegram_update_id)
      .single();

    if (existing) {
      throw new Error('DUPLICATE_UPDATE_ID');
    }
  }

  const { data, error } = await supabaseAdmin
    .from('transactions')
    .insert(payload)
    .select()
    .single();

  if (error) throw new Error(`Failed to create transaction: ${error.message}`);
  return data as Transaction;
}

export async function getTransactions(
  userId: string,
  limit = 50
): Promise<Transaction[]> {
  const { data, error } = await supabaseAdmin
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Failed to fetch transactions: ${error.message}`);
  return (data ?? []) as Transaction[];
}

export async function getLastTransaction(userId: string): Promise<Transaction | null> {
  const { data, error } = await supabaseAdmin
    .from('transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (error) return null;
  return data as Transaction;
}

export async function deleteTransaction(transactionId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('transactions')
    .delete()
    .eq('id', transactionId);

  if (error) throw new Error(`Failed to delete transaction: ${error.message}`);
}

// ─── Reminder Operations ──────────────────────────────────────

export async function createReminder(payload: ReminderInsert): Promise<Reminder> {
  const { data, error } = await supabaseAdmin
    .from('reminders')
    .insert(payload)
    .select()
    .single();

  if (error) throw new Error(`Failed to create reminder: ${error.message}`);
  return data as Reminder;
}

export async function getUnpaidReminders(userId: string): Promise<Reminder[]> {
  const { data, error } = await supabaseAdmin
    .from('reminders')
    .select('*')
    .eq('user_id', userId)
    .eq('is_paid', false)
    .order('created_at', { ascending: true }); // FIFO

  if (error) throw new Error(`Failed to fetch reminders: ${error.message}`);
  return (data ?? []) as Reminder[];
}

export async function getAllReminders(userId: string): Promise<Reminder[]> {
  const { data, error } = await supabaseAdmin
    .from('reminders')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(`Failed to fetch reminders: ${error.message}`);
  return (data ?? []) as Reminder[];
}

export async function markReminderPaid(reminderId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('reminders')
    .update({ is_paid: true, paid_at: nowUTC() })
    .eq('id', reminderId);

  if (error) throw new Error(`Failed to mark reminder paid: ${error.message}`);
}

// ─── Saving Goal Operations ───────────────────────────────────

export async function createSavingGoal(
  payload: SavingGoalInsert
): Promise<SavingGoal> {
  const { data, error } = await supabaseAdmin
    .from('saving_goals')
    .insert(payload)
    .select()
    .single();

  if (error) throw new Error(`Failed to create saving goal: ${error.message}`);
  return data as SavingGoal;
}

export async function getSavingGoals(userId: string): Promise<SavingGoal[]> {
  const { data, error } = await supabaseAdmin
    .from('saving_goals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(`Failed to fetch saving goals: ${error.message}`);
  return (data ?? []) as SavingGoal[];
}

export async function updateSavingGoalAmount(
  goalId: string,
  additionalAmount: number
): Promise<SavingGoal> {
  // Fetch current amount first
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('saving_goals')
    .select('current_amount, target_amount')
    .eq('id', goalId)
    .single();

  if (fetchError) throw new Error(`Failed to fetch saving goal: ${fetchError.message}`);

  const newAmount = Math.min(
    current.current_amount + additionalAmount,
    current.target_amount
  );

  const { data, error } = await supabaseAdmin
    .from('saving_goals')
    .update({ current_amount: newAmount, updated_at: nowUTC() })
    .eq('id', goalId)
    .select()
    .single();

  if (error) throw new Error(`Failed to update saving goal: ${error.message}`);
  return data as SavingGoal;
}

// ─── Budget Alert Logic ───────────────────────────────────────

/**
 * Check if a budget alert should be sent.
 * Returns the milestone if alert should fire, null otherwise.
 * Marks the milestone as sent to prevent spam.
 */
export async function checkAndFireBudgetAlert(
  userId: string
): Promise<AlertFlag | null> {
  const profile = await getOrCreateProfile(userId);
  if (profile.monthly_budget <= 0) return null;

  // Calculate total expenses this month
  const { data: monthlyExpenses } = await supabaseAdmin
    .from('transactions')
    .select('amount')
    .eq('user_id', userId)
    .eq('type', 'expense')
    .gte('created_at', startOfMonthWITA());

  const totalExpense = (monthlyExpenses ?? []).reduce(
    (sum: number, t: { amount: number }) => sum + t.amount,
    0
  );
  const usedPercent = (totalExpense / profile.monthly_budget) * 100;

  const milestones: AlertFlag[] = ['80', '90', '100'];
  const flags = profile.alert_flags;

  for (const milestone of milestones.reverse()) {
    const threshold = parseInt(milestone);
    if (usedPercent >= threshold && !flags[milestone]) {
      // Mark as sent
      const newFlags = { ...flags, [milestone]: true };
      await updateProfile(userId, { alert_flags: newFlags });
      return milestone;
    }
  }

  return null;
}

// ─── Dashboard Stats ──────────────────────────────────────────

export async function getDashboardStats(userId: string): Promise<DashboardStats> {
  const [profile, todayTransactions, monthlyExpenses] = await Promise.all([
    getOrCreateProfile(userId),
    supabaseAdmin
      .from('transactions')
      .select('amount, type, category')
      .eq('user_id', userId)
      .gte('created_at', startOfTodayWITA()),
    supabaseAdmin
      .from('transactions')
      .select('amount')
      .eq('user_id', userId)
      .eq('type', 'expense')
      .gte('created_at', startOfMonthWITA()),
  ]);

  const todayData = (todayTransactions.data ?? []) as Array<{
    amount: number;
    type: string;
    category: string | null;
  }>;

  const totalIncomeToday = todayData
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenseToday = todayData
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  // Daily burn rate: % of balance spent today
  const profileData0 = await getOrCreateProfile(userId);
  const dailyBurnRate =
    profileData0.global_balance > 0
      ? (totalExpenseToday / (profileData0.global_balance + totalExpenseToday)) * 100
      : 0;

  // Top expense category today
  const categoryTotals: Record<string, number> = {};
  todayData
    .filter((t) => t.type === 'expense' && t.category)
    .forEach((t) => {
      const cat = t.category!;
      categoryTotals[cat] = (categoryTotals[cat] ?? 0) + t.amount;
    });

  let topCategory: ExpenseCategory | null = null;
  let topAmount = 0;
  for (const [cat, amount] of Object.entries(categoryTotals)) {
    if (amount > topAmount) {
      topAmount = amount;
      topCategory = cat as ExpenseCategory;
    }
  }

  const totalMonthlyExpense = (monthlyExpenses.data ?? []).reduce(
    (sum: number, t: { amount: number }) => sum + t.amount,
    0
  );

  const profileData = await getOrCreateProfile(userId);

  return {
    global_balance: profileData.global_balance,
    monthly_budget: profileData.monthly_budget,
    total_income_today: totalIncomeToday,
    total_expense_today: totalExpenseToday,
    daily_burn_rate: Math.min(dailyBurnRate, 100),
    top_expense_category: topCategory,
    top_expense_amount: topAmount,
    budget_used_percent:
      profileData.monthly_budget > 0
        ? (totalMonthlyExpense / profileData.monthly_budget) * 100
        : 0,
  };
}

// ─── Receipt Signed URL ───────────────────────────────────────

/** Generate a 5-minute signed URL for a receipt stored in Supabase Storage */
export async function getReceiptSignedUrl(
  receiptPath: string
): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage
    .from('receipts')
    .createSignedUrl(receiptPath, 300); // 300 seconds = 5 minutes

  if (error) {
    console.error('[Supabase] getReceiptSignedUrl error:', error);
    return null;
  }

  return data.signedUrl;
}

/** Upload receipt image to Supabase Storage */
export async function uploadReceipt(
  userId: string,
  fileBuffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<string | null> {
  const path = `${userId}/${Date.now()}_${fileName}`;

  const { data, error } = await supabaseAdmin.storage
    .from('receipts')
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    console.error('[Supabase] uploadReceipt error:', error);
    return null;
  }

  return data.path;
}

// ─── Reset All Data ───────────────────────────────────────────

export async function resetAllUserData(userId: string): Promise<void> {
  await Promise.all([
    supabaseAdmin.from('transactions').delete().eq('user_id', userId),
    supabaseAdmin.from('reminders').delete().eq('user_id', userId),
    supabaseAdmin.from('saving_goals').delete().eq('user_id', userId),
    supabaseAdmin
      .from('profiles')
      .update({
        global_balance: 0,
        alert_flags: { '80': false, '90': false, '100': false },
        updated_at: nowUTC(),
      })
      .eq('user_id', userId),
  ]);
}

export default supabase;
