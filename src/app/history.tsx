/**
 * HISTORY — `EN · 8c History` / `ZH · 8c 历史` (SCRUM-151).
 *
 * ── THE READ ─────────────────────────────────────────────────────────────────
 * `my_offerings()` / `my_offerings_week()`: both `SECURITY DEFINER` and scoped to `auth.uid()` —
 * one round trip joining burns, tributes and the week window. A client can read its own rows
 * (`burns_select_own`, `tributes_select_member`), so the RPC is a convenience, not the only path.
 *
 * ── ⚠️ A FAILED READ IS NOT THE EMPTY STATE ─────────────────────────────────
 * Three states, and they are different facts: **loading** (nothing yet), **failed** (`hist.unreachable`
 * — we could not reach the shrine) and **empty** (`hist.empty` — you have burned nothing). Rendering
 * the empty copy on a failure would state a fact about the user that the app does not know.
 *
 * ⚠️ The board's own footnote ships verbatim: *"Only your offerings — nothing about others."* — it is
 * the promise the `auth.uid()` scoping keeps, so it belongs on the screen.
 */

import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { BAND_IDS, getBand, type BandId } from '@/domain/aim';
import { OFFERINGS } from '@/domain/catalogue';
import { OfferingArt } from '@/components/offering-art';
import { ScreenHud } from '@/components/screen-hud';
import { activeLocale, localized, t } from '@/lib/i18n';
import { myOfferings, myOfferingsWeek, type OfferingRow, type OfferingWeek } from '@/lib/account-api';
import { HISTORY_SPEC, HUD, burnedAtLabel, offeringGlyph, streakDayKey } from '@/lib/profile';
import { mapTile, type TileKind } from '@/lib/history-art';
import { supabase, supabaseConfig } from '@/lib/supabase';
import { brand, fontSize, radius, surface, text } from '@/theme/tokens';

export default function HistoryScreen() {
  const [rows, setRows] = useState<readonly OfferingRow[] | null>(null);
  const [week, setWeek] = useState<OfferingWeek | null>(null);
  const [failed, setFailed] = useState(false);
  const [signedUrls, setSignedUrls] = useState<ReadonlyMap<string, string>>(() => new Map());

  /**
   * Batched sign for every photo burn in one parallel `Promise.all` — never N+1
   * sequential. Each `createSignedUrl` is one HTTP call, so the batch is one
   * round of them, not a per-row loop.
   */
  const signBatch = useCallback(async (list: readonly OfferingRow[]): Promise<Map<string, string>> => {
    const photoPaths = new Set<string>();
    for (const row of list) {
      if (row.captureId !== null && row.captureId.length > 0 && row.photoPath !== null && row.photoPath.length > 0) {
        photoPaths.add(row.photoPath);
      }
    }
    if (photoPaths.size === 0) return new Map();

    const entries = await Promise.all(
      [...photoPaths].map(async (path) => {
        const cached = historySignedUrlCache.get(path);
        if (cached) return [path, cached] as const;
        try {
          const { data, error } = await supabase()
            .storage.from('styled')
            .createSignedUrl(path, 300);
          if (error || !data?.signedUrl) return [path, null] as const;
          const normalized = normalizeSignedUrl(data.signedUrl);
          historySignedUrlCache.set(path, normalized);
          return [path, normalized] as const;
        } catch {
          return [path, null] as const;
        }
      }),
    );

    const map = new Map<string, string>();
    for (const [path, url] of entries) {
      if (url !== null) map.set(path, url);
    }
    return map;
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    const [list, summary] = await Promise.all([myOfferings(), myOfferingsWeek()]);
    if (!list.ok) {
      /** ⚠️ A failure is kept AS a failure — never folded into an empty list. */
      setFailed(true);
      setRows(null);
      setWeek(null);
      setSignedUrls(new Map());
      return;
    }
    setRows(list.data);
    setWeek(summary.ok ? summary.data : null);
    setSignedUrls(await signBatch(list.data));
  }, [signBatch]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.screen}>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {failed ? (
          <Text style={styles.problem} testID="history-problem">
            {t('hist.unreachable')}
          </Text>
        ) : rows === null ? null : (
          <>
            {/* ── THIS WEEK ─────────────────────────────────────────────────── */}
            {week ? (
              <>
                <Text style={styles.sectionHead}>{t('hist.weekHead')}</Text>
                <View style={styles.week} testID="history-week">
                  <View style={styles.weekLeft}>
                    <Text style={styles.weekBurned}>
                      {t('hist.weekBurned', { count: String(week.burned) })}
                    </Text>
                    <Text style={styles.weekTribute}>
                      {t('hist.weekTribute', { points: String(week.tribute) })}
                    </Text>
                  </View>
                  <Text style={styles.weekStreak}>
                    {t(streakDayKey(week.streakDays), { days: String(week.streakDays) })}
                  </Text>
                </View>
              </>
            ) : null}

            {/* ── ALL OFFERINGS ─────────────────────────────────────────────── */}
            <Text style={styles.sectionHead}>{t('hist.allHead')}</Text>
            {rows.length === 0 ? (
              <Text style={styles.empty} testID="history-empty">
                {t('hist.empty')}
              </Text>
            ) : (
              rows.map((row) => <HistoryRow key={row.burnId} row={row} now={now} signedUrls={signedUrls} />)
            )}

            <Text style={styles.note}>{t('hist.note')}</Text>
          </>
        )}
      </ScrollView>

      <ScreenHud titleKey="hist.title" backTestID="history-back" titleTestID="history-title" band />
    </View>
  );
}

/** ⚠️ Read ONCE per render pass, so every row's "Today" is measured against the same instant. */
const now = new Date();

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: surface.paper },
  content: { paddingTop: HUD.touch.y + HUD.touch.size + 15, paddingHorizontal: HISTORY_SPEC.row.x, paddingBottom: 40 },
  sectionHead: {
    color: text.inkSoft,
    fontSize: fontSize.caption.at390,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 20,
    marginBottom: 8,
  },
  week: {
    minHeight: HISTORY_SPEC.week.h,
    borderRadius: HISTORY_SPEC.week.radius,
    backgroundColor: surface.row,
    borderWidth: 2.5,
    borderColor: brand.ink,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  weekLeft: { flex: 1 },
  weekBurned: { color: text.ink, fontSize: fontSize.titleRow.at390, fontWeight: '700' },
  weekTribute: { color: text.inkSoft, fontSize: fontSize.caption.at390, marginTop: 2 },
  weekStreak: { color: text.gold, fontSize: fontSize.body.at390, fontWeight: '700' },
  row: {
    minHeight: HISTORY_SPEC.row.h,
    borderRadius: HISTORY_SPEC.row.radius,
    backgroundColor: surface.row,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: HISTORY_SPEC.row.thumbDx,
    marginBottom: 8,
  },
  thumb: {
    width: HISTORY_SPEC.row.thumb,
    height: HISTORY_SPEC.row.thumb,
    borderRadius: HISTORY_SPEC.row.thumbRadius,
    backgroundColor: surface.paperDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbGlyph: { color: text.gold, fontSize: 24, fontWeight: '700' },
  thumbImage: { width: '100%', height: '100%', borderRadius: HISTORY_SPEC.row.thumbRadius },
  rowText: { flex: 1, paddingLeft: 14, paddingVertical: 10 },
  rowName: { color: text.ink, fontSize: fontSize.bodyLg.at390, fontWeight: '700' },
  rowMeta: { color: text.inkSoft, fontSize: fontSize.caption.at390, marginTop: 2 },
  rowBand: { color: text.inkSoft, fontSize: fontSize.caption.at390, marginTop: 2, fontWeight: '700' },
  rowPoints: { color: text.ink, fontSize: fontSize.titleRow.at390, fontWeight: '700' },
  empty: { color: text.muted, fontSize: fontSize.body.at390, marginTop: 8 },
  note: { color: text.inkSoft, fontSize: fontSize.caption.at390, marginTop: 20 },
  problem: { color: brand.cinnabar, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});

function asBandId(value: string): BandId | null {
  return (BAND_IDS as readonly string[]).includes(value) ? (value as BandId) : null;
}

/** The catalogue name for a burn's item code. ⚠️ A code the catalogue does not know renders blank. */
function itemName(code: string | null): string {
  if (code === null) return t('hist.photoOffering');
  const offering = OFFERINGS.find((o) => o.code === code);
  return offering ? localized(offering.name) : '';
}

const historySignedUrlCache = new Map<string, string>();

/** ⚠️ The same normalise the burn screen uses: a RELATIVE `/object/sign/...` is not fetchable by RN. */
function normalizeSignedUrl(url: string): string {
  return url.startsWith('http') ? url : `${supabaseConfig().url}/storage/v1${url}`;
}

function HistoryRow({ row, now, signedUrls }: { row: OfferingRow; now: Date; signedUrls: ReadonlyMap<string, string> }) {
  const tile = mapTile(row);
  const name = itemName(row.itemCode);
  const band = asBandId(row.band);
  const locale = activeLocale();
  const bandSpec = band === null ? null : getBand(band);
  const bandName = bandSpec === null ? '' : localized(bandSpec.label);
  const bandMult = bandSpec === null ? '' : String(bandSpec.multiplier);
  const signedUrl = tile.kind === 'OfferingArt' && tile.photoPath !== null
    ? (signedUrls.get(tile.photoPath) ?? null)
    : null;

  return (
    <View style={styles.row} testID={`hist-row-${row.burnId}`}>
      <View style={styles.thumb}>
        {tile.kind === 'OfferingArt' ? (
          tile.photoPath !== null ? (
            signedUrl ? (
              <Image source={{ uri: signedUrl }} style={styles.thumbImage} resizeMode="contain" />
            ) : (
              <Text style={styles.thumbGlyph} allowFontScaling={false}>{offeringGlyph('')}</Text>
            )
          ) : (
            <OfferingArt code={tile.itemCode as import('@/domain/catalogue').OfferingCode} boxW={HISTORY_SPEC.row.thumb} boxH={HISTORY_SPEC.row.thumb} />
          )
        ) : tile.kind === 'photoGone' ? (
          <Text style={styles.thumbGlyph} allowFontScaling={false}>{offeringGlyph('')}</Text>
        ) : (
          <Text style={styles.thumbGlyph} allowFontScaling={false}>{offeringGlyph('')}</Text>
        )}
      </View>
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowName}>
          {tile.kind === 'catalogueUnmapped' ? '' : name}
        </Text>
        {tile.kind === 'photoGone' ? (
          <Text numberOfLines={1} style={styles.rowMeta}>{t('hist.photoNoLongerKept')}</Text>
        ) : (
          <Text numberOfLines={1} style={styles.rowMeta}>{burnedAtLabel(row.burnedAt, now, locale)}</Text>
        )}
        {bandSpec === null ? null : (
          <Text numberOfLines={1} style={styles.rowBand}>
            {t('hist.band', { band: bandName, mult: bandMult })}
          </Text>
        )}
      </View>
      <Text numberOfLines={1} style={styles.rowPoints}>
        {row.points > 0 ? `+${row.points}` : String(row.points)}
      </Text>
    </View>
  );
}
