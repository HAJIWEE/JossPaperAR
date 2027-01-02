/**
 * streak-notifications.ts — the expo-notifications side of streak reminders.
 *
 * Schedules and cancels the reminder notifications computed by
 * `streak-reminders.ts`, and reads/requests the OS notification permission.
 */
import * as Notifications from 'expo-notifications';

import { reminderIdsFor, reminderId, reminderKeyFor, scheduleReminders, remindersEnabled } from './streak-reminders';
import { readRemindersPref } from './reminders-pref';
import { t } from './i18n';

/** The identifier prefix every streak reminder id carries. */
const REMINDER_ID_PREFIX = 'streak-reminder:';

/**
 * Install the notification handler for foreground presentation. Idempotent.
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
 * Ask the OS for notification permission. Returns whether it is granted.
 */
export async function requestStreakReminderPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/**
 * Schedule the reminders for a streak expiry (`expiryMs`, epoch ms).
 *
 * Does nothing unless OS permission is granted AND the stored opt-in flag is
 * set (`remindersEnabled`). Returns the identifiers actually scheduled.
 */
export async function scheduleStreakReminders(expiryMs: number): Promise<string[]> {
  const osGranted = (await Notifications.getPermissionsAsync()).granted;
  const prefEnabled = await readRemindersPref();
  if (!remindersEnabled(osGranted, prefEnabled)) return [];

  const reminders = scheduleReminders(expiryMs, Date.now());
  const scheduled: string[] = [];
  for (const r of reminders) {
    const copyKey = reminderKeyFor(r.offsetHours);
    if (copyKey === null) continue;
    const id = reminderId(expiryMs, r.offsetHours);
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
 * Cancel the three reminder notifications for a streak expiry.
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
 * Cancel every scheduled streak reminder notification (any expiry).
 */
export async function cancelAllStreakReminders(): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (typeof n.identifier === 'string' && n.identifier.startsWith(REMINDER_ID_PREFIX)) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
  } catch {
    // Best-effort.
  }
}

/**
 * Whether the OS currently grants notification permission.
 */
export async function streakReminderOsGranted(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}
