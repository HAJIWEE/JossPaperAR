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
 * ⚠️ **The analytics toggle is now LIVE (SCRUM-251)** — but it is a **consent record, not a data
 * pipeline**: switching it ON records the answer through `record_consent()`, and switching it OFF
 * records a **WITHDRAWAL** as a new append-only row (doc 13 §5: withdrawal must be as auditable as
 * granting). No analytics SDK exists, so the toggle still sends nothing anywhere.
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
 * ── ⚠️ SIGN OUT — THE ROW THAT WAS DRAWN, REACHABLE AND DEAD (SCRUM-215) ─────
 * Built 2026-11-08. It had rendered **disabled with `settings.notBuilt`** since SCRUM-151, which was
 * correct while nothing was behind it: a live-looking control with no behaviour is the SCRUM-145 defect.
 * ⚠️ But it left the account flow **one-way on glass** — a device could take on an email account and never
 * leave it, so the email-link path could not be retested without wiping the install. The row now opens a
 * `ConfirmCard` and calls `signOutAccount()`.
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
import { router } from 'expo-router';

import { Body } from '@/components/clan-ui';
import { ConfirmCard } from '@/components/confirm-card';
import { LocaleToggle } from '@/components/locale-toggle';
import { deleteMyData, resetIdentity } from '@/lib/account-api';
import { signOutAccount } from '@/lib/account';
import { ACCOUNT_ROUTE } from '@/lib/account-flow';
import { clearCell } from '@/lib/cell';
import { NOTICE_VERSION, readConsent, recordConsent } from '@/lib/consent';
import { clearFirstRun } from '@/lib/first-run';
import { clearOnboarded } from '@/lib/onboarded';
import { ScreenHud } from '@/components/screen-hud';
import { t } from '@/lib/i18n';
import { HUD, SETTINGS_ROW } from '@/lib/profile';
import { brand, fontSize, onColorCream, radius, surface, text } from '@/theme/tokens';

/** One Settings row. `onPress` omitted ⇒ the row is DISABLED, never a dead link. */
function SettingRow({
  labelKey,
  subKey,
  onPress,
  danger = false,
  trailing,
  dim = true,
  testID,
}: {
  labelKey: string;
  subKey: string;
  onPress?: () => void;
  danger?: boolean;
  trailing?: React.ReactNode;
  /** ⚠️ `false` = the row is inert but NOT dimmed — it carries a live control (the switcher). */
  dim?: boolean;
  testID?: string;
}) {
  const inert = onPress === undefined;
  const body = (
    <>
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={[styles.rowLabel, danger && styles.danger]}>
          {t(labelKey)}
        </Text>
        <Text numberOfLines={1} style={styles.rowSub}>
          {t(subKey)}
        </Text>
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
  /** ⚠️ Sign-out keeps its OWN three, so a failed sign-out cannot print the delete's copy (or vice versa). */
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutProblem, setSignOutProblem] = useState<string | null>(null);

  /**
   * ⚠️ **SCRUM-251 — the analytics answer, read from the SERVER, never from a local flag.**
   * `readConsent()` returns `ConsentState` (a plain `kind → boolean` map); `state.analytics`
   * absent means *not asked yet*, which the toggle shows as OFF (doc 13 §5: analytics is
   * opt-IN, default OFF). ⚠️ A failed read is also OFF — the UI must never show a consent
   * that is not on file.
   */
  const [analytics, setAnalytics] = useState(false);
  const [analyticsBusy, setAnalyticsBusy] = useState(false);
  const [analyticsProblem, setAnalyticsProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const state = await readConsent();
      if (!live) return;
      setAnalytics(state.analytics === true);
    })();
    return () => {
      live = false;
    };
  }, []);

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
      setAnalytics(!analytics);
    })();
  }, [analytics, analyticsBusy]);

  /**
   * ⚠️ THE ORDER MATTERS, AND IT IS THE WHOLE OF "back to first run":
   *   1. delete — and only continue if the SERVER says it went through;
   *   2. forget the tutorial record, so the walkthrough replays;
   *   3. sign out and mint a FRESH identity (the RPC cannot remove `auth.users`);
   *   4. land on the shrine, which is clan-less — the first-run fork.
   * ⚠️ A failed delete stops at step 1 and says so. Nothing is half-erased.
   */
  const runDelete = useCallback(() => {
    void (async () => {
      setConfirming(false);
      setBusy(true);
      setProblem(null);

      /**
       * ⚠️ ORDER MATTERS, AND IT IS THE WHOLE OF "back to first run":
       *   1. delete — and only continue if the SERVER says it went through;
       *   2. forget the first-run record, so the walkthrough replays;
       *   3. ⚠️ **forget the ONBOARDED record too** (ADR-004 · Amendment 2) — this is what reopens the
       *      anonymous window, and it MUST happen before step 4 re-mints, or the delete would sign out and
       *      then demand a sign-in from someone who has just erased their account;
       *   4. sign out and mint a FRESH identity — ⚠️ **NOT because the RPC "cannot remove `auth.users`":
     *      since SCRUM-219 it does** (`20261115120000`), and `auth.sessions` cascades with it. The sign-out
     *      is still required, because the session is also stored ON THE DEVICE and
     *      `ensureAnonymousSession()` would otherwise reuse an identity whose row no longer exists;
       *   5. land on the shrine, which is clan-less — the first-run fork.
       * ⚠️ A failed delete stops at step 1 and says so. Nothing is half-erased.
       */
      const result = await deleteMyData();
      if (!result.ok) {
        setBusy(false);
        setProblem(t('settings.deleteFailed'));
        return;
      }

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
      router.replace('/');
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
      setSigningOut(false);
      if (!result.ok) {
        setSignOutProblem(t('settings.signOutFailed'));
        return;
      }
      /**
       * ⚠️ SCRUM-12: a different account may sign in on this device next, and a cached cell would
       * let that account claim new-ground ×2.0 for ground this one already burned. ⚠️ This is NOT
       * "erasing" anything — the cell is a position, not a record — so it belongs on the sign-out
       * path even though `check:lib` forbids the delete's own helpers here.
       */
      clearCell();
      /** ⚠️ The SIGN-IN WALL, not the shrine: the device is signed out and stays that way. */
      router.replace(ACCOUNT_ROUTE);
    })();
  }, []);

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

        <SettingRow labelKey="settings.notifications" subKey="settings.notBuilt" testID="settings-notifications" />

        <SectionHead titleKey="settings.privacy" />

        {/* ⚠️ A STATEMENT, not a destination — its sub IS the retention policy. No chevron. */}
        <SettingRow labelKey="settings.retention" subKey="settings.retentionSub" testID="settings-retention" />
        {/* ⚠️ LIVE as of SCRUM-251 — the SERVER records the answer, and switching it OFF is a
            withdrawal. ⚠️ NO `onPress` on the row: like the language switcher, the row is inert and
            the TOGGLE is the control, so a tap cannot draw a chevron for something it does not do. */}
        <SettingRow
          labelKey="settings.analytics"
          subKey="settings.analyticsSub"
          dim={false}
          testID="settings-analytics"
          trailing={
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: analytics, disabled: analyticsBusy }}
              accessibilityLabel={t('settings.analytics')}
              testID="settings-analytics-toggle"
              onPress={setAnalyticsConsent}
              style={[styles.switch, analytics && styles.switchOn]}
            >
              <Text style={[styles.switchLabel, analytics && styles.switchLabelOn]}>
                {t(analytics ? 'consent.on' : 'consent.off')}
              </Text>
            </Pressable>
          }
        />
        <SettingRow labelKey="settings.export" subKey="settings.notBuilt" testID="settings-export" />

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
          onPress={() => {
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
  /**
   * ⚠️ The consent toggle — the pill shape the app already uses (`radius.pill` geometry, expressed
   * as a half-height radius so it stays a pill at any scale). `surface.paperDeep` is the OFF track,
   * `brand.cinnabar` the ON fill, which is the same on/off language `LocaleToggle` speaks.
   */
  switch: {
    minWidth: 64,
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: surface.paperDeep,
  },
  switchOn: { backgroundColor: brand.cinnabar },
  switchLabel: { color: text.inkSoft, fontSize: fontSize.caption.at390, fontWeight: '700' },
  switchLabelOn: { color: onColorCream },
  problem: { color: brand.cinnabar, fontWeight: '700', marginTop: 8 },
  pressed: { opacity: 0.75 },
});

