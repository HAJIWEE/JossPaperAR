import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import InviteEntry from '@/components/invite-entry';
import { readInstallReferrerAsync } from '@/lib/install-referrer';

/**
 * `josspaperar://join?code={CODE}` — the custom-scheme fallback (doc 07 §4.6).
 *
 * ⚠️ BOTH shapes must exist as routes: the query form is what the fallback
 * scheme produces, and the path form (`/join/{code}`) is what the universal
 * link `https://josspaperar.app/join/{code}` produces. expo-router needs a file
 * for each, so `join/index.tsx` and `join/[code].tsx` differ only in where the
 * code came from — the parsing, the hold and the join are all shared.
 *
 * ⚠️ SCRUM-289: when no code arrives via the deep link (a fresh install that
 * carried the code through Play's referrer), read the install referrer and
 * route to the existing `/join` preview with that code. Never auto-join without
 * consent — the referrer code goes through the SAME `InviteEntry` hold/preview
 * flow as any other code.
 */
export default function InviteQueryRoute() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [referrerCode, setReferrerCode] = useState<string | undefined>(undefined);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (typeof code === 'string') {
      setChecked(true);
      return;
    }
    // No deep-link code — try the install referrer (deferred deep linking).
    void (async () => {
      const result = await readInstallReferrerAsync();
      if (result.code) {
        setReferrerCode(result.code);
      }
      setChecked(true);
    })();
  }, [code]);

  if (!checked) return null;

  const effectiveCode = typeof code === 'string' ? code : referrerCode;
  return <InviteEntry query={effectiveCode} />;
}
