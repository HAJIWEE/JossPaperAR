/**
 * streak-reminders.ts — the PURE rules for streak reminder scheduling.
 *
 * ⚠️ THREE reminders, and only three: 12h, 4h and 1h before the streak expires.
 * No aggression, no escalation, no fourth. The number is a decision, not a
 * default — adding another offset requires a PM ruling, not a line edit.
 *
 * ⚠️ THE EXPIRY IS THE SERVER'S. The client schedules against the instant
 * the server reported (the streak's `period_end`), never a device-local
 * guess. A device that guesses the deadline from its own clock is the bug
 * this module exists to prevent.
 *
 * ⚠️ NEVER IN THE PAST. An offset that is already behind the clock is dropped
 * rather than scheduled with a negative delay — a notification that fires
 * immediately on schedule is worse than no notification at all.
 *
 * ⚠️ CANCEL ON BURN. A reminder that fires after the user already burned is
 * the failure that loses trust. The scheduler computes the set; the caller
 * cancels by id when a burn completes. `cancelReminderIds` is the contract.
 */

/** The three offsets, in hours before expiry. Fixed — do not append. */
export const REMINDER_OFFSETS_HOURS = [12, 4, 1] as const;

/** Milliseconds in one hour. */
const HOUR_MS = 60 * 60 * 1000;

/**
 * A scheduled reminder: when it fires (epoch ms) and which offset it is.
 * `offsetHours` is the human-readable label; `fireAt` is the absolute instant
 * the OS should fire at.
 */
export interface ScheduledReminder {
  readonly offsetHours: number;
  readonly fireAt: number;
}

/**
 * Compute the reminders to schedule for a streak expiry.
 *
 * Pure: no I/O, no clock read, no native calls. `now` is injected so the
 * "never in the past" rule is testable without mocking `Date.now()`.
 *
 * Returns only the offsets that are still in the future. An expiry that has
 * already passed yields an empty list — no reminders, no crash.
 */
export function scheduleReminders(
  expiryMs: number,
  nowMs: number = Date.now(),
): ScheduledReminder[] {
  if (!Number.isFinite(expiryMs) || !Number.isFinite(nowMs)) return [];
  // An expired streak has no window to remind about.
  if (expiryMs <= nowMs) return [];

  const out: ScheduledReminder[] = [];
  for (const hours of REMINDER_OFFSETS_HOURS) {
    const fireAt = expiryMs - hours * HOUR_MS;
    // ⚠️ Never in the past. Drop rather than schedule a negative delay.
    if (fireAt <= nowMs) continue;
    out.push({ offsetHours: hours, fireAt });
  }
  return out;
}

/**
 * The notification identifier a reminder is scheduled under.
 *
 * ⚠️ Deterministic from the expiry instant so a re-schedule for the same
 * expiry cancels the old set rather than duplicating it. The offset is part of
 * the id so all three are independently addressable for cancellation.
 */
export function reminderId(expiryMs: number, offsetHours: number): string {
  return `streak-reminder:${expiryMs}:${offsetHours}h`;
}

/**
 * All three ids for a given expiry — the set the caller cancels on burn.
 */
export function reminderIdsFor(expiryMs: number): string[] {
  return REMINDER_OFFSETS_HOURS.map((h) => reminderId(expiryMs, h));
}

/**
 * The copy key each offset maps to — the single source for the notification
 * text. Referenced here (not just in the UI) so the copy gate sees it as live.
 */
export const OFFSET_TO_KEY = {
  12: 'reminders.in12',
  4: 'reminders.in4',
  1: 'reminders.in1',
} as const;

/**
 * The notification copy key for an offset, or `null` for an unlisted offset.
 */
export function reminderKeyFor(offsetHours: number): string | null {
  return OFFSET_TO_KEY[offsetHours as keyof typeof OFFSET_TO_KEY] ?? null;
}

/**
 * Whether a permission denial leaves the app in a safe state.
 *
 * ⚠️ Declining must never strand the user or nag. This predicate is the
 * contract the UI checks before showing any "reminders on" affordance: if the
 * OS permission is denied, the affordance must read "off" regardless of any
 * stored preference, and no dead end may appear.
 */
export function remindersEnabled(osGranted: boolean, userPreference: boolean): boolean {
  // The OS permission is authoritative. A stored preference cannot override a
  // denial — that is the "reminders on over a denied permission" defect.
  return osGranted && userPreference;
}
