import type { AiBudgetStatus } from '../shared/contracts';
import { aiPricing } from './analytics';
import type { Database } from './store';

const DEFAULT_DAILY_CALL_LIMIT = 1_000;
const DEFAULT_DAILY_TOKEN_LIMIT = 2_000_000;

function parseLimit(value: string | undefined, fallback: number | null): number | null {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '0') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function getAiBudgetStatus(
  db: Database,
  now = new Date(),
  ownerUid?: string,
): AiBudgetStatus {
  const today = now.toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const dailyCallLimit = parseLimit(
    process.env.MRI_AI_DAILY_CALL_LIMIT,
    DEFAULT_DAILY_CALL_LIMIT,
  );
  const dailyTokenLimit = parseLimit(
    process.env.MRI_AI_DAILY_TOKEN_LIMIT,
    DEFAULT_DAILY_TOKEN_LIMIT,
  );
  const monthlyCostLimitUsd = parseLimit(process.env.MRI_AI_MONTHLY_COST_LIMIT_USD, null);

  let callsToday = 0;
  let tokensToday = 0;
  let monthInput = 0;
  let monthOutput = 0;
  for (const usage of db.aiUsage) {
    if (ownerUid && usage.aiKeyOwnerUid !== ownerUid) continue;
    if (usage.date === today) {
      callsToday += usage.calls;
      tokensToday += usage.inputTokens + usage.outputTokens;
    }
    if (usage.date.startsWith(month)) {
      monthInput += usage.inputTokens;
      monthOutput += usage.outputTokens;
    }
  }

  const pricing = aiPricing();
  const costThisMonthUsd =
    Math.round(
      ((monthInput / 1_000_000) * pricing.inputPerMTok +
        (monthOutput / 1_000_000) * pricing.outputPerMTok) *
        1_000_000,
    ) / 1_000_000;

  let reason: AiBudgetStatus['reason'] = null;
  if (dailyCallLimit !== null && callsToday >= dailyCallLimit) reason = 'calls';
  else if (dailyTokenLimit !== null && tokensToday >= dailyTokenLimit) reason = 'tokens';
  else if (
    monthlyCostLimitUsd !== null &&
    pricing.configured &&
    costThisMonthUsd >= monthlyCostLimitUsd
  ) {
    reason = 'cost';
  }

  return {
    dailyCallLimit,
    dailyTokenLimit,
    monthlyCostLimitUsd,
    callsToday,
    tokensToday,
    costThisMonthUsd,
    blocked: reason !== null,
    reason,
  };
}

export function aiBudgetBlockedMessage(status: AiBudgetStatus): string {
  if (status.reason === 'calls') return '오늘 AI 호출 한도에 도달했어요.';
  if (status.reason === 'tokens') return '오늘 AI 토큰 한도에 도달했어요.';
  if (status.reason === 'cost') return '이번 달 AI 예산 한도에 도달했어요.';
  return '';
}
