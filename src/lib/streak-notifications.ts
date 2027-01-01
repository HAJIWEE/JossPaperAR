/**
 * streak-notifications.ts — the NATIVE wiring for streak reminders.
 *
 * ⚠️ THREE reminders, and only three: 12h, 4h and 1h before the streak expires.
 * The offsets and the pure scheduling rules live in `streak-reminders.ts`; this
 * module is the device side that calls expo-notifications.
 *
 * ⚠️ THE EXPIRY IS THE SERVER'S. Callers pass the `period_end` epoch ms that
 * home_summary returned — never a device-local guess.
 *
 * ⚠️ CANCEL ON BURN. `cancelStreakReminders(expiryMs)` cancels exactly the
 * three ids `reminderIdsFor(expiryMs)` produces. A reminder that fires after a
 * burn is the failure that loses trust — the caller invokes this on a successful
 * burn receipt, and proves the cancel via the OS's scheduled-notifications list.
 */
import * as Notifications from 'expo-notifications';

import { reminderIdsFor, reminderId, scheduleReminders, remindersEnabled } from './streak-reminders';
import { t, localized } from './i18n';

/**
 * Ensure the notification handler is configured so reminders surface as alerts.
 * Idempotent — safe to call on app boot.
 */
export function configureStreakNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/**
 * Ask for permission with a reason. Returns whether the OS granted it.
 *
 * ⚠️ Permission is asked at the moment it makes sense (here, when the user
 * opts in via settings), NOT on first launch and NOT by a popup with no context.
 * Declining leaves the app fully usable — no dead end, no nagging.
 */
export async function requestStreakReminderPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/**
 * Schedule the (up to three) reminders for a streak expiry.
 *
 * Pure-ish: the offsets come from `scheduleReminders`; this only performs the
 * native calls. Returns the ids actually scheduled (subset of the three).
 */
export async function scheduleStreakReminders(expiryMs: number): Promise<string[]> {
  const osGranted = (await Notifications.getPermissionsAsync()).granted;
  if (!remindersEnabled(osGranted, true)) return [];

  const reminders = scheduleReminders(expiryMs, Date.now());
  const scheduled: string[] = [];
  for (const r of reminders) {
    const id = reminderId(expiryMs, r.offsetHours);
    const copyKey = `reminders.in${r.offsetHours}`;
    const body = t(copyKey as never);
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title: body, body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.fireAt) },
      });
      scheduled.push(id);
    } catch {
      // Scheduling must never crash the ritual path.
    }
  }
  return scheduled;
}

/**
 * Cancel the reminders for a streak expiry — the set the caller cancels on burn.
 * Proven by reading the OS's scheduled list afterwards.
 */
export async function cancelStreakReminders(expiryMs: number): Promise<void> {
  const ids = reminderIdsFor(expiryMs);
  for (const id of ids) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // Best-effort; a missing id is not an error.
    }
  }
}

/**
 * Cancel every scheduled streak reminder (any expiry). Used on a successful burn,
 * where the streak's period_end changes — the old set must not survive.
 */
export async function cancelAllStreakReminders(): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (typeof n.identifier === 'string' && n.identifier.startsWith('streak-reminder:')) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
  } catch {
    // Best-effort.
  }
}
/**
 * Whether the OS currently grants notification permission — authoritative.
 * The UI shows "reminders on" only when this is true AND the user opted in.
 */
export async function streakReminderOsGranted(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}
