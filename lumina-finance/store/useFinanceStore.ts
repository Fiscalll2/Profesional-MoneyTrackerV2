// ============================================================
// LUMINA-FINANCE v2 — Zustand Finance Store
// Persistent state with real-time refresh capability
// ============================================================

'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { toast } from 'sonner';
import type {
  FinanceStore,
  Profile,
  Transaction,
  Reminder,
  SavingGoal,
  DashboardStats,
  TransactionFeedItem,
} from '@/types/finance';

// ─── Store Definition ─────────────────────────────────────────

const useFinanceStore = create<FinanceStore>()(
  persist(
    (set, get) => ({
      // ── Initial State ──────────────────────────────────────
      profile: null,
      transactions: [],
      reminders: [],
      savingGoals: [],
      dashboardStats: null,
      isLoading: false,
      error: null,
      lastUpdated: null,

      // ── Actions ────────────────────────────────────────────

      setError: (error: string | null) => set({ error }),
      clearError: () => set({ error: null }),

      fetchProfile: async (userId: string) => {
        try {
          set({ isLoading: true, error: null });
          const res = await fetch(`/api/finance/profile?userId=${userId}`);
          if (!res.ok) throw new Error('Failed to fetch profile');
          const profile: Profile = await res.json();
          set({ profile, isLoading: false });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          set({ error: message, isLoading: false });
          toast.error(`Gagal load profil: ${message}`, {
            description: 'Coba refresh halaman ya Bos 🙏',
          });
        }
      },

      fetchTransactions: async (userId: string) => {
        try {
          set({ isLoading: true, error: null });
          const res = await fetch(`/api/finance/transactions?userId=${userId}&limit=50`);
          if (!res.ok) throw new Error('Failed to fetch transactions');
          const transactions: Transaction[] = await res.json();
          set({ transactions, isLoading: false });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          set({ error: message, isLoading: false });
          toast.error(`Gagal load transaksi: ${message}`);
        }
      },

      fetchReminders: async (userId: string) => {
        try {
          const res = await fetch(`/api/finance/reminders?userId=${userId}`);
          if (!res.ok) throw new Error('Failed to fetch reminders');
          const reminders: Reminder[] = await res.json();
          set({ reminders });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          toast.error(`Gagal load reminder: ${message}`);
        }
      },

      fetchSavingGoals: async (userId: string) => {
        try {
          const res = await fetch(`/api/finance/saving-goals?userId=${userId}`);
          if (!res.ok) throw new Error('Failed to fetch saving goals');
          const savingGoals: SavingGoal[] = await res.json();
          set({ savingGoals });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          toast.error(`Gagal load target tabungan: ${message}`);
        }
      },

      fetchDashboardStats: async (userId: string) => {
        try {
          set({ isLoading: true, error: null });
          const res = await fetch(`/api/finance/stats?userId=${userId}`);
          if (!res.ok) throw new Error('Failed to fetch dashboard stats');
          const dashboardStats: DashboardStats = await res.json();
          set({ dashboardStats, isLoading: false, lastUpdated: new Date().toISOString() });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          set({ error: message, isLoading: false });
          toast.error(`Gagal load statistik: ${message}`);
        }
      },

      refreshAll: async (userId: string) => {
        const { fetchProfile, fetchTransactions, fetchReminders, fetchSavingGoals, fetchDashboardStats } = get();
        set({ isLoading: true });

        try {
          await Promise.all([
            fetchProfile(userId),
            fetchTransactions(userId),
            fetchReminders(userId),
            fetchSavingGoals(userId),
            fetchDashboardStats(userId),
          ]);
          set({ lastUpdated: new Date().toISOString(), isLoading: false });
          toast.success('Data berhasil diperbarui! ✅', {
            description: 'Semua data keuangan lo udah fresh Bos 🚀',
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          set({ error: message, isLoading: false });
          toast.error('Gagal refresh data', { description: message });
        }
      },
    }),
    {
      name: 'lumina-finance-store',
      storage: createJSONStorage(() => localStorage),
      // Only persist non-sensitive UI state
      partialize: (state) => ({
        profile: state.profile,
        lastUpdated: state.lastUpdated,
      }),
    }
  )
);

// ─── Derived Selectors ────────────────────────────────────────

export const selectBalance = (state: FinanceStore) =>
  state.profile?.global_balance ?? 0;

export const selectMonthlyBudget = (state: FinanceStore) =>
  state.profile?.monthly_budget ?? 0;

export const selectBudgetUsedPercent = (state: FinanceStore) =>
  state.dashboardStats?.budget_used_percent ?? 0;

export const selectDailyBurnRate = (state: FinanceStore) =>
  state.dashboardStats?.daily_burn_rate ?? 0;

export const selectTopExpenseCategory = (state: FinanceStore) =>
  state.dashboardStats?.top_expense_category ?? null;

export const selectUnpaidReminders = (state: FinanceStore) =>
  state.reminders.filter((r) => !r.is_paid);

export const selectTotalUnpaidAmount = (state: FinanceStore) =>
  state.reminders
    .filter((r) => !r.is_paid)
    .reduce((sum, r) => sum + r.amount, 0);

export const selectTransactionFeed = (state: FinanceStore): TransactionFeedItem[] =>
  state.transactions.slice(0, 20).map((t) => ({
    ...t,
    signed_receipt_url: null, // Fetched on demand
  }));

export const selectSavingGoalsWithProgress = (state: FinanceStore) =>
  state.savingGoals.map((goal) => ({
    ...goal,
    progress_percent: Math.min(
      (goal.current_amount / goal.target_amount) * 100,
      100
    ),
    remaining: Math.max(goal.target_amount - goal.current_amount, 0),
    is_complete: goal.current_amount >= goal.target_amount,
  }));

export const selectTodayStats = (state: FinanceStore) => ({
  income: state.dashboardStats?.total_income_today ?? 0,
  expense: state.dashboardStats?.total_expense_today ?? 0,
  burnRate: state.dashboardStats?.daily_burn_rate ?? 0,
});

export default useFinanceStore;
