/**
 * SETTINGS — `EN · 8b Settings` / `ZH · 8b 设置` (SCRUM-151).
 *
 * ── ⚠️ THE LANGUAGE SWITCHER IS THE POINT OF THIS SCREEN ────────────────────
 * Measured 2026-11-01: `setLocale` was called from **no screen and no component**, so the app was
 * permanently English and a reviewer could not reach 中文 — with every string translated and
 * `check:lib` §15/§16 holding both tables. This screen is where that defect ends.
 *
 * ── ⚠️ EVERY ROW THAT IS NOT BUILT SAYS SO ──────────────────────────────────
 * The board draws a notifications toggle, an analytics toggle, an export row and a policies row.
 * ⚠️ **The analytics toggle is LIVE (SCRUM-251)** — switching it ON records an `analytics` grant
 * through `record_consent()`, and switching it OFF records a **WITHDRAWAL** as a new append-only
 * row; both answers then call `syncTelemetryConsent()` to start or stop Sentry telemetry.
 * ⚠️ **The policies row is now LIVE (SCRUM-271)** — it opens the hosted privacy policy at
 * josspaperar.app/privacy, the page the Play listing and Data Safety declaration point at.
 * ⚠️ The remaining unbuilt rows — notifications, export — have nothing behind them, and ⚠️ a toggle that
 * looks ON and does nothing is the SCRUM-145 defect ("a control that renders, is reachable, and
 * leaves the user stuck"), so they render **disabled and dimmed with `settings.notBuilt`**, which is
 * the same ruling the tab bar made for Store/Profile.
 *
 * ⚠️ **One exception, and it is deliberate:** `Original photos` renders as a plain **statement** — its
 * sub IS the retention policy, which is what the ticket asks to surface. It has no chevron because it
 * has no destination; a chevron is a promise to navigate.
 *
 * ── SIGN OUT ──────────────────────────────────────────────────────────────────
 * The sign-out row opens a `ConfirmCard` and calls `signOutAccount()` (SCRUM-215).
 *
 * ⚠️ **THE DEVICE IS THEN SIGNED OUT, AND STAYS SIGNED OUT** (ADR-004 · **Amendment 2**, 2026-11-08). The
 * owner's ruling: *"the Demo should only be on first install of the App and signing out does not return us
 * to anon status but require a sign in every time."* ⚠️ So this screen lands on **`/account` — the sign-in
 * wall** — and the first version of this row, which re-minted an anonymous identity and showed a fresh
 * demo shrine, was **the MVP's behaviour, not the product's**.
 *
 * ⚠️ **AND IT ERASES NOTHING.** It is NOT `resetIdentity()`: that one deletes and then mints a fresh
 * identity (*"back to first run"*, the only caller of `clearFirstRun()`). ⚠️ Signing out must **not**
 * forget the tutorial record — that flag is exactly what marks this device as past its demo, and clearing
 * it would reopen the anonymous window. The account keeps everything server-side; the email brings it
 * back. ⚠️ `check:lib` asserts the handler calls neither `deleteMyData` nor `clearFirstRun`.

 */

import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { Body } from '@/components/clan-ui';
import { ConfirmCard } from '@/components/confirm-card';
import { DeleteReceiptView } from '@/components/delete-receipt';
import { LocaleToggle } from '@/components/locale-toggle';
import { deleteMyData, resetIdentity, type DeleteReceipt } from '@/lib/account-api';
import { signOutAccount } from '@/lib/account';
import { ACCOUNT_ROUTE } from '@/lib/account-flow';
import { clearCell } from '@/lib/cell';
import { NOTICE_VERSION, readConsentRecords, recordConsent } from '@/lib/consent';
import { consentKindStatus, consentToggleKey, type ConsentKindStatus } from '@/lib/consent-state';
import { resetTelemetryConsent, syncTelemetryConsent } from '@/lib/telemetry';
import { clearFirstRun } from '@/lib/first-run';
import { clearOnboarded } from '@/lib/onboarded';
import {
  getUmpConsentInfo,
  requestConsentInfoUpdate,
  showPrivacyOptionsForm,
  umpPrivacyOptionsRequired,
} from '@/lib/ads-consent';
import { ScreenHud } from '@/components/screen-hud';
import { cancelAllStreakReminders, requestStreakReminderPermission, scheduleStreakReminders, streakReminderOsGranted } from '@/lib/streak-notifications';
import { readRemindersPref, writeRemindersPref } from '@/lib/reminders-pref';
import { remindersEnabled } from '@/lib/streak-reminders';
import { fetchHomeSummary } from '@/lib/home-api';
import { t } from '@/lib/i18n';
import { HUD, SETTINGS_ROW } from '@/lib/profile';
import { brand, fontSize, onColorCream, radius, surface, text, TOUCH_TARGET } from '@/theme/tokens';

/** One Settings row. `onPress` omitted or `disabled` ⇒ the row is DISABLED, never a dead link. */
function SettingRow({
  labelKey,
  subKey,
  onPress,
  danger = false,
  trailing,
  dim = true,
  disabled = false,
  testID,
}: {
  labelKey: string;
  subKey: string;
  onPress?: () => void;
  danger?: boolean;
  trailing?: React.ReactNode;
  /** ⚠️ `false` = the row is inert but NOT dimmed — it carries a live control (the switcher). */
  dim?: boolean;
  /** Renders the row inert with `accessibilityState.disabled`, no chevron and no press feedback. */
  disabled?: boolean;
  testID?: string;
}) {
  const inert = onPress === undefined || disabled;
  const body = (
    <>
      <View style={styles.rowText}>
        <Text numberOfLines={2} style={[styles.rowLabel, danger && styles.danger]}>
          {t(labelKey)}
        </Text>
        <Text style={styles.rowSub}>{t(subKey)}</Text>
      </View>
      {trailing ?? (inert ? null : <Text style={styles.chev}>{'\u203A'}</Text>)}
    </>
  );

  if (inert) {
    return (
      <View
        style={[styles.row, dim && styles.rowDisabled]}
        testID={testID}
        accessibilityState={{ disabled: true }}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(labelKey)}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

function SectionHead({ titleKey }: { titleKey: string }) {
  return <Text style={styles.sectionHead}>{t(titleKey)}</Text>;
}

export default function SettingsScreen() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The counts `delete_my_data()` reported; non-null renders the receipt in place of the settings. */
  const [receipt, setReceipt] = useState<DeleteReceipt | null>(null);
  /** ⚠️ Sign-out keeps its OWN three, so a failed sign-out cannot print the delete's copy (or vice versa). */
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutProblem, setSignOutProblem] = useState<string | null>(null);

  /**
   * Consent row state, read from the server: the notice version decides whether a recorded
   * answer is current. A stale-version answer renders `consent.update` and routes to the
   * re-consent notice, never an ON toggle.
   */
  const [analyticsStatus, setAnalyticsStatus] = useState<ConsentKindStatus>('not_current');
  const [analyticsBusy, setAnalyticsBusy] = useState(false);
  const [remindersOn, setRemindersOn] = useState(false);
  const [remindersOsGranted, setRemindersOsGranted] = useState(false);
  const [remindersBusy, setRemindersBusy] = useState(false);
  useEffect(() => {
    void (async () => {
      const osGranted = await streakReminderOsGranted();
      const prefEnabled = await readRemindersPref();
      setRemindersOsGranted(osGranted);
      setRemindersOn(remindersEnabled(osGranted, prefEnabled));
    })();
  }, []);
  const toggleReminders = useCallback(() => {
    if (remindersBusy) return;
    setRemindersBusy(true);
    void (async () => {
      if (remindersOn) {
        await writeRemindersPref(false);
        await cancelAllStreakReminders();
        setRemindersOn(false);
      } else {
        const granted = await requestStreakReminderPermission();
        setRemindersOsGranted(granted);
        if (granted) {
          await writeRemindersPref(true);
          const home = await fetchHomeSummary();
          if (home.ok && home.data.streakPeriodEndMs != null) {
            await scheduleStreakReminders(home.data.streakPeriodEndMs);
          }
        }
        setRemindersOn(granted);
      }
      setRemindersBusy(false);
    })();
  }, [remindersOn, remindersBusy]);
  const [analyticsProblem, setAnalyticsProblem] = useState<string | null>(null);
  const [adsStatus, setAdsStatus] = useState<ConsentKindStatus>('not_current');
  const [adsBusy, setAdsBusy] = useState(false);
  const [adsProblem, setAdsProblem] = useState<string | null>(null);
  const [umpProblem, setUmpProblem] = useState<string | null>(null);
  const [umpRequired, setUmpRequired] = useState(false);
  const [umpBusy, setUmpBusy] = useState(false);

  const analytics = analyticsStatus === 'granted';
  const analyticsCurrent = analyticsStatus !== 'not_current';
  const ads = adsStatus === 'granted';
  const adsCurrent = adsStatus !== 'not_current';

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        const records = await readConsentRecords();
        if (!live) return;
        setAnalyticsStatus(consentKindStatus(records, 'analytics', NOTICE_VERSION));
        setAdsStatus(consentKindStatus(records, 'ads', NOTICE_VERSION));
      })();
      return () => {
        live = false;
      };
    }, []),
  );

  /**
   * ⚠️⚠️ **WITHDRAWAL IS ITS OWN CALL, AND IT IS A ROW (doc 13 §5).**
   *
   * `record_consent()` is append-only, so switching this OFF does not edit the grant — it appends
   * `granted: false`, and that row is what makes the withdrawal as auditable as the consent. ⚠️ The
   * two branches are written out rather than passed a variable, because a literal `false` here is
   * the thing `check:lib` §34 asserts exists: a UI that can only ever grant is the defect this
   * ticket closed.
   *
   * ⚠️ A failure changes NOTHING on screen and SAYS SO — the toggle must not show a state the
   * server did not record.
   */
  const setAnalyticsConsent = useCallback(() => {
    if (analyticsBusy) return;
    if (!analyticsCurrent) {
      router.push({ pathname: '/onboarding', params: { reconsent: '1' } });
      return;
    }
    void (async () => {
      setAnalyticsBusy(true);
      setAnalyticsProblem(null);
      const result = analytics
        ? await recordConsent('analytics', false, NOTICE_VERSION)
        : await recordConsent('analytics', true, NOTICE_VERSION);
      setAnalyticsBusy(false);
      if (!result.ok) {
        setAnalyticsProblem(t('settings.analyticsFailed'));
        return;
      }
      setAnalyticsStatus(analytics ? 'refused' : 'granted');
      void syncTelemetryConsent().catch(() => {});
    })();
  }, [analytics, analyticsBusy, analyticsCurrent]);

const openPrivacyOptions = useCallback(() => {
    setUmpProblem(null);
    setUmpBusy(true);
    void (async () => {
      const info = await showPrivacyOptionsForm();
      setUmpBusy(false);
      setUmpRequired(info.privacyOptionsRequirementStatus === 'REQUIRED');
      if (info.error) {
        setUmpProblem(info.error);
      }
    })();
  }, []);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        const info = await requestConsentInfoUpdate();
        if (!live) return;
        setUmpRequired(info.privacyOptionsRequirementStatus === 'REQUIRED');
      })();
      return () => {
        live = false;
      };
    }, []),
  );

  const setAdsConsent = useCallback(() => {
    if (adsBusy) return;
    if (!adsCurrent) {
      router.push({ pathname: '/onboarding', params: { reconsent: '1' } });
      return;
    }
    void (async () => {
      setAdsBusy(true);
      setAdsProblem(null);
      const result = ads
        ? await recordConsent('ads', false, NOTICE_VERSION)
        : await recordConsent('ads', true, NOTICE_VERSION);
      setAdsBusy(false);
      if (!result.ok) {
        setAdsProblem(t('settings.adsFailed'));
        return;
      }
      setAdsStatus(ads ? 'refused' : 'granted');
    })();
  }, [ads, adsBusy, adsCurrent]);

  /**
   * ⚠️ "Back to first run" delete order: deleteMyData → clearFirstRun → clearOnboarded → clearCell →
   * resetIdentity → the receipt → `/`. A failed delete stops at step 1 and says so; nothing is
   * half-erased. ⚠️ The receipt renders the counts captured from `deleteMyData()` BEFORE
   * `resetIdentity()` — not a toast, and it is dismissed by the user, never by a timer (WCAG 2.2.1).
   */
  const runDelete = useCallback(() => {
    void (async () => {
      setConfirming(false);
      setBusy(true);
      setProblem(null);

      // ⚠️ `clearOnboarded` MUST precede `resetIdentity()` (ADR-004 · Amendment 2) — it reopens the
      // anonymous window the fresh identity mints into. The sign-out is still required after
      // SCRUM-219's `delete_my_data` removes `auth.users`, because the session is also stored on
      // the device and `ensureAnonymousSession()` would reuse an identity whose row is gone.
      const result = await deleteMyData();
      if (!result.ok) {
        setBusy(false);
        setProblem(t('settings.deleteFailed'));
        return;
      }
      const receiptCounts = result.data;

      // The account's consent rows are removed with the identity — re-evaluate the telemetry gate.
      await resetTelemetryConsent().catch(() => {});

      await clearFirstRun();
      // ⚠️ BEFORE `resetIdentity()`: this is what reopens the anonymous window it mints into.
      await clearOnboarded();
      /**
       * ⚠️ SCRUM-12: drop the cached coarse cell too. It is derived from THIS DEVICE's position
       * and would otherwise be sent by the first burn of the FRESH identity — paying new-ground
       * ×2.0 for ground the erased account already burned, and linking the two identities by
       * accident. It lives in memory only (nothing is persisted), so this is the whole cleanup.
       */
      clearCell();
      await resetIdentity();
      setBusy(false);
      setReceipt(receiptCounts);
    })();
  }, []);

  /**
   * ⚠️ SIGN OUT — and NOTHING here erases: no `deleteMyData`, and deliberately **no `clearFirstRun`**.
   *
   * ⚠️ **THE DEVICE IS LEFT SIGNED OUT** (ADR-004 · Amendment 2): `signOutAccount()` does not mint a
   * replacement identity, and **the sign-in wall takes over** — this navigates to `/account` itself rather
   * than waiting for the root gate, so the wall appears immediately rather than after a frame of shrine.
   * ⚠️ **Do NOT send this to `/`**: the shrine is what a signed-out device must not see, and with no session
   * behind it every panel would render empty and every read would answer `42501`.
   *
   * ⚠️ **And neither `clearFirstRun` nor `clearOnboarded` may appear here.** Those two records are what tell
   * the bootstrap this device is past its demo; clearing either would reopen the anonymous window and hand
   * the user a fresh demo shrine — the exact behaviour the amendment removes. `clearOnboarded` belongs to the
   * DELETE alone, which *is* "back to first run".
   *
   * ⚠️ A failure stops here and SAYS SO. *"You are still signed in"* must never render as if it worked.
   */
  const runSignOut = useCallback(() => {
    void (async () => {
      setConfirmingSignOut(false);
      setSigningOut(true);
      setSignOutProblem(null);

      const result = await signOutAccount();
      if (!result.ok) {
        setSigningOut(false);
        setSignOutProblem(t('settings.signOutFailed'));
        return;
      }
      // Signed out: close the Sentry client and re-read consent for the next identity.
      await resetTelemetryConsent().catch(() => {});
      /**
       * ⚠️ SCRUM-12: a different account may sign in on this device next, and a cached cell would
       * let that account claim new-ground ×2.0 for ground this one already burned. ⚠️ This is NOT
       * "erasing" anything — the cell is a position, not a record — so it belongs on the sign-out
       * path even though `check:lib` forbids the delete's own helpers here.
       */
      clearCell();
      /** ⚠️ The SIGN-IN WALL, not the shrine: the device is signed out and stays that way. */
      router.replace(ACCOUNT_ROUTE);
      setSigningOut(false);
    })();
  }, []);

  if (receipt !== null) {
    return <DeleteReceiptView receipt={receipt} onContinue={() => router.replace('/')} />;
  }

  return (
    <View style={styles.screen}>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SectionHead titleKey="settings.general" />

        {/* ⚠️ THE SWITCHER — the reason this screen exists.
            ⚠️ NO `onPress`: the row itself is inert and `dim={false}` so it does not read as
            disabled. The TOGGLE is the control. Giving the row a no-op handler would draw a `›`
            and a press ripple for a tap that does nothing — the SCRUM-145 defect. */}
        <SettingRow
          labelKey="settings.language"
          subKey="settings.languageSub"
          dim={false}
          testID="settings-language"
          trailing={<LocaleToggle />}
        />

        <SettingRow
          labelKey="settings.notifications"
          subKey={
            remindersOn
              ? 'settings.notificationsSub'
              : remindersOsGranted
                ? 'settings.notificationsOffByChoice'
                : 'settings.notificationsOff'
          }
          dim={false}
          testID="settings-notifications"
          trailing={
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: remindersOn, disabled: remindersBusy }}
              accessibilityLabel={t('settings.notifications')}
              testID="settings-notifications-toggle"
              onPress={toggleReminders}
              style={({ pressed }) => [styles.switchTarget, pressed && styles.pressed]}
            >
              <View style={[styles.switchTrack, remindersOn && styles.switchTrackOn]}>
                <Text style={[styles.switchLabel, remindersOn && styles.switchLabelOn]}>
                  {t(remindersOn ? 'consent.on' : 'consent.off')}
                </Text>
              </View>
            </Pressable>
          }
        />

        <SectionHead titleKey="settings.privacy" />

        {/* ⚠️ A STATEMENT, not a destination — its sub IS the retention policy. No chevron. */}
        <SettingRow labelKey="settings.retention" subKey="settings.retentionSub" testID="settings-retention" />
        {/* ⚠️ LIVE as of SCRUM-251 — the SERVER records the answer, and switching it OFF is a
            withdrawal. ⚠️ NO `onPress` on the row: like the language switcher, the row is inert and
            the TOGGLE is the control, so a tap cannot draw a chevron for something it does not do. */}
        <SettingRow
          labelKey="settings.analytics"
          subKey={analyticsCurrent ? 'settings.analyticsSub' : 'settings.consentStale'}
          dim={false}
          testID="settings-analytics"
          trailing={
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: analytics, disabled: analyticsBusy }}
              accessibilityLabel={t('settings.analytics')}
              testID="settings-analytics-toggle"
              onPress={setAnalyticsConsent}
              style={({ pressed }) => [styles.switchTarget, pressed && styles.pressed]}
            >
              <View style={[styles.switchTrack, analytics && styles.switchTrackOn]}>
                <Text style={[styles.switchLabel, analytics && styles.switchLabelOn]}>
                  {t(consentToggleKey(analyticsStatus))}
                </Text>
              </View>
            </Pressable>
          }
        />
        <SettingRow
          labelKey="settings.ads"
          subKey={adsCurrent ? 'settings.adsSub' : 'settings.consentStale'}
          dim={false}
          testID="settings-ads"
          trailing={
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: ads, disabled: adsBusy }}
              accessibilityLabel={t('settings.ads')}
              testID="settings-ads-toggle"
              onPress={setAdsConsent}
              style={({ pressed }) => [styles.switchTarget, pressed && styles.pressed]}
            >
              <View style={[styles.switchTrack, ads && styles.switchTrackOn]}>
                <Text style={[styles.switchLabel, ads && styles.switchLabelOn]}>
                  {t(consentToggleKey(adsStatus))}
                </Text>
              </View>
            </Pressable>
          }
        />
        {umpRequired ? (
          <SettingRow
            labelKey="settings.privacyOptions"
            subKey="settings.privacyOptionsSub"
            dim={false}
            testID="settings-privacy-options"
            onPress={openPrivacyOptions}
            disabled={umpBusy}
            trailing={
              <Text style={styles.switchLabel}>{umpBusy ? '…' : '›'}</Text>
            }
          />
        ) : null}
        {umpProblem ? (
          <Text style={styles.problem} testID="settings-privacy-options-problem">
            {umpProblem}
          </Text>
        ) : null}

        <SettingRow
          labelKey="settings.deleteAll"
          subKey="settings.deleteAllSub"
          danger
          testID="settings-delete"
          onPress={() => setConfirming(true)}
        />

        {/* ⚠️ LIVE as of SCRUM-271 — opens the hosted policy at josspaperar.app/privacy, the same
            page the Play listing and Data Safety declaration point at. The sub names the
            destination, not `settings.notBuilt`. */}
        <SettingRow
          labelKey="settings.policies"
          subKey="settings.policiesSub"
          testID="settings-policies"
          onPress={() => void Linking.openURL('https://josspaperar.app/privacy')}
        />

        {/* ⚠️ LIVE as of SCRUM-215 — the sub names the consequence, not `settings.notBuilt`. */}
        <SettingRow
          labelKey="settings.signOut"
          subKey="settings.signOutSub"
          testID="settings-signout"
          disabled={signingOut}
          onPress={() => {
            if (signingOut) return;
            setSignOutProblem(null);
            setConfirmingSignOut(true);
          }}
        />

        {busy ? <Body>{t('settings.deleting')}</Body> : null}
        {signingOut ? <Body>{t('settings.signingOut')}</Body> : null}
        {/* ⚠️ The server's refusal is NOT shown raw here: the only refusals are the rate limit and a
            network failure, and both mean the same thing to the user — nothing was erased. */}
        {problem ? (
          <Text style={styles.problem} testID="settings-problem">
            {problem}
          </Text>
        ) : null}
        {/* ⚠️ A FAILED SIGN-OUT IS ITS OWN LINE. Reusing `settings-problem` would let a failed sign-out
            print the delete's copy, which claims data was erased — the opposite of what happened. */}
        {signOutProblem ? (
          <Text style={styles.problem} testID="settings-signout-problem">
            {signOutProblem}
          </Text>
        ) : null}
        {/* ⚠️ Its OWN line: a refused consent write must not read like a refused delete. */}
        {analyticsProblem ? (
          <Text style={styles.problem} testID="settings-analytics-problem">
            {analyticsProblem}
          </Text>
        ) : null}
        {adsProblem ? (
          <Text style={styles.problem} testID="settings-ads-problem">
            {adsProblem}
          </Text>
        ) : null}
      </ScrollView>

      <ScreenHud titleKey="settings.title" backTestID="settings-back" titleTestID="settings-title" band />

      <ConfirmCard
        visible={confirming}
        title={t('settings.deleteTitle')}
        body={t('settings.deleteBody')}
        confirmLabel={t('settings.deleteConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={runDelete}
        onCancel={() => setConfirming(false)}
      />

      {/* ⚠️ A second card, not a shared one: the two actions differ in exactly the way a user must not
          confuse — one erases the account's data, the other leaves it. */}
      <ConfirmCard
        visible={confirmingSignOut}
        title={t('settings.signOutTitle')}
        body={t('settings.signOutBody')}
        confirmLabel={t('settings.signOutConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={runSignOut}
        onCancel={() => setConfirmingSignOut(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: surface.paper },
  content: { paddingTop: HUD.touch.y + HUD.touch.size + 15, paddingHorizontal: SETTINGS_ROW.x, paddingBottom: 40 },
  sectionHead: {
    color: text.inkSoft,
    fontSize: fontSize.caption.at390,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 20,
    marginBottom: 8,
  },
  row: {
    minHeight: SETTINGS_ROW.h,
    borderRadius: SETTINGS_ROW.radius,
    backgroundColor: surface.row,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: SETTINGS_ROW.labelDx,
    paddingRight: 12,
    marginBottom: 8,
  },
  /** ⚠️ Dimmed, not hidden — the row is a real feature that is simply not built (the tab-bar rule). */
  rowDisabled: { opacity: 0.45 },
  rowText: { flex: 1, paddingVertical: 10 },
  rowLabel: { color: text.ink, fontSize: fontSize.bodyLg.at390, fontWeight: '700' },
  rowSub: { color: text.inkSoft, fontSize: fontSize.caption.at390, marginTop: 2 },
  danger: { color: text.cinnabar },
  chev: { color: text.inkSoft, fontSize: 20, fontWeight: '700', width: 24, textAlign: 'center' },
  /** The switch's tap target: a `TOUCH_TARGET` box around the visible track. */
  switchTarget: {
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
  },
  /**
   * The visible switch track — a 64×32 pill. `surface.paperDeep` is the OFF fill,
   * `brand.cinnabar` the ON fill.
   */
  switchTrack: {
    minWidth: 64,
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: surface.paperDeep,
  },
  switchTrackOn: { backgroundColor: brand.cinnabar },
  switchLabel: { color: text.inkSoft, fontSize: fontSize.caption.at390, fontWeight: '700' },
  switchLabelOn: { color: onColorCream },
  problem: { color: brand.cinnabar, fontWeight: '700', marginTop: 8 },
  pressed: { opacity: 0.75 },
});

