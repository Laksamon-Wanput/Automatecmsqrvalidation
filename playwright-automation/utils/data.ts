import cms from '../test-data/cms.json';
import type { DateRange } from '../pages/UserFormPage';

/**
 * Unique email for accounts created by the tests.
 * Set NEW_USER_EMAIL_DOMAIN in .env to an inbox domain you control — the CMS sends a real invite.
 */
export function uniqueEmail(tag: string): string {
  const domain = process.env.NEW_USER_EMAIL_DOMAIN || 'example.com';
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return `qa-auto-${tag}-${stamp}@${domain}`.toLowerCase();
}

export function defaultDateRange(): DateRange {
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  return {
    start: new Date(now + cms.dateRange.startOffsetDays * day),
    end: new Date(now + cms.dateRange.endOffsetDays * day),
  };
}

export { cms };
