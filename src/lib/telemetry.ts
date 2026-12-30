/** telemetry.ts — opt-in Sentry crash/ANR reporting gated on analytics consent (SCRUM-298). */

import * as Sentry from '@sentry/react-native';

import { NOTICE_VERSION, readConsentRecords } from './consent';
import {
  scrubCrashBreadcrumb,
  scrubCrashEvent,
  telemetryAllowed,
  type TelemetryConsentSnapshot,
} from './telemetry-scrub';

const PRODUCTION_TRACES_SAMPLE_RATE = 0.1;
const DEVELOPMENT_TRACES_SAMPLE_RATE = 1.0;
const CLOSE_TIMEOUT_MS = 2000;

/** The Sentry DSN from the public Expo environment; empty string when unset. */
export function telemetryDsn(): string {
  return (process.env.EXPO_PUBLIC_SENTRY_DSN ?? '').trim();
}

/** `true` while the Sentry client is initialised for this session. */
export function isTelemetryActive(): boolean {
  return active;
}

let active = false;

/** Initialise Sentry for errors/crashes and tracing. Returns `false` when the DSN is absent. */
export function initTelemetry(): boolean {
  if (active) return true;
  const dsn = telemetryDsn();
  if (dsn.length === 0) return false;

  const isProduction = process.env.NODE_ENV === 'production';
  Sentry.init({
    dsn,
    environment: isProduction ? 'production' : 'development',
    sendDefaultPii: false,
    tracesSampleRate: isProduction ? PRODUCTION_TRACES_SAMPLE_RATE : DEVELOPMENT_TRACES_SAMPLE_RATE,
    enableLogs: false,
    beforeSend: (event) => scrubCrashEvent(event as unknown as Record<string, unknown>) as unknown as typeof event,
    beforeBreadcrumb: (breadcrumb) => scrubCrashBreadcrumb(breadcrumb as unknown as Record<string, unknown>) as unknown as typeof breadcrumb,
    beforeSendTransaction: (event) => scrubCrashEvent(event as unknown as Record<string, unknown>) as unknown as typeof event,
  });
  active = true;
  return true;
}

/**
 * Close the Sentry client so no future event is sent. Resolves when the client has closed or
 * after `CLOSE_TIMEOUT_MS`, whichever comes first.
 */
export function stopTelemetry(): Promise<void> {
  if (!active) return Promise.resolve();
  active = false;
  return Promise.race([
    Sentry.close().catch(() => {}),
    new Promise<void>((resolve) => {
      setTimeout(resolve, CLOSE_TIMEOUT_MS);
    }),
  ]);
}

/** Apply one consent snapshot: init on a fresh analytics grant, close on withdrawal. */
export function applyTelemetryConsent(snapshot: TelemetryConsentSnapshot): boolean {
  if (telemetryAllowed(snapshot, NOTICE_VERSION)) return initTelemetry();
  void stopTelemetry();
  return false;
}

/** Read the latest consent rows and apply them to the Sentry client. */
export async function syncTelemetryConsent(): Promise<boolean> {
  const records = await readConsentRecords();
  return applyTelemetryConsent(records);
}

/**
 * Re-evaluate the consent gate after an identity change: the client is closed and awaited
 * before the consent rows are re-read, so an empty or failed read leaves the client stopped.
 */
export async function resetTelemetryConsent(): Promise<boolean> {
  await stopTelemetry();
  return syncTelemetryConsent();
}
