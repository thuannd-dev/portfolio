/**
 * Formats an ISO calendar date string (YYYY-MM-DD) deterministically in UTC so
 * SSR HTML and client hydration render the exact same date across all timezones.
 */
export function formatCalendarDate(
  isoDate: string,
  month: 'short' | 'long' = 'short'
): string {
  const [year, monthNum, day] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month,
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNum - 1, day)));
}
