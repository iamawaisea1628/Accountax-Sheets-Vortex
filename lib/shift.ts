// Shifts follow Pakistan time (Asia/Karachi):
//   12 AM – 8 AM  Morning
//    8 AM – 4 PM  Evening
//    4 PM – 12 AM Night
// The date is the calendar date in Pakistan, so 12–8 AM Morning belongs to the new day.
const TZ = "Asia/Karachi";
const ORDER = ["morning", "evening", "night"];

/** Current date (YYYY-MM-DD) and hour (0–23) in Pakistan time. */
export function pkNow(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

export const shiftForHour = (hour: number) => (hour < 8 ? "Morning" : hour < 16 ? "Evening" : "Night");

/** The shift running now, as spelled in the app's shift list. Falls back to the first shift. */
export function currentShift(shifts: string[], d = new Date()) {
  const want = shiftForHour(pkNow(d).hour).toLowerCase();
  return shifts.find((s) => s.trim().toLowerCase() === want) ?? shifts[0] ?? "";
}

/** Order of a shift within a day (Morning 0, Evening 1, Night 2); -1 if it is not one of these. */
export const shiftRank = (shift: string) => ORDER.indexOf(shift.trim().toLowerCase());

/** True when date + shift is earlier than the shift running now. */
export function isPastShift(date: string, shift: string, d = new Date()) {
  const now = pkNow(d);
  if (date < now.date) return true;
  if (date > now.date) return false;
  const r = shiftRank(shift);
  return r >= 0 && r < shiftRank(shiftForHour(now.hour));
}
