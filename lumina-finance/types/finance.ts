// ============================================================
// LUMINA-FINANCE v2 — Full Type Definitions
// Timezone: Asia/Makassar (WITA / UTC+8)
// ============================================================

export type TransactionType = 'income' | 'expense' | 'saving';

export type ExpenseCategory =
  | 'makanan'
  | 'transportasi'
  | 'belanja'
  | 'hiburan'
  | 'kesehatan'
  | 'tagihan'
  | 'pendidikan'
  | 'investasi'
  | 'lainnya';

export type AlertFlag = '80' | '90' | '100';

// ─── Database Row Types ───────────────────────────────────────

export interface Profile {
  id: string;
  user_id: string;
  global_balance: number;
  monthly_budget: number;
  /** JSONB: tracks which budget alert milestones have been sent */
  alert_flags: Record<AlertFlag, boolean>;
  created_at: string; // TIMESTAMPTZ
  updated_at: string; // TIMESTAMPTZ
}

export interface Transaction {
  id: string;
  user_id: string;
  amount: number;
  type: TransactionType;
  category: ExpenseCategory | null;
  note: string | null;
  receipt_url: string | null;
  /** Unique Telegram update_id for idempotency */
  telegram_update_id: number | null;
  created_at: string; // TIMESTAMPTZ
}

export interface Reminder {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  is_paid: boolean;
  created_at: string; // TIMESTAMPTZ
  paid_at: string | null; // TIMESTAMPTZ
}

export interface SavingGoal {
  id: string;
  user_id: string;
  item_name: string;
  target_amount: number;
  current_amount: number;
  icon: string; // emoji or icon name
  created_at: string; // TIMESTAMPTZ
  updated_at: string; // TIMESTAMPTZ
}

// ─── Insert / Update Payloads ─────────────────────────────────

export type ProfileInsert = Omit<Profile, 'id' | 'created_at' | 'updated_at'>;
export type ProfileUpdate = Partial<Omit<Profile, 'id' | 'user_id' | 'created_at'>>;

export type TransactionInsert = Omit<Transaction, 'id' | 'created_at'>;
export type ReminderInsert = Omit<Reminder, 'id' | 'created_at' | 'paid_at'>;
export type SavingGoalInsert = Omit<SavingGoal, 'id' | 'created_at' | 'updated_at'>;

// ─── Telegram Types ───────────────────────────────────────────

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TelegramPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TelegramVoice {
  file_id: string;
  file_unique_id: string;
  duration: number;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramDocument {
  file_id: string;
  file_unique_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date: number;
  text?: string;
  photo?: TelegramPhotoSize[];
  voice?: TelegramVoice;
  document?: TelegramDocument;
  caption?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  callback_query?: {
    id: string;
    from: TelegramUser;
    message?: TelegramMessage;
    data?: string;
  };
}

// ─── AI / NVIDIA Types ────────────────────────────────────────

export interface AIParseResult {
  intent:
    | 'income'
    | 'expense'
    | 'saving'
    | 'reminder_add'
    | 'query'
    | 'unknown';
  amount?: number;
  category?: ExpenseCategory;
  note?: string;
  saving_item?: string;
  reminder_description?: string;
  confidence: number; // 0–1
}

export interface ReceiptOCRResult {
  merchant: string | null;
  total: number | null;
  items: Array<{ name: string; price: number }>;
  date: string | null; // ISO date string
  raw_text: string;
}

// ─── Dashboard / UI Types ─────────────────────────────────────

export interface DashboardStats {
  global_balance: number;
  monthly_budget: number;
  total_income_today: number;
  total_expense_today: number;
  daily_burn_rate: number; // percentage 0–100
  top_expense_category: ExpenseCategory | null;
  top_expense_amount: number;
  budget_used_percent: number; // percentage 0–100+
}

export interface BentoCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
  icon?: string;
  className?: string;
}

export interface TransactionFeedItem extends Transaction {
  signed_receipt_url?: string | null; // 5-min Supabase signed URL
}

// ─── Webhook Response ─────────────────────────────────────────

export interface WebhookResponse {
  ok: boolean;
  message?: string;
  error?: string;
}

// ─── Zustand Store Types ──────────────────────────────────────

export interface FinanceState {
  profile: Profile | null;
  transactions: Transaction[];
  reminders: Reminder[];
  savingGoals: SavingGoal[];
  dashboardStats: DashboardStats | null;
  isLoading: boolean;
  error: string | null;
  lastUpdated: string | null;
}

export interface FinanceActions {
  fetchProfile: (userId: string) => Promise<void>;
  fetchTransactions: (userId: string) => Promise<void>;
  fetchReminders: (userId: string) => Promise<void>;
  fetchSavingGoals: (userId: string) => Promise<void>;
  fetchDashboardStats: (userId: string) => Promise<void>;
  refreshAll: (userId: string) => Promise<void>;
  setError: (error: string | null) => void;
  clearError: () => void;
}

export type FinanceStore = FinanceState & FinanceActions;

// ─── SQL Schema Reference (for documentation) ─────────────────
/**
 * CREATE TABLE profiles (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   user_id TEXT UNIQUE NOT NULL,
 *   global_balance NUMERIC(15,2) NOT NULL DEFAULT 0,
 *   monthly_budget NUMERIC(15,2) NOT NULL DEFAULT 0,
 *   alert_flags JSONB NOT NULL DEFAULT '{"80":false,"90":false,"100":false}',
 *   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 *   updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 * );
 *
 * CREATE TABLE transactions (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   user_id TEXT NOT NULL,
 *   amount NUMERIC(15,2) NOT NULL,
 *   type TEXT NOT NULL CHECK (type IN ('income','expense','saving')),
 *   category TEXT,
 *   note TEXT,
 *   receipt_url TEXT,
 *   telegram_update_id BIGINT UNIQUE,
 *   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 * );
 *
 * CREATE TABLE reminders (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   user_id TEXT NOT NULL,
 *   description TEXT NOT NULL,
 *   amount NUMERIC(15,2) NOT NULL,
 *   is_paid BOOLEAN NOT NULL DEFAULT FALSE,
 *   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 *   paid_at TIMESTAMPTZ
 * );
 *
 * CREATE TABLE saving_goals (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   user_id TEXT NOT NULL,
 *   item_name TEXT NOT NULL,
 *   target_amount NUMERIC(15,2) NOT NULL,
 *   current_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
 *   icon TEXT NOT NULL DEFAULT '🎯',
 *   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 *   updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 * );
 */
