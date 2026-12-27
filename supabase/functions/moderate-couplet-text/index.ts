/**
 * ═══ moderate-couplet-text — moderates AND saves the user's couplet text (SCRUM-227) ═══
 *
 * `POST /functions/v1/moderate-couplet-text`, body:
 *
 *   { crown: string, left: string, right: string }
 *
 * It does exactly four things, in this order:
 *
 *   1. VERIFY THE CALLER with the user's own JWT (publishable key + RLS).
 *   2. CHECK the three texts: length (crown 1–4, scrolls 1–7), the character
 *      set, and a profanity blocklist. A refusal names the field in `detail`.
 *   3. CALL `save_couplet_inscription` with the service role. That RPC's
 *      EXECUTE is revoked from anon/authenticated, so this function is the
 *      only way in — moderation cannot be bypassed by calling the RPC direct.
 *   4. RETURN the receipt, or map the error to a stable `code` the client
 *      turns into copy.
 *
 * The length limits and the character-set pattern are the SQL twin of
 * `src/lib/couplet-inscription.ts`; `check:lib` §36 ties the three sources.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { publishableKey, secretKey, supabaseUrl } from '../_shared/env.ts';
import {
  bearerToken,
  fail,
  json,
  logDetail,
  preflight,
  rpcErrorToHttp,
} from '../_shared/http.ts';

/** Maximum characters per piece — the twin of `COUPLET_LIMITS` in the client lib. */
const LIMITS = { crown: 4, left: 7, right: 7 } as const;

/** The characters an inscription may contain — the twin of `INSCRIPTION_CHAR_PATTERN`. */
const INSCRIPTION_CHAR_PATTERN =
  /^[\u0020\u0041-\u005A\u0061-\u007A\u0030-\u0039\u2018-\u201D\u2026\u3000-\u303F\u4E00-\u9FFF\uFF01-\uFF60]+$/;

/** Substrings refused on content grounds. Matched case-insensitively. */
const BLOCKED_SUBSTRINGS: readonly string[] = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'whore', 'dick', 'pussy', 'cunt',
  '傻逼', '操你', '草你', '日你', '你妈', '去死', '混蛋', '王八蛋', '杂种', '贱人', '狗屎', '呆逼',
];

const FIELDS = ['crown', 'left', 'right'] as const;
type Field = (typeof FIELDS)[number];

function isBlocked(text: string): boolean {
  const lower = text.toLowerCase();
  return BLOCKED_SUBSTRINGS.some((blocked) => lower.includes(blocked));
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return preflight();
  if (request.method !== 'POST') return fail('method_not_allowed', 405);

  const token = bearerToken(request);
  if (!token) return fail('not_authenticated', 401);

  // ── 1 · who is this, really? ─────────────────────────────────────────────
  const asUser = createClient(supabaseUrl(), publishableKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await asUser.auth.getUser(token);
  if (authError || !authData?.user) return fail('not_authenticated', 401);

  // ── 2 · the body — three strings, nothing else is read ───────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('bad_request', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail('bad_request', 400);
  }

  const payload = body as Record<string, unknown>;
  for (const field of FIELDS) {
    if (typeof payload[field] !== 'string') return fail('bad_request', 400, field);
  }

  const texts: Record<Field, string> = {
    crown: (payload.crown as string).trim(),
    left: (payload.left as string).trim(),
    right: (payload.right as string).trim(),
  };

  // ── 3 · the rules: length, character set, content ────────────────────────
  for (const field of FIELDS) {
    const text = texts[field];
    if (text.length < 1 || text.length > LIMITS[field]) {
      return fail('inscription_too_long', 400, field);
    }
    if (!INSCRIPTION_CHAR_PATTERN.test(text)) {
      return fail('inscription_unsupported_characters', 400, field);
    }
    if (isBlocked(text)) {
      return fail('inscription_rejected', 403, field);
    }
  }

  // ── 4 · the one transaction that writes ──────────────────────────────────
  const admin = createClient(supabaseUrl(), secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.rpc('save_couplet_inscription', {
    p_actor: authData.user.id,
    p_crown: texts.crown,
    p_left: texts.left,
    p_right: texts.right,
  });

  if (error) {
    logDetail('moderate-couplet-text', error);
    const mapped = rpcErrorToHttp(error);
    return fail(mapped.code, mapped.status);
  }

  return json(data);
});