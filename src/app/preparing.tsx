/**
 * PREPARING — the screen the wait is UI (doc 10 §4).
 *
 * This is where the slice stops being four screens and starts being a pipeline:
 * the photo bytes go up under the id the capture screen already minted, the
 * orchestrator is asked for a sprite, and whatever it says becomes an event on
 * the offering state machine.
 *
 * ── WHY IT DOES NOT DECIDE ANYTHING ───────────────────────────────────────
 * Every branch below is a report of what the server said. What that MEANS is
 * decided by `transition(...)` in `src/domain/slice.ts`, and the copy is chosen
 * by `nextAction(...)`. This screen has no policy of its own to get wrong —
 * which is the reason the three rules can be asserted without a device.
 *
 * ── THE OUTCOMES, AND WHY THEY LOOK DIFFERENT ON SCREEN ───────────────────
 *   styled  → straight on to the burn. Nothing to say.
 *   parked  → `ritual_busy`, and a RETRY that costs nothing. The AI budget for
 *             the day is spent; the job keeps its row. ⚠️ This arrives as an
 *             HTTP **200**, so any code that branches on `res.ok` first will
 *             call it a success and lose the park (ADR-006 / SCRUM-59).
 *   in flight → the job already exists and is still running (`CART_DRAFT`). The
 *             screen waits on a BOUNDED timer, re-asking the orchestrator, and
 *             falls back to the retry affordance when the bound runs out.
 *             ⚠️ **This screen used to do NOTHING here** — `phase` stayed
 *             `working` and the spinner never stopped, which is the bug this
 *             loop exists to kill. See `probeVerdict` in ritual-map.ts.
 *   failed  → the capture is SPENT (`unique(capture_id)`), so the only way on is
 *             a NEW capture. A "retry" button here would either double-charge
 *             or silently do nothing.
 *   transport → nothing reached the server, so nothing was spent and this is
 *             genuinely safe to retry — the one case that IS a retry.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHud } from '@/components/screen-hud';
import { pipelineFailed, preparingCopy } from '@/domain/slice';
import { t } from '@/lib/i18n';
import { INTRO_ROUTE } from '@/lib/intro';
import { toBurnParams, toItemBurnParams } from '@/lib/route-params';
import {
  isConsentRequired,
  probeVerdict,
  registerCapture,
  requestCartoonize,
  styledPathOf,
  uploadCapture,
  type UploadResult,
} from '@/lib/ritual';
import { ensureAnonymousSession } from '@/lib/session';
import { TUTORIAL_WAIT_MS, isDemo } from '@/lib/tutorial';
import { TOUCH_TARGET, fontSize, onColorCream, radius, space, surface, text } from '@/theme/tokens';

type Phase =
  | { readonly kind: 'working' }
  /** Rule ③: parked by the AI-budget stop-rule. Safe, free, and worth retrying. */
  | { readonly kind: 'parked' }
  /** Rule ②: the capture is spent. The only way on is a new capture. */
  | { readonly kind: 'spent' }
  /** The request never reached the server — nothing was spent, so retry is free. */
  | { readonly kind: 'offline'; readonly reason: string }
  | { readonly kind: 'done' };

/**
 * How long to wait before re-asking while a job is still in flight.
 *
 * Presentation, so it lives here rather than in `ritual-map.ts` (which owns the
 * DECISION, and the bound: `MAX_PROBES`). The pipeline's p50 is ≈13s, and this
 * branch is only reached when a *previous* request's answer was lost, so a few
 * seconds of patience is ample: `MAX_PROBES × PROBE_DELAY_MS` ≈ 60s worst case,
 * after which the player gets an ordinary retry instead of a dead spinner.
 */
const PROBE_DELAY_MS = 3000;

export default function Preparing(): React.JSX.Element {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { captureId, uri, itemCode, demo: demoParam } = useLocalSearchParams<{
    captureId: string;
    uri: string;
    /** ⚠️ SCRUM-216 — the DEMO carries an `itemCode`, not a capture: it never photographs. */
    itemCode: string;
    demo?: string;
  }>();
  /** SCRUM-85 — a demo skips the upload and the generation entirely. */
  const demo = isDemo(demoParam);

  const [phase, setPhase] = useState<Phase>({ kind: 'working' });
  const started = useRef(false);

  /**
   * ⚠️ EVERY retryable failure now NAMES ITSELF IN THE LOG (S64).
   *
   * Added because a real failure on glass showed the player "This offering cannot be
   * prepared" and left **no trace anywhere** — the `offline` phase covers five very
   * different causes (no session · the row would not insert · the upload failed · a
   * transport failure · the wait ran out), and four of them logged nothing. Diagnosing it
   * meant reading the code and guessing, which is exactly what a log is for.
   *
   * ⚠️ The copy the player sees stays generic on purpose: `session_read_failed` is our
   * vocabulary, not theirs, and the retry is the same button either way. The REASON is for
   * us — `uploadFailureVerdict`'s two verdicts are the one place where the player is told
   * apart (`ritual_busy` vs a retry), and that distinction is unaffected by this.
   */
  const goOffline = useCallback((reason: string) => {
    console.warn('prepare_offline:', reason);
    setPhase({ kind: 'offline', reason });
  }, []);

  const run = useCallback(async () => {
    // ── SCRUM-216 · THE TUTORIAL: no server, no AI, no camera, no spend ─────
    // ⚠️ The demo is an ITEM burn now, not a photo one: it arrives with an `itemCode` and **neither a
    // `captureId` nor a `uri`** (the camera is never opened). ⚠️ So its guard is checked FIRST — a demo
    // that fell into the photo guard below would `goOffline('bad_params')`.
    //
    // ⚠️ Nothing is uploaded and nothing is generated, so the wait is a LOCAL timer. The demo is honest
    // because the SCREENS are real; only the network is not.
    if (demo) {
      if (typeof itemCode !== 'string' || itemCode.length === 0) {
        goOffline('bad_params');
        return;
      }
      setPhase({ kind: 'working' });
      await new Promise((resolve) => setTimeout(resolve, TUTORIAL_WAIT_MS));
      setPhase({ kind: 'done' });
      // ⚠️ `toItemBurnParams` keeps the DEMO flag riding the hop (SCRUM-85/216): without it `/burn`
      // would submit a REAL item burn (`submit_burn`), the exact spend this exists to stop.
      router.push({ pathname: '/burn', params: toItemBurnParams(itemCode, true) });
      return;
    }

    if (typeof captureId !== 'string' || typeof uri !== 'string') {
      goOffline('bad_params');
      return;
    }
    setPhase({ kind: 'working' });

    // ── 0 · a session the server will accept (ADR-004 / SCRUM-80) ───────────
    // Every step below is an authenticated call; with no session `registerCapture`
    // throws `not_authenticated` and RLS refuses the row (401 / 42501). Nothing is
    // spent if this fails, so it retries on the same road as a transport failure.
    const session = await ensureAnonymousSession();
    if (!session.ok) {
      goOffline(session.reason);
      return;
    }

    // ── 1 · the row, under the id minted before the photo (rule ①) ──────────
    let userId: string;
    try {
      ({ userId } = await registerCapture(captureId));
    } catch {
      goOffline('capture_insert_failed');
      return;
    }

    // ── 2 · the bytes, to exactly the path the row records ─────────────────
    // ⚠️ FOUND ON GLASS (SCRUM-124): this used to be a bare `catch` that marked
    // the offering `spent` for EVERY failure, so a momentary network blip during
    // the upload told the player to photograph the object again — throwing away a
    // perfectly good offering. The two causes are not the same event and no
    // longer share copy; the decision is the PURE `uploadFailureVerdict`, checked
    // by `check:wire` §7. Only the MESSAGE is logged, never the bytes.
    let upload: UploadResult;
    try {
      upload = await uploadCapture(userId, captureId, uri);
    } catch (error) {
      // Anything `uploadCapture` could not classify (e.g. the manipulator module
      // itself failing). ⚠️ `retry`, NOT `spent`: an unrecognised failure must
      // never destroy an offering, and — now that `registerCapture` tolerates a
      // duplicate key — re-running this step is safe and free.
      console.warn(
        'capture_upload_threw:',
        error instanceof Error ? error.message : String(error),
      );
      goOffline('capture_upload_failed');
      return;
    }

    if (upload.kind === 'unusable') {
      // The SAME photo cannot succeed (too large for the bucket, or refused on
      // its type): a new capture is genuinely the only way on, which is exactly
      // what `spent` means.
      console.warn('capture_upload_unusable:', upload.reason);
      setPhase({ kind: 'spent' });
      return;
    }

    if (upload.kind === 'transient') {
      // The photo is intact; the network was not. Nothing was generated and
      // nothing was spent, so this is a genuine retry.
      console.warn('capture_upload_transient:', upload.reason);
      goOffline(upload.reason);
      return;
    }

    /**
     * ⚠️ COMPILE-TIME ENFORCEMENT, and it is the honest way to gate this: the
     * regression was that ONE branch swallowed every cause. `UploadResult` is a
     * discriminated union, so if a new outcome is ever added — or either branch
     * above is deleted — `upload` stops being `never` here and `tsc` fails. That
     * is stronger than a source-text assertion, which is why `check:wire` stays
     * dependency-free and does not read this file.
     */
    if (upload.kind !== 'ok') {
      const unhandled: never = upload;
      throw new Error(`unhandled upload result: ${String(unhandled)}`);
    }

    // ── 3 · the ask, and — when the job is already in flight — the WAIT ──────
    // ⚠️ THE DEFECT THIS LOOP FIXES. `requestCartoonize` answers at once, but the
    // job it names may still be running: the orchestrator returns the EXISTING
    // row (`already_requested`) when the job for this capture is no longer
    // `queued`, and that row can be `running`. The mapper calls that `CART_DRAFT`,
    // and this screen used to have NO branch for it — so `phase` stayed
    // `{ kind: 'working' }` and the spinner span forever. It is reachable
    // whenever the first request's answer is lost (a timeout, a killed app) and
    // the offering is retried.
    //
    // The verdict is PURE (`probeVerdict` in ritual-map.ts), so `check:wire`
    // proves no outcome can leave this screen spinning, and the bound is what
    // makes the loop terminate — never the server's cooperation.
    let probes = 0;
    for (;;) {
      const outcome = await requestCartoonize(captureId);
      probes += 1;

      // ⚠️ SCRUM-152 / t_900845eb — `consent_required` is a REFUSAL, not a retry.
      // The orchestrator refused because `ritual_data` consent is not granted under
      // the current notice version; re-asking fails identically, so the probe loop
      // must NOT treat it as 'retriable'. Route to the re-consent notice — the same
      // surface the boot gate uses (`?reconsent=1`). ⚠️ DORMANT until the backend
      // flag `consent_enforcement_enabled` flips: until then the server never returns
      // this code, so this branch is inert. Nothing was spent — the capture is intact.
      if (outcome.kind === 'transient' && isConsentRequired(outcome.reason)) {
        router.replace({ pathname: INTRO_ROUTE, params: { reconsent: '1' } });
        return;
      }

      const verdict = probeVerdict(outcome, probes);

      if (verdict === 'done') {
        setPhase({ kind: 'done' });
        // ⚠️ Built by the route contract, not inline: `preparing` was the one hop
        // that bypassed `toBurnParams`, which is how a param gets dropped silently.
        //
        // ⚠️ AND THE SPRITE KEY MUST RIDE ALONG (fixed 2026-10-18). The
        // orchestrator has ALREADY uploaded the cartoonized sprite into the
        // private `styled` bucket by the time this verdict lands, but nothing was
        // handing its key to `/burn` — so the burn screen had no sprite to show
        // and the player saw the live camera instead of their offering. The key
        // is read from the STYLED event (`styledPathOf`), never rebuilt here: the
        // object's extension is decided by the generator, not by this screen.
        const spritePath = styledPathOf(outcome);
        router.push({ pathname: '/burn', params: toBurnParams(captureId, uri, spritePath, demo) });
        return;
      }

      // Rule ③ — `ritual_busy`, NOT an error string: the shrine is healthy, the
      // offering is intact, and the job keeps its row.
      if (verdict === 'parked') {
        setPhase({ kind: 'parked' });
        return;
      }

      // Rule ② — the capture is spent, so the only way on is a new capture.
      if (verdict === 'spent') {
        setPhase({ kind: 'spent' });
        return;
      }

      // Nothing is in flight (a transport failure), or the wait itself ran out.
      // Either way nothing was generated, so nothing was spent — a genuine retry.
      if (verdict === 'retriable') {
        goOffline(outcome.kind === 'transient' ? outcome.reason : 'still_preparing');
        return;
      }

      // 'again' — the job exists and is legitimately in flight. Wait, then re-ask.
      // Re-asking is FREE and cannot double-charge: `request_cartoonize` is
      // idempotent per capture (`unique(capture_id)`), and the orchestrator
      // short-circuits any job that is no longer `queued` without ever reaching
      // the provider.
      await new Promise((resolve) => setTimeout(resolve, PROBE_DELAY_MS));
    }
  }, [captureId, uri, itemCode, demo, router, goOffline]);

  // `started` guards against React 18 StrictMode double-invoking effects, which
  // would upload twice and — because `unique(capture_id)` makes the job
  // idempotent — silently pay for the first one while showing the second.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);

  /**
   * ⚠️ THE COPY IS CHOSEN BY THE PURE TABLE (SCRUM-127), not by four JSX branches.
   * `spent` and `offline` used to share `ritual.cannotPrepare` — a fact about the MAPPING,
   * which is why the mapping now lives in `domain/slice.ts`, where `check:slice` §4 asserts
   * that no two phases collide. `done` routes away immediately, so it renders nothing.
   */
  const copy = phase.kind === 'done' ? null : preparingCopy(phase.kind);

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.xl }]}>
      {copy === null ? null : (
        <>
          {/* ⚠️ PER-PHASE TITLE (SCRUM-127 option B). A permanent "being prepared…" claimed
              work was happening in the two phases where it had STOPPED. */}
          <Text style={styles.title}>{t(copy.titleKey)}</Text>

          {phase.kind === 'working' ? (
            <ActivityIndicator color={onColorCream} style={styles.spinner} />
          ) : null}

          {/* ⚠️ The park copy is `ritual_busy`, NOT an error string: the shrine is healthy and
              busy, the offering is intact, and pressing the button costs nothing. The table
              keeps that distinction from being re-derived in JSX. */}
          {copy.bodyKey === null ? null : <Text style={styles.body}>{t(copy.bodyKey)}</Text>}

          {copy.buttonKey === null ? null : (
            <Pressable
              style={styles.button}
              // ⚠️ The ACTION rides in the table too, so the copy and the action cannot
              // disagree: a spent capture can only go back to the camera, everything else
              // re-runs this screen. Offering a retry on a spent capture would be a lie.
              onPress={() => (copy.action === 'recapture' ? router.replace('/capture') : void run())}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{t(copy.buttonKey)}</Text>
            </Pressable>
          )}
        </>
      )}

      {/*
        ⚠️ **A WAY OUT ONLY WHEN THE PIPELINE FAILED** (owner's ruling, 2026-11-01).
        While it is `working` or `parked` there is deliberately **no back**: leaving abandons an
        offering that has already been PAID FOR. ⚠️ `spent` and `offline` are the two states where
        nothing more happens without the user, so they get one.
        ⚠️ The LIGHT tone — `EN · 3d Transform / failed` draws `btn · back (ink)`, a paper disc, which
        reads on this screen's `surface.camera` background.
      */}
      {pipelineFailed(phase.kind) ? <ScreenHud backTestID="preparing-back" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // `surface.camera` — #screen-burn. This screen is the wait, and it sits
  // between the camera and the burn, both of which are dark; a cream surface
  // here would flash white between two dark screens.
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: surface.camera,
    paddingHorizontal: space.xl,
  },
  title: { color: onColorCream, fontSize: fontSize.titleScreen.at390, fontWeight: '700', textAlign: 'center' },
  body: { color: onColorCream, fontSize: fontSize.bodyLg.at390, opacity: 0.85, textAlign: 'center', marginTop: space.md },
  spinner: { marginTop: space.lg },
  button: {
    marginTop: space.lg,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: onColorCream,
  },
  buttonText: { color: onColorCream, fontSize: fontSize.body.at390, fontWeight: '600', textAlign: 'center' },
});
