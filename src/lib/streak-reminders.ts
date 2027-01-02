/**
 * streak-reminders.ts — pure scheduling rules for streak reminders.
 *
 * Exports the three reminder offsets (12h, 4h, 1h before expiry), the pure
 * schedule computation, deterministic notification ids, the copy-key mapping,
 * and the permission predicate.
 */

/** The three offsets, in hours before expiry. */
export const REMINDER_OFFSETS_HOURS = [12, 4, 1] as const;

/** Milliseconds in one hour. */
const HOUR_MS = 60 * 60 * 1000;

/**
 * A scheduled reminder: the offset it belongs to and the epoch ms it fires at.
 */
export interface ScheduledReminder {
  readonly offsetHours: number;
  readonly fireAt: number;
}

/**
 * Compute the reminders to schedule for a streak expiry (`expiryMs`, epoch ms).
 *
 * Pure: no I/O and no clock read; `nowMs` is injected. Returns only the offsets
 * whose fire time is still in the future. An expiry at or before `nowMs`
 * returns an empty list.
 */
export function scheduleReminders(
  expiryMs: number,
  nowMs: number = Date.now(),
): ScheduledReminder[] {
  if (!Number.isFinite(expiryMs) || !Number.isFinite(nowMs)) return [];
  if (expiryMs <= nowMs) return [];

  const out: ScheduledReminder[] = [];
  for (const hours of REMINDER_OFFSETS_HOURS) {
    const fireAt = expiryMs - hours * HOUR_MS;
    if (fireAt <= nowMs) continue;
    out.push({ offsetHours: hours, fireAt });
  }
  return out;
}

/**
 * The notification identifier for one reminder: derived from the expiry instant
 * and the offset.
 */
export function reminderId(expiryMs: number, offsetHours: number): string {
  return `streak-reminder:${expiryMs}:${offsetHours}h`;
}

/**
 * The three notification identifiers for a streak expiry.
 */
export function reminderIdsFor(expiryMs: number): string[] {
  return REMINDER_OFFSETS_HOURS.map((h) => reminderId(expiryMs, h));
}

/**
 * The copy key for each reminder offset.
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
 * Whether reminders are enabled: the OS permission is granted AND the user has
 * opted in. An OS denial overrides any stored preference.
 */
export function remindersEnabled(osGranted: boolean, userPreference: boolean): boolean {
  return osGranted && userPreference;
}
