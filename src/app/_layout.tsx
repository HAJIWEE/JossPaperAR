/**
 * ⚠️ FIRST IMPORT, ON PURPOSE — it must not be reordered.
 *
 * It installs `expo-blob`'s Blob as `globalThis.Blob` (module side effect). That
 * is what switches `expo/fetch`'s `Response.blob()` off React Native's Blob
 * (native blob store + base64) and onto a native byte read. `isReactNativeBlobGlobal()`
 * is evaluated per `.blob()` call, so this only has to land before the first one —
 * and this file is the earliest app code there is. See `src/lib/blob-polyfill.ts`.
 */
import '@/lib/blob-polyfill';

import { Stack, router, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Sentry from '@sentry/react-native';

import { LocaleProvider } from '@/components/locale-provider';
import { ACCOUNT_ROUTE } from '@/lib/account-flow';
import { NOTICE_VERSION, readConsentRecords, wasReconsentAnswered } from '@/lib/consent';
import { INTRO_ROUTE, ROOT_ROUTE, consentNeedsReprompt, shouldShowIntro } from '@/lib/intro';
import { useFeatureFlags } from '@/lib/feature-flags-hook';
import { readIntroSeen } from '@/lib/intro-seen';
import { requestConsentInfoUpdate } from '@/lib/ads-consent';
import { SIGN_IN_REQUIRED, ensureAnonymousSession } from '@/lib/session';
import { configureStreakNotifications } from '@/lib/streak-notifications';
import { syncTelemetryConsent } from '@/lib/telemetry';
import { surface } from '@/theme/tokens';

/** Foreground notification presentation handler — installed once at startup. */
configureStreakNotifications();

/**
 * ⚠️ Call `preventAutoHideAsync` at module scope, not inside a hook (SCRUM-172). The splash must
 * stay up until the shrine's first frame commits, and the SDK requires the call in global scope
 * because a `useEffect` can run after the splash has already hidden — the flash it exists to prevent.
 *
 * ⚠️ Not awaited, and the rejection is swallowed: a device where the native module misbehaves must
 * still boot. The splash is a **cover, never a gate**.
 */
void SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * ⚠️ **HIDE IT ONCE THE TREE HAS PAINTED — AND NEVER ON THE SESSION (SCRUM-172).**
 *
 * ⚠️⚠️ **THE CONSTRAINT THIS TICKET NAMES.** `RootLayout` fires `ensureAnonymousSession()` and
 * deliberately does **not** block the app on it (ADR-004: a slow bootstrap must be un-warm, never
 * fatal). **So the splash must not become a gate on that call** — a cover that waited for the
 * session would hold the splash through a slow network and hold it *forever* on a failed one.
 *
 * ✅ **This hook touches nothing but the splash.** It has no dependency on the identity gate, and
 * `check:lib` proves that by slicing this function out of the file and asserting it never mentions
 * `ensureAnonymousSession` — a comment cannot be enforced; a slice can.
 *
 * ⚠️ **WHY THE ROOT'S `useEffect` AND NOT A CHILD SCREEN:** React runs a **child's** effects before
 * its **parent's**, so when this parent effect runs the whole tree — shrine included — has already
 * committed. One `requestAnimationFrame` on top moves the hide to after that paint rather than
 * between the commit and it, which is the difference between a clean hand-off and a one-frame
 * flash of background colour.
 *
 * ⚠️ **NOT VERIFIABLE IN EXPO GO** — since SDK 52 it shows the app icon instead of the real splash,
 * so the timing can only be judged in a release build. Recorded rather than assumed.
 */
function useSplashCover(): void {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => {});
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}

/**
 * ⚠️ **THE IDENTITY GATE — `ADR-004 · Amendment 2` (2026-11-08).**
 *
 * The owner's ruling: *"the Demo should only be on first install of the App and signing out does not return
 * us to anon status but require a sign in every time."*
 *
 * It does TWO things, and both are needed:
 *   1. **bootstraps the identity** — on a device still owed its demo this mints the anonymous session the
 *      demo needs; on any other it must NOT (see `session.ts`);
 *   2. **is the sign-in wall** — a device that is past its demo and has no session goes to `/account`.
 *
 * ⚠️ **Without (2) a sign-out would be a dead end**: `signOutAccount()` deliberately leaves the device with
 * no session, so every authenticated read would answer `42501` behind a shrine that still renders.
 *
 * ⚠️ **It keys on `SIGN_IN_REQUIRED` alone.** Every other failure — a blip, a timeout,
 * `not_configured`, a refused anonymous sign-in — must **not** bounce a signed-in user to a sign-in
 * wall: a network failure and a sign-out are not the same fact.
 *
 * ⚠️ **And it exempts `/account` itself** — otherwise the redirect would point at the screen it is already
 * on, which is a loop. The route is on `pathname` so the effect re-runs on every navigation: a signed-out
 * user who reaches the shrine some other way (a deep link, a back gesture) is put back on the wall.
 */
function useBootGate(): void {
  const pathname = usePathname();

  useEffect(() => {
    let live = true;
    void (async () => {
      const result = await ensureAnonymousSession();
      if (!live) return;

      // ⚠️ THE WALL WINS. A device that must sign in is NEVER bounced to the
      // intro — the sign-in decision is the stronger fact, and stacking a second
      // redirect over it is how a boot flow starts to lie.
      if (!result.ok && result.reason === SIGN_IN_REQUIRED) {
        if (pathname !== ACCOUNT_ROUTE) router.replace(ACCOUNT_ROUTE);
        return;
      }

      // ⚠️ SCRUM-169 — OFFER THE INTRO ONCE, FROM THE ROOT ONLY.
      // `shouldShowIntro` is pure and asserted by `check:lib`, so "exactly once"
      // is a tested fact rather than a boot flow nobody can observe. ⚠️ It is
      // read AFTER the identity outcome, so a slow bootstrap cannot pre-empt the
      // wall, and `onboarding.tsx` still never reads the flag itself.
      const introSeen = await readIntroSeen();
      if (!live) return;
      if (shouldShowIntro(pathname, introSeen)) {
        router.replace(INTRO_ROUTE);
        return;
      }

      // Re-consent gate (SCRUM-152): re-shows the notice when a kind's newest grant is older
      // than NOTICE_VERSION. Singapore's PDPA §20/§13 requires re-notification on a material
      // notice change, and the intro is shown ONCE, so a device that already saw it would never
      // see n2. The decision is the pure `consentNeedsReprompt` (asserted by `check:lib`), only
      // from the ROOT and only after the intro decision — a deep link is never interrupted, and a
      // first-run device gets its consent through the intro itself. ⚠️ A failed consent read
      // degrades to "nothing known", which the gate classifies stale: show the notice once more,
      // never proceed on a consent we cannot prove. ⚠️ No signed-in assumption —
      // `consent_select_own` keys on `auth.uid()`, which an anonymous device has (ADR-004).
      if (pathname === ROOT_ROUTE && introSeen && !wasReconsentAnswered()) {
        const records = await readConsentRecords();
        if (!live) return;
        if (consentNeedsReprompt(records.versions, NOTICE_VERSION)) {
          router.replace({ pathname: INTRO_ROUTE, params: { reconsent: '1' } });
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [pathname]);
}

/** Re-check analytics consent on boot and on every foreground; Sentry init follows that answer. */
function useTelemetryGate(): void {
  useEffect(() => {
    const sync = (): void => {
      void syncTelemetryConsent().catch(() => {});
    };
    sync();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync();
    });
    return () => subscription.remove();
  }, []);
}

/** Fires `requestConsentInfoUpdate` once at startup. UMP is independent of the app's own
 *  `ads` answer, so this runs even when the user declined ads. Never blocks boot. */
function useUmpConsentInfo(): void {
  useEffect(() => {
    void requestConsentInfoUpdate().catch((error: unknown) => {
      console.warn('[ads-consent] startup requestConsentInfoUpdate failed:', error);
    });
  }, []);
}

/**
 * The root navigator (doc 19 §7).
 *
 * Routes live in `src/app/` — every file there is a screen. Non-route code stays
 * OUTSIDE `src/app/` (components · theme · domain · features · lib), which is why
 * this file only wires providers and a `Stack`.
 */
function RootLayout() {
  /**
   * ⚠️ ORDER IS LOAD-BEARING AND IS NOT COSMETIC: the splash cover is installed **first**, so the
   * identity gate — which fires `ensureAnonymousSession()` — can never be what the cover waits on.
   * They are two independent effects and neither can hold the other.
   */
  useSplashCover();
  useTelemetryGate();
  useUmpConsentInfo();
  /**
   * ⚠️ ONE gate, not two (SCRUM-169). The identity outcome and the intro are
   * decided together so they cannot race: a device that must sign in is never
   * also sent to the panels.
   */
  useBootGate();
  /** Reads the server kill switches at launch and refreshes them on foreground resume. */
  useFeatureFlags();

  return (
    <SafeAreaProvider>
      {/* light artwork on cream paper → dark icons (doc 19 §4.4) */}
      <StatusBar style="dark" />
      {/*
        ⚠️ NO explicit `<Stack.Screen>` children here, deliberately.
        `ancestor` was declared with `options={{ presentation: 'modal' }}` and that made it the
        stack's INITIAL route on glass: the app booted straight onto the tablet sheet, `router.back()`
        answered *"the action GO_BACK was not handled by any navigator"*, and Home never mounted.
        The sheet reads `clanId` from its params, so with no push it saw `null` — and told a clan
        HEAD that only a head may edit the altar.
        ⚠️ A route file is enough. Options belong in the layout only when they cannot change routing,
        and this one did.
      */}
      {/*
        ⚠️ `LocaleProvider` wraps the WHOLE navigator, and it REMOUNTS it on a language change
        (`key={locale}` inside the provider). That is deliberate and load-bearing: `t()` reads
        `i18n.locale` at call time and React cannot see that dependency, so nothing short of a
        remount guarantees "every visible string changes" — see the provider's header.
        ⚠️ The cost is that a language change re-renders the WHOLE navigator in place (it remounts the
        tree, so every visible string is rebuilt). ⚠️ An earlier note here claimed it *"restarts
        navigation at the shrine"* — **measured 2026-11-15 (SCRUM-203) and it does not**: the screen you
        are on stays and re-renders. The comment was wrong; the behaviour is the better one.
      */}
      <LocaleProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: surface.paper },
          }}
        />
      </LocaleProvider>
    </SafeAreaProvider>
  );
}

export default Sentry.wrap(RootLayout);