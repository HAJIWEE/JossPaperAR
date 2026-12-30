/** telemetry-scrub.ts — consent gate and crash-event redaction for Sentry (SCRUM-298). */

/** Consent snapshot shape used to decide whether crash telemetry is permitted. */
export type TelemetryConsentSnapshot = {
  readonly answers: { readonly analytics?: boolean };
  readonly versions: { readonly analytics?: string | null };
};

/** `true` only for an explicit analytics grant recorded under the current notice version. */
export function telemetryAllowed(snapshot: TelemetryConsentSnapshot, currentVersion: string): boolean {
  return snapshot.answers.analytics === true && snapshot.versions.analytics === currentVersion;
}

/** Event keys whose values are removed from crash payloads. */
const SENSITIVE_KEY = /(ancestor|capture|chosen[_-]?name|email|photo|image|uri|url|file|path|token|secret|password|auth|cookie|ip_?address)/i;

const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const CAPTURE_ID_PATTERN = /\bcap[_-][A-Za-z0-9-]{4,}\b/g;
const URI_PATTERN = /\b(?:file|content|ph|blob):\/\/\S+/gi;
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const TOKEN_PATTERN = /\b(?:Bearer\s+\S+|sb_(?:publishable|secret)_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,})/g;
const URL_QUERY_PATTERN = /(https?:\/\/[^\s?"']+)\?[^\s"']*/gi;
const ANCESTOR_NAME_PATTERN = /\b(?:grandpa|grandma|grandfather|grandmother|ah\s?gong|ah\s?ma|gong\s?gong|popo|papa|mama|dad|mum|mom|father|mother|mister|madam|mr|mrs|ms)\.?\s+[A-Z][\p{L}'-]+/giu;

/** Replace identifiers, ancestor names and sensitive substrings in free text. */
export function redactCrashText(value: string): string {
  return value
    .replace(URI_PATTERN, '[redacted-uri]')
    .replace(UUID_PATTERN, '[redacted-id]')
    .replace(CAPTURE_ID_PATTERN, '[redacted-id]')
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(TOKEN_PATTERN, '[redacted-token]')
    .replace(ANCESTOR_NAME_PATTERN, '[redacted-name]')
    .replace(URL_QUERY_PATTERN, '$1');
}

const MAX_DEPTH = 8;

/** Recursively copy a payload node, dropping sensitive keys and redacting strings. */
function scrubNode(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return undefined;
  if (typeof value === 'string') return redactCrashText(value);
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((entry) => scrubNode(entry, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(key)) continue;
    out[key] = scrubNode(entry, depth + 1);
  }
  return out;
}

type ExceptionValue = Record<string, unknown>;

/** Scrub exception values while keeping stack frames intact for symbolication. */
function scrubException(exception: unknown): unknown {
  if (exception === null || typeof exception !== 'object') return exception;
  const source = exception as { values?: unknown };
  if (!Array.isArray(source.values)) return scrubNode(exception, 0);
  const values = source.values.map((entry) => {
    if (entry === null || typeof entry !== 'object') return entry;
    const next: ExceptionValue = { ...(entry as ExceptionValue) };
    if (typeof next.value === 'string') next.value = redactCrashText(next.value);
    if (typeof next.type === 'string') next.type = redactCrashText(next.type);
    const stacktrace = next.stacktrace;
    if (stacktrace !== null && typeof stacktrace === 'object') {
      const trace: Record<string, unknown> = { ...(stacktrace as Record<string, unknown>) };
      if (Array.isArray(trace.frames)) {
        trace.frames = (trace.frames as unknown[]).map((frame) => {
          if (frame === null || typeof frame !== 'object') return frame;
          const copy: Record<string, unknown> = { ...(frame as Record<string, unknown>) };
          delete copy.vars;
          return copy;
        });
      }
      next.stacktrace = trace;
    }
    return next;
  });
  return { ...(exception as Record<string, unknown>), values };
}

/** Scrub one transaction span while keeping timing and trace linkage intact. */
function scrubSpan(span: unknown): unknown {
  if (span === null || typeof span !== 'object') return span;
  const copy: Record<string, unknown> = { ...(span as Record<string, unknown>) };
  if (typeof copy.description === 'string') copy.description = redactCrashText(copy.description);
  if (typeof copy.op === 'string') copy.op = redactCrashText(copy.op);
  if (copy.data !== undefined) copy.data = scrubNode(copy.data, 0);
  if (copy.tags !== undefined) copy.tags = scrubNode(copy.tags, 0);
  return copy;
}

/** Sentry `beforeSend` scrubber for crash and transaction events. */
export function scrubCrashEvent<T extends Record<string, unknown>>(event: T): T {
  const copy: Record<string, unknown> = { ...event };
  delete copy.user;
  delete copy.request;
  delete copy.server_name;
  if (copy.extra !== undefined) copy.extra = scrubNode(copy.extra, 0);
  if (copy.tags !== undefined) copy.tags = scrubNode(copy.tags, 0);
  if (copy.contexts !== undefined) copy.contexts = scrubNode(copy.contexts, 0);
  if (copy.breadcrumbs !== undefined) copy.breadcrumbs = scrubNode(copy.breadcrumbs, 0);
  if (copy.exception !== undefined) copy.exception = scrubException(copy.exception);
  if (copy.spans !== undefined) copy.spans = Array.isArray(copy.spans) ? copy.spans.map(scrubSpan) : scrubNode(copy.spans, 0);
  if (copy.logentry !== undefined) copy.logentry = scrubNode(copy.logentry, 0);
  if (copy.fingerprint !== undefined) copy.fingerprint = scrubNode(copy.fingerprint, 0);
  if (typeof copy.message === 'string') copy.message = redactCrashText(copy.message);
  if (typeof copy.transaction === 'string') copy.transaction = redactCrashText(copy.transaction);
  return copy as T;
}

/** Sentry `beforeBreadcrumb` scrubber. */
export function scrubCrashBreadcrumb<T extends Record<string, unknown>>(breadcrumb: T): T {
  const copy: Record<string, unknown> = { ...breadcrumb };
  if (typeof copy.message === 'string') copy.message = redactCrashText(copy.message);
  if (copy.data !== undefined) copy.data = scrubNode(copy.data, 0);
  return copy as T;
}
