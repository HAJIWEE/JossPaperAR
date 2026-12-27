/**
 * ═══ moderate-couplet-text — moderates AND saves the user's couplet text (SCRUM-227) ═══
 *
 * `POST /functions/v1/moderate-couplet-text`, body:
 *
 *   { crown: string, left: string, right: string }
 *
 * Contract:
 *   · The caller is verified with their own JWT before anything else.
 *   · Each text is refused when it is empty (`inscription_required`), over the
 *     piece's length limit (`inscription_too_long`; crown 1–4, scrolls 1–7),
 *     outside the character set (`inscription_unsupported_characters`), or on
 *     the content blocklist (`inscription_rejected`, 403). A refusal names the
 *     field in `detail`.
 *   · The blocklist is matched against the simplified, whitespace-free,
 *     lowercased form of each text (`_shared/zh-script.ts`).
 *   · Accepted texts are saved through `save_couplet_inscription` with the
 *     service role — that RPC's EXECUTE is revoked from anon/authenticated and
 *     this function is its only caller.
 *   · The receipt is returned on success; an RPC error is mapped to a stable
 *     `code` the client turns into copy.
 *
 * The length limits and the character-set pattern are the twins of
 * `src/lib/couplet-inscription.ts` and migration 20261227140000; the script
 * table is the twin of `src/lib/zh-script.ts`. `check:lib` §36 ties them.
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
import { toSimplified } from '../_shared/zh-script.ts';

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

/** The form a text is matched against: simplified, whitespace-free, lowercased. */
function moderationForm(text: string): string {
  return toSimplified(text).replace(/\s+/g, '').toLowerCase();
}

function isBlocked(text: string): boolean {
  const form = moderationForm(text);
  return BLOCKED_SUBSTRINGS.some((blocked) => form.includes(blocked));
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
    if (text.length < 1) {
      return fail('inscription_required', 400, field);
    }
    if (text.length > LIMITS[field]) {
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