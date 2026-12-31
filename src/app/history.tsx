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
import { Svg, Rect, Circle } from 'react-native-svg';

import { BAND_IDS, getBand, type BandId } from '@/domain/aim';
import { OFFERINGS } from '@/domain/catalogue';
import { myOfferings, myOfferingsWeek, type OfferingRow, type OfferingWeek } from '@/lib/account-api';
import { ScreenHud } from '@/components/screen-hud';
import { activeLocale, localized, t } from '@/lib/i18n';
import { HISTORY_SPEC, HUD, burnedAtLabel, streakDayKey } from '@/lib/profile';
import { historyTile } from '@/lib/history-art';
import { supabase } from '@/lib/supabase';
import { OfferingArt } from '@/components/offering-art';
import { brand, fontSize, radius, surface, text } from '@/theme/tokens';

export default function HistoryScreen() {
  const [rows, setRows] = useState<readonly OfferingRow[] | null>(null);
  const [week, setWeek] = useState<OfferingWeek | null>(null);
  const [failed, setFailed] = useState(false);
  /**
   * One signed-URL batch for the visible page: `styled/<uid>/<captureId>.<ext>` keys,
   * resolved by `my_offerings` and signed here with a single `createSignedUrls` call —
   * never one storage request per row.
   */
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setFailed(false);
    const [list, summary] = await Promise.all([myOfferings(), myOfferingsWeek()]);
    if (!list.ok) {
      /** ⚠️ A failure is kept AS a failure — never folded into an empty list. */
      setFailed(true);
      setRows(null);
      setWeek(null);
      return;
    }
    setRows(list.data);
    setWeek(summary.ok ? summary.data : null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const paths = (rows ?? [])
      .map((r) => r.photoPath)
      .filter((p): p is string => p !== null && p.length > 0);
    if (paths.length === 0) {
      setSignedUrls({});
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase().storage.from('styled').createSignedUrls(paths, 300);
      if (cancelled) return;
      if (error || !data) {
        setSignedUrls({});
        return;
      }
      const next: Record<string, string> = {};
      for (const item of data) {
        if (item.path && item.signedUrl) next[item.path] = item.signedUrl;
      }
      setSignedUrls(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [rows]);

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
              rows.map((row) => (
                <HistoryRow key={row.burnId} row={row} now={now} signed={signedUrls[row.photoPath ?? '']} />
              ))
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

function HistoryRow({ row, now, signed }: { row: OfferingRow; now: Date; signed?: string }) {
  const [imgErr, setImgErr] = useState(false);
  const name = itemName(row.itemCode);
  const band = asBandId(row.band);
  const locale = activeLocale();
  const tile = historyTile(row.itemCode, row.photoPath);
  /**
   * ⚠️ Resolved into locals FIRST, so the `t(...)` call itself stays on ONE line. `check:copy` rule
   * 3 cannot statically read a call split across lines — it asserts none exist, and this is why.
   */
  const bandSpec = band === null ? null : getBand(band);
  const bandName = bandSpec === null ? '' : localized(bandSpec.label);
  const bandMult = bandSpec === null ? '' : String(bandSpec.multiplier);

  return (
    <View style={styles.row} testID={`hist-row-${row.burnId}`}>
      <View style={styles.thumb}>
        {tile.kind === 'catalogue' ? (
          <OfferingArt code={tile.code} boxW={56} boxH={56} />
        ) : tile.kind === 'photo' && !imgErr ? (
          <Image
            source={{ uri: signed ?? '' }}
            style={{ width: 56, height: 56 }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            accessibilityLabel={t('hist.photoOffering')}
            testID={`hist-photo-${row.burnId}`}
            onError={() => setImgErr(true)}
          />
        ) : (
          <Svg
            width={56}
            height={56}
            testID={`hist-photo-gone-${row.burnId}`}
            accessibilityLabel={t('hist.photoNoLongerKept')}
          >
            <Rect x={3} y={3} width={50} height={50} rx={10} stroke={text.gold} strokeWidth={1.5} fill="transparent" />
            <Circle cx={28} cy={28} r={9} stroke={text.gold} strokeWidth={1.5} fill="transparent" />
          </Svg>
        )}
      </View>
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowName}>
          {name}
        </Text>
        <Text numberOfLines={1} style={styles.rowMeta}>
          {burnedAtLabel(row.burnedAt, now, locale)}
        </Text>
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
