import type { ActivityHistoryItem } from '@flagora/core';

export interface HistoryDayGroup {
  dateKey: string;
  label: string;
  items: ActivityHistoryItem[];
}

export function formatDayLabel(
  isoDate: string,
  now: Date = new Date(),
): {
  dateKey: string;
  label: string;
} {
  const d = new Date(isoDate);
  const dateKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;

  const todayKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(
    2,
    '0',
  )}-${String(now.getUTCDate()).padStart(2, '0')}`;

  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayKey = `${yesterday.getUTCFullYear()}-${String(
    yesterday.getUTCMonth() + 1,
  ).padStart(2, '0')}-${String(yesterday.getUTCDate()).padStart(2, '0')}`;

  if (dateKey === todayKey) return { dateKey, label: 'Today' };
  if (dateKey === yesterdayKey) return { dateKey, label: 'Yesterday' };

  const label = d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return { dateKey, label };
}

export function groupHistoryByDay(
  items: ActivityHistoryItem[],
  now: Date = new Date(),
): HistoryDayGroup[] {
  const groups = new Map<string, HistoryDayGroup>();

  for (const item of items) {
    const { dateKey, label } = formatDayLabel(item.createdAt, now);
    const existing = groups.get(dateKey);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(dateKey, { dateKey, label, items: [item] });
    }
  }

  return Array.from(groups.values());
}

export function formatTransactionAmount(item: ActivityHistoryItem): {
  text: string;
  tone: 'credit' | 'debit' | 'neutral';
} {
  if (item.pinDelta > 0) {
    return { text: `+${item.pinDelta.toLocaleString()}`, tone: 'credit' };
  }
  if (item.pinDelta < 0) {
    return { text: `${item.pinDelta.toLocaleString()}`, tone: 'debit' };
  }
  if (item.result === 'won') {
    return { text: 'Won', tone: 'credit' };
  }
  if (item.result === 'tie') {
    return { text: 'Tie', tone: 'neutral' };
  }
  if (item.result === 'lost') {
    return { text: 'Played', tone: 'neutral' };
  }
  return { text: item.xpDelta > 0 ? `+${item.xpDelta} XP` : 'Logged', tone: 'neutral' };
}

export function formatTransactionTime(isoDate: string): string {
  const d = new Date(isoDate);
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}
