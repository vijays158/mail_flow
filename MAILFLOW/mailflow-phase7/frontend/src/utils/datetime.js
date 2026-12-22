// Helpers for <input type="datetime-local">, which works in the user's LOCAL time
// without a time zone ("2026-12-24T09:30"). We convert to/from Date objects; the API gets UTC ISO strings.

const pad = (n) => String(n).padStart(2, '0');

export function toLocalInputValue(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// "2026-12-24T09:30" is parsed by the browser as local time.
export const fromLocalInputValue = (value) => (value ? new Date(value) : null);

// A sensible default: one hour from now, rounded up to the next 5 minutes.
export function defaultScheduleTime() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5);
  return d;
}

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// "in 2 hours", "in 3 days", "in 45 seconds", "5 minutes ago"
export function relativeTime(date, now = Date.now()) {
  const diff = new Date(date).getTime() - now;
  const abs = Math.abs(diff);
  const units = [
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
    ['second', 1000],
  ];
  const [unit, ms] = units.find(([, size]) => abs >= size) ?? units[3];
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(diff / ms), unit);
}
