/**
 * The shrine's two panels (tribute points and the streak); renders nothing when the read failed
 * (SCRUM-161).
 *
 * Board: `panel · tribute (bg)` 20,100 230×48 · `panel · streak (bg)` 258,100 112×48 — both
 * `surface.paper`, ink stroke, r14. `brand.cinnabarDeep` (#9A2B18) is used as text here (6.77:1
 * on `surface.paper`, asserted by `check:lib` §20) — the token-role exception is measured;
 * `text.cinnabar` (#B73820) is the role-correct alternative.
 *
 * ⚠️ No zero and no "—" on failure: `homePanels` returns `failed` and this component draws
 * nothing. An empty band is honest; a wrong number is not.
 */

import { Text, View } from 'react-native';

import { type HomePanels } from '@/lib/home-panels';
import { t } from '@/lib/i18n';
import { brand, fontSize, surface, text } from '@/theme/tokens';

const PANEL_RADIUS = 14;

function Panel({ children, wide }: { children: React.ReactNode; wide: boolean }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: surface.paper,
        borderColor: brand.ink,
        borderRadius: PANEL_RADIUS,
        borderWidth: 2,
        paddingHorizontal: 8,
        justifyContent: 'center',
        alignItems: wide ? 'flex-start' : 'center',
      }}
    >
      {children}
    </View>
  );
}

export function TributePanel({ state, scale }: { state: HomePanels; scale: number }) {
  if (state.kind !== 'ready') return null;
  return (
    <Panel wide>
      <Text
        numberOfLines={1}
        style={{
          color: text.inkSoft,
          fontSize: 9.5 * scale,
          letterSpacing: 0.8 * scale,
          textTransform: 'uppercase',
        }}
      >
        {t('home.tributeLabel')}
      </Text>
      <Text
        numberOfLines={1}
        testID="home-tribute-value"
        style={{ color: text.ink, fontSize: 22 * scale, fontWeight: '700' }}
      >
        {state.tribute}
      </Text>
    </Panel>
  );
}

export function StreakPanel({ state, scale }: { state: HomePanels; scale: number }) {
  if (state.kind !== 'ready') return null;
  return (
    <Panel wide={false}>
      <Text style={{ color: brand.cinnabarDeep, fontSize: 15 * scale }}>{'\u{1F525}'}</Text>
      <Text
        numberOfLines={1}
        testID="home-streak-value"
        style={{ color: brand.cinnabarDeep, fontSize: 10.5 * scale, fontWeight: '700' }}
      >
        {t('home.streakLabel', { days: state.streakDays })}
      </Text>
    </Panel>
  );
}
