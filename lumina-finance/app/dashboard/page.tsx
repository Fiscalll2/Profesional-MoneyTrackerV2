// ============================================================
// LUMINA-FINANCE v2 — Master Bento Dashboard
// Theme: Deep Charcoal, Glassmorphism, Mesh Gradients
// Animations: Framer Motion
// ============================================================

'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence, useSpring, useTransform } from 'framer-motion';
import { toast } from 'sonner';
import useFinanceStore, {
  selectBalance,
  selectMonthlyBudget,
  selectBudgetUsedPercent,
  selectDailyBurnRate,
  selectTopExpenseCategory,
  selectUnpaidReminders,
  selectTotalUnpaidAmount,
  selectTransactionFeed,
  selectSavingGoalsWithProgress,
  selectTodayStats,
} from '@/store/useFinanceStore';
import type { TransactionFeedItem } from '@/types/finance';

// ─── Constants ────────────────────────────────────────────────

const DEMO_USER_ID = process.env.NEXT_PUBLIC_DEMO_USER_ID ?? 'demo_user';

const CATEGORY_ICONS: Record<string, string> = {
  makanan: '🍜',
  transportasi: '🚗',
  belanja: '🛍️',
  hiburan: '🎮',
  kesehatan: '💊',
  tagihan: '📄',
  pendidikan: '📚',
  investasi: '📈',
  lainnya: '💼',
};

const CATEGORY_COLORS: Record<string, string> = {
  makanan: '#f97316',
  transportasi: '#3b82f6',
  belanja: '#a855f7',
  hiburan: '#ec4899',
  kesehatan: '#22c55e',
  tagihan: '#ef4444',
  pendidikan: '#06b6d4',
  investasi: '#eab308',
  lainnya: '#6b7280',
};

// ─── Utility Functions ────────────────────────────────────────

function formatRupiah(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `Rp ${(amount / 1_000_000_000).toFixed(1)}M`;
  }
  if (amount >= 1_000_000) {
    return `Rp ${(amount / 1_000_000).toFixed(1)}jt`;
  }
  if (amount >= 1_000) {
    return `Rp ${(amount / 1_000).toFixed(0)}rb`;
  }
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function formatFullRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}

function formatWITADate(isoString: string): string {
  const date = new Date(isoString);
  const witaDate = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return witaDate.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ─── Animated Counter ─────────────────────────────────────────

function AnimatedNumber({
  value,
  prefix = '',
  suffix = '',
  className = '',
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const spring = useSpring(0, { stiffness: 60, damping: 20 });
  const display = useTransform(spring, (v) =>
    Math.round(v).toLocaleString('id-ID')
  );

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return (
    <motion.span className={className}>
      {prefix}
      <motion.span>{display}</motion.span>
      {suffix}
    </motion.span>
  );
}

// ─── Glassmorphism Card ───────────────────────────────────────

function GlassCard({
  children,
  className = '',
  glowColor = 'rgba(99,102,241,0.15)',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
  onClick?: () => void;
}) {
  return (
    <motion.div
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl ${className}`}
      style={{
        boxShadow: `0 0 40px ${glowColor}, inset 0 1px 0 rgba(255,255,255,0.1)`,
      }}
      whileHover={onClick ? { scale: 1.01, y: -2 } : {}}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      onClick={onClick}
    >
      {/* Mesh gradient overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background: `radial-gradient(ellipse at top left, ${glowColor} 0%, transparent 60%)`,
        }}
      />
      {children}
    </motion.div>
  );
}

// ─── Circular Progress ────────────────────────────────────────

function CircularProgress({
  percent,
  size = 120,
  strokeWidth = 8,
  color = '#6366f1',
  label,
  sublabel,
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label: string;
  sublabel?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(percent, 100) / 100) * circumference;

  const strokeColor =
    percent >= 100 ? '#ef4444' : percent >= 90 ? '#f97316' : percent >= 80 ? '#eab308' : color;

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        {/* Background track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={strokeWidth}
        />
        {/* Progress arc */}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.5, ease: 'easeOut' }}
          style={{ filter: `drop-shadow(0 0 6px ${strokeColor})` }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-xl font-bold text-white">{Math.round(percent)}%</span>
        {sublabel && <span className="text-xs text-white/50">{sublabel}</span>}
      </div>
    </div>
  );
}

// ─── Saving Progress Bar ──────────────────────────────────────

function SavingProgressBar({
  goal,
  index,
}: {
  goal: {
    id: string;
    item_name: string;
    icon: string;
    current_amount: number;
    target_amount: number;
    progress_percent: number;
    remaining: number;
    is_complete: boolean;
  };
  index: number;
}) {
  const barColor = goal.is_complete
    ? '#22c55e'
    : goal.progress_percent >= 75
    ? '#6366f1'
    : goal.progress_percent >= 50
    ? '#3b82f6'
    : '#8b5cf6';

  return (
    <motion.div
      className="space-y-2"
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.1 }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">{goal.icon}</span>
          <span className="text-sm font-medium text-white/90">{goal.item_name}</span>
          {goal.is_complete && (
            <motion.span
              className="rounded-full bg-green-500/20 px-2 py-0.5 text-xs text-green-400"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 400 }}
            >
              ✓ Tercapai!
            </motion.span>
          )}
        </div>
        <span className="text-xs text-white/50">
          {formatRupiah(goal.current_amount)} / {formatRupiah(goal.target_amount)}
        </span>
      </div>

      {/* Progress bar */}
      <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            background: `linear-gradient(90deg, ${barColor}88, ${barColor})`,
            boxShadow: `0 0 8px ${barColor}`,
          }}
          initial={{ width: '0%' }}
          animate={{ width: `${goal.progress_percent}%` }}
          transition={{ duration: 1.2, ease: 'easeOut', delay: index * 0.1 }}
        />
        {/* Shimmer effect */}
        <motion.div
          className="absolute inset-y-0 w-8 rounded-full bg-white/20"
          animate={{ x: ['-100%', '400%'] }}
          transition={{ duration: 2, repeat: Infinity, repeatDelay: 3, ease: 'easeInOut' }}
          style={{ left: 0 }}
        />
      </div>

      <div className="flex justify-between text-xs text-white/40">
        <span>{goal.progress_percent.toFixed(1)}%</span>
        {!goal.is_complete && <span>Kurang {formatRupiah(goal.remaining)}</span>}
      </div>
    </motion.div>
  );
}

// ─── Transaction Row ──────────────────────────────────────────

function TransactionRow({
  tx,
  index,
}: {
  tx: TransactionFeedItem;
  index: number;
}) {
  const [showReceipt, setShowReceipt] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  const isIncome = tx.type === 'income';
  const isSaving = tx.type === 'saving';
  const icon = isSaving ? '🏦' : isIncome ? '💰' : CATEGORY_ICONS[tx.category ?? 'lainnya'] ?? '💼';
  const color = isSaving ? '#06b6d4' : isIncome ? '#22c55e' : '#ef4444';

  const handleViewReceipt = async () => {
    if (!tx.receipt_url) return;
    if (!signedUrl) {
      try {
        const res = await fetch(`/api/finance/receipt-url?path=${encodeURIComponent(tx.receipt_url)}`);
        const data = await res.json();
        setSignedUrl(data.url);
      } catch {
        toast.error('Gagal load struk nih Bos 😅');
        return;
      }
    }
    setShowReceipt(true);
  };

  return (
    <>
      <motion.div
        className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/3 p-3 transition-colors hover:bg-white/8"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: index * 0.05 }}
      >
        {/* Icon */}
        <div
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-lg"
          style={{ background: `${color}20`, border: `1px solid ${color}40` }}
        >
          {icon}
        </div>

        {/* Info */}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white/90">
            {tx.note ?? (tx.category ? tx.category.charAt(0).toUpperCase() + tx.category.slice(1) : tx.type)}
          </p>
          <p className="text-xs text-white/40">{formatWITADate(tx.created_at)}</p>
        </div>

        {/* Amount */}
        <div className="flex flex-col items-end gap-1">
          <span
            className="text-sm font-bold"
            style={{ color }}
          >
            {isIncome ? '+' : '-'}{formatRupiah(tx.amount)}
          </span>
          {tx.receipt_url && (
            <button
              onClick={handleViewReceipt}
              className="rounded-md bg-white/10 px-2 py-0.5 text-xs text-white/60 transition-colors hover:bg-white/20 hover:text-white"
            >
              📎 Struk
            </button>
          )}
        </div>
      </motion.div>

      {/* Receipt Modal */}
      <AnimatePresence>
        {showReceipt && signedUrl && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowReceipt(false)}
          >
            <motion.div
              className="relative max-h-[80vh] max-w-sm overflow-auto rounded-2xl border border-white/20 bg-[#0a0a0f] p-4"
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-semibold text-white">🧾 Struk Belanja</h3>
                <button
                  onClick={() => setShowReceipt(false)}
                  className="rounded-lg bg-white/10 px-3 py-1 text-sm text-white/70 hover:bg-white/20"
                >
                  ✕
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signedUrl}
                alt="Receipt"
                className="w-full rounded-xl"
              />
              <p className="mt-2 text-center text-xs text-white/30">
                Link berlaku 5 menit
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ─── Burn Rate Gauge ──────────────────────────────────────────

function BurnRateGauge({ percent }: { percent: number }) {
  const clampedPercent = Math.min(percent, 100);
  const angle = -135 + (clampedPercent / 100) * 270;

  const color =
    clampedPercent >= 80 ? '#ef4444' : clampedPercent >= 60 ? '#f97316' : clampedPercent >= 40 ? '#eab308' : '#22c55e';

  return (
    <div className="relative flex flex-col items-center">
      <svg width="160" height="100" viewBox="0 0 160 100">
        {/* Background arc */}
        <path
          d="M 20 90 A 60 60 0 1 1 140 90"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Colored arc */}
        <motion.path
          d="M 20 90 A 60 60 0 1 1 140 90"
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray="251.2"
          initial={{ strokeDashoffset: 251.2 }}
          animate={{ strokeDashoffset: 251.2 - (clampedPercent / 100) * 251.2 }}
          transition={{ duration: 1.5, ease: 'easeOut' }}
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
        {/* Needle */}
        <motion.line
          x1="80"
          y1="90"
          x2="80"
          y2="40"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          initial={{ rotate: -135, originX: '80px', originY: '90px' }}
          animate={{ rotate: angle, originX: '80px', originY: '90px' }}
          transition={{ duration: 1.5, ease: 'easeOut' }}
          style={{ transformOrigin: '80px 90px' }}
        />
        <circle cx="80" cy="90" r="4" fill="white" />
      </svg>
      <div className="mt-1 text-center">
        <span className="text-2xl font-bold" style={{ color }}>
          {clampedPercent.toFixed(1)}%
        </span>
        <p className="text-xs text-white/40">Daily Burn Rate</p>
      </div>
    </div>
  );
}

// ─── Main Dashboard Page ──────────────────────────────────────

export default function DashboardPage() {
  const store = useFinanceStore();
  const balance = useFinanceStore(selectBalance);
  const monthlyBudget = useFinanceStore(selectMonthlyBudget);
  const budgetUsedPercent = useFinanceStore(selectBudgetUsedPercent);
  const dailyBurnRate = useFinanceStore(selectDailyBurnRate);
  const topCategory = useFinanceStore(selectTopExpenseCategory);
  const unpaidReminders = useFinanceStore(selectUnpaidReminders);
  const totalUnpaid = useFinanceStore(selectTotalUnpaidAmount);
  const transactions = useFinanceStore(selectTransactionFeed);
  const savingGoals = useFinanceStore(selectSavingGoalsWithProgress);
  const todayStats = useFinanceStore(selectTodayStats);

  const [activeTab, setActiveTab] = useState<'feed' | 'reminders' | 'savings'>('feed');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await store.refreshAll(DEMO_USER_ID);
    setIsRefreshing(false);
  }, [store]);

  useEffect(() => {
    store.refreshAll(DEMO_USER_ID);
    // Auto-refresh every 30 seconds
    const interval = setInterval(() => {
      store.refreshAll(DEMO_USER_ID);
    }, 30_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const budgetColor =
    budgetUsedPercent >= 100
      ? '#ef4444'
      : budgetUsedPercent >= 90
      ? '#f97316'
      : budgetUsedPercent >= 80
      ? '#eab308'
      : '#6366f1';

  return (
    <div
      className="min-h-screen overflow-x-hidden"
      style={{
        background: '#0a0a0f',
        backgroundImage: `
          radial-gradient(ellipse at 20% 20%, rgba(99,102,241,0.12) 0%, transparent 50%),
          radial-gradient(ellipse at 80% 80%, rgba(168,85,247,0.10) 0%, transparent 50%),
          radial-gradient(ellipse at 50% 50%, rgba(6,182,212,0.05) 0%, transparent 70%)
        `,
      }}
    >
      {/* ── Header ─────────────────────────────────────────── */}
      <motion.header
        className="sticky top-0 z-40 border-b border-white/5 bg-[#0a0a0f]/80 backdrop-blur-xl"
        initial={{ y: -60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-lg shadow-lg shadow-indigo-500/30">
              ✨
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">LUMINA-FINANCE</h1>
              <p className="text-xs text-white/40">v2 · WITA (UTC+8)</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {store.lastUpdated && (
              <span className="hidden text-xs text-white/30 sm:block">
                Update: {formatWITADate(store.lastUpdated)}
              </span>
            )}
            <motion.button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
              whileTap={{ scale: 0.95 }}
            >
              <motion.span
                animate={isRefreshing ? { rotate: 360 } : {}}
                transition={isRefreshing ? { duration: 1, repeat: Infinity, ease: 'linear' } : {}}
              >
                🔄
              </motion.span>
              Refresh
            </motion.button>
          </div>
        </div>
      </motion.header>

      <main className="mx-auto max-w-7xl space-y-6 p-4 pb-12">

        {/* ── Row 1: Balance + Budget + Burn Rate ─────────── */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">

          {/* Balance Card */}
          <GlassCard
            className="col-span-1 p-6 sm:col-span-2 lg:col-span-1"
            glowColor="rgba(99,102,241,0.2)"
          >
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-widest text-white/40">
                💳 Saldo Global
              </p>
              <motion.div
                key={balance}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="text-3xl font-black text-white"
                style={{ textShadow: '0 0 30px rgba(99,102,241,0.5)' }}
              >
                {formatFullRupiah(balance)}
              </motion.div>
              <div className="flex gap-4 pt-2">
                <div>
                  <p className="text-xs text-white/40">Masuk Hari Ini</p>
                  <p className="text-sm font-semibold text-green-400">
                    +{formatRupiah(todayStats.income)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-white/40">Keluar Hari Ini</p>
                  <p className="text-sm font-semibold text-red-400">
                    -{formatRupiah(todayStats.expense)}
                  </p>
                </div>
              </div>
            </div>
            {/* Decorative glow orb */}
            <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-indigo-500/20 blur-3xl" />
          </GlassCard>

          {/* Budget Progress Card */}
          <GlassCard className="p-6" glowColor={`${budgetColor}30`}>
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-widest text-white/40">
                  📊 Budget Bulanan
                </p>
                <p className="text-lg font-bold text-white">
                  {formatRupiah(monthlyBudget)}
                </p>
                <p className="text-xs text-white/50">
                  Terpakai {budgetUsedPercent.toFixed(1)}%
                </p>
                {budgetUsedPercent >= 80 && (
                  <motion.p
                    className="text-xs font-medium"
                    style={{ color: budgetColor }}
                    animate={{ opacity: [1, 0.5, 1] }}
                    transition={{ duration: 1.5, repeat: Infinity }}
                  >
                    {budgetUsedPercent >= 100 ? '🔴 Budget Habis!' : budgetUsedPercent >= 90 ? '🚨 Hampir Habis!' : '⚠️ Perhatian!'}
                  </motion.p>
                )}
              </div>
              <CircularProgress
                percent={budgetUsedPercent}
                size={90}
                strokeWidth={7}
                color={budgetColor}
                label={`${budgetUsedPercent.toFixed(0)}%`}
                sublabel="budget"
              />
            </div>
          </GlassCard>

          {/* Daily Burn Rate Card */}
          <GlassCard className="p-6" glowColor="rgba(239,68,68,0.15)">
            <p className="mb-2 text-xs font-medium uppercase tracking-widest text-white/40">
              🔥 Daily Burn Rate
            </p>
            <BurnRateGauge percent={dailyBurnRate} />
          </GlassCard>
        </div>

        {/* ── Row 2: Top Expense + Reminders Summary ──────── */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">

          {/* Top Expense Indicator */}
          <GlassCard
            className="p-6"
            glowColor={topCategory ? `${CATEGORY_COLORS[topCategory]}30` : 'rgba(99,102,241,0.15)'}
          >
            <p className="mb-4 text-xs font-medium uppercase tracking-widest text-white/40">
              🏆 Top Pengeluaran Hari Ini
            </p>
            <AnimatePresence mode="wait">
              {topCategory ? (
                <motion.div
                  key={topCategory}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="flex items-center gap-4"
                >
                  <div
                    className="flex h-14 w-14 items-center justify-center rounded-2xl text-3xl"
                    style={{
                      background: `${CATEGORY_COLORS[topCategory]}20`,
                      border: `1px solid ${CATEGORY_COLORS[topCategory]}40`,
                      boxShadow: `0 0 20px ${CATEGORY_COLORS[topCategory]}30`,
                    }}
                  >
                    {CATEGORY_ICONS[topCategory]}
                  </div>
                  <div>
                    <p
                      className="text-xl font-bold capitalize"
                      style={{ color: CATEGORY_COLORS[topCategory] }}
                    >
                      {topCategory}
                    </p>
                    <p className="text-sm text-white/50">
                      {formatRupiah(store.dashboardStats?.top_expense_amount ?? 0)} hari ini
                    </p>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex items-center gap-3 text-white/30"
                >
                  <span className="text-3xl">🎉</span>
                  <p className="text-sm">Belum ada pengeluaran hari ini Bos!</p>
                </motion.div>
              )}
            </AnimatePresence>
          </GlassCard>

          {/* Reminders Summary */}
          <GlassCard
            className="p-6"
            glowColor="rgba(239,68,68,0.15)"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-widest text-white/40">
                📋 Tagihan Belum Lunas
              </p>
              <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-bold text-red-400">
                {unpaidReminders.length} item
              </span>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-black text-red-400">
                {formatFullRupiah(totalUnpaid)}
              </p>
              <p className="mt-1 text-xs text-white/40">Total tagihan outstanding</p>
            </div>
            {unpaidReminders.length > 0 && (
              <div className="mt-4 space-y-2">
                {unpaidReminders.slice(0, 3).map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                    <span className="truncate text-xs text-white/70">{r.description}</span>
                    <span className="ml-2 flex-shrink-0 text-xs font-medium text-red-400">
                      {formatRupiah(r.amount)}
                    </span>
                  </div>
                ))}
                {unpaidReminders.length > 3 && (
                  <p className="text-center text-xs text-white/30">
                    +{unpaidReminders.length - 3} lainnya
                  </p>
                )}
              </div>
            )}
          </GlassCard>
        </div>

        {/* ── Row 3: Tabbed Content ────────────────────────── */}
        <GlassCard className="overflow-hidden" glowColor="rgba(99,102,241,0.1)">
          {/* Tab Bar */}
          <div className="flex border-b border-white/10">
            {(
              [
                { key: 'feed', label: '📊 Transaksi', count: transactions.length },
                { key: 'reminders', label: '📋 Tagihan', count: unpaidReminders.length },
                { key: 'savings', label: '🏦 Tabungan', count: savingGoals.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`relative flex flex-1 items-center justify-center gap-2 px-4 py-4 text-sm font-medium transition-colors ${
                  activeTab === tab.key
                    ? 'text-white'
                    : 'text-white/40 hover:text-white/70'
                }`}
              >
                {tab.label}
                {tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-xs ${
                      activeTab === tab.key
                        ? 'bg-indigo-500/30 text-indigo-300'
                        : 'bg-white/10 text-white/40'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
                {activeTab === tab.key && (
                  <motion.div
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-indigo-500 to-purple-500"
                    layoutId="activeTab"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="p-4">
            <AnimatePresence mode="wait">

              {/* Transaction Feed */}
              {activeTab === 'feed' && (
                <motion.div
                  key="feed"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-2"
                >
                  {transactions.length === 0 ? (
                    <div className="py-12 text-center text-white/30">
                      <p className="text-4xl">📭</p>
                      <p className="mt-2 text-sm">Belum ada transaksi Bos!</p>
                      <p className="text-xs">Mulai catat keuangan lo via Telegram</p>
                    </div>
                  ) : (
                    transactions.map((tx, i) => (
                      <TransactionRow key={tx.id} tx={tx} index={i} />
                    ))
                  )}
                </motion.div>
              )}

              {/* Reminders */}
              {activeTab === 'reminders' && (
                <motion.div
                  key="reminders"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-2"
                >
                  {unpaidReminders.length === 0 ? (
                    <div className="py-12 text-center text-white/30">
                      <p className="text-4xl">🎉</p>
                      <p className="mt-2 text-sm">Ga ada tagihan Bos! Lo bebas hutang!</p>
                    </div>
                  ) : (
                    unpaidReminders.map((r, i) => (
                      <motion.div
                        key={r.id}
                        className="flex items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-3"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.05 }}
                      >
                        <span className="text-xl">📄</span>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-white/90">{r.description}</p>
                          <p className="text-xs text-white/40">{formatWITADate(r.created_at)}</p>
                        </div>
                        <span className="text-sm font-bold text-red-400">
                          {formatRupiah(r.amount)}
                        </span>
                      </motion.div>
                    ))
                  )}
                </motion.div>
              )}

              {/* Saving Goals */}
              {activeTab === 'savings' && (
                <motion.div
                  key="savings"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-6"
                >
                  {savingGoals.length === 0 ? (
                    <div className="py-12 text-center text-white/30">
                      <p className="text-4xl">🏦</p>
                      <p className="mt-2 text-sm">Belum ada target tabungan Bos!</p>
                      <p className="text-xs">Kirim "Nabung buat [item] [jumlah]" di Telegram</p>
                    </div>
                  ) : (
                    savingGoals.map((goal, i) => (
                      <SavingProgressBar key={goal.id} goal={goal} index={i} />
                    ))
                  )}
                </motion.div>
              )}

            </AnimatePresence>
          </div>
        </GlassCard>

        {/* ── Footer ──────────────────────────────────────── */}
        <motion.footer
          className="text-center text-xs text-white/20"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 }}
        >
          <p>LUMINA-FINANCE v2 · Timezone: Asia/Makassar (WITA/UTC+8)</p>
          <p className="mt-1">Built with ❤️ · Powered by NVIDIA NIM + Supabase</p>
        </motion.footer>

      </main>
    </div>
  );
}
