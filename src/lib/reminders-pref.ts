/**
 * reminders-pref.ts — the stored streak-reminder opt-in flag.
 *
 * One boolean in AsyncStorage: whether the user has switched streak reminders
 * on. The permission predicate is `remindersEnabled()` in streak-reminders.ts.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

/** The one key this module owns. */
export const REMINDERS_PREF_KEY = 'josspaperar.reminders.enabled';

/**
 * The stored opt-in flag. A missing or unreadable record means NOT opted in.
 */
export async function readRemindersPref(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(REMINDERS_PREF_KEY)) === 'true';
  } catch {
    return false;
  }
}

/**
 * Store the opt-in flag. Best-effort: a failed write leaves the previous value.
 */
export async function writeRemindersPref(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(REMINDERS_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // The in-memory choice still applies for this run.
  }
}
