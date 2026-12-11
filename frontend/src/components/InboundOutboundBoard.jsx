import { Fragment, useMemo, useState } from 'react';
import FlightStrip from './FlightStrip.jsx';
import { isInbound, isOutbound } from '../utils/boardFilter.js';
import {
  eobtSort,
  callsignSort,
  computeDisplayOrder,
  reorder,
  assumedKeyPatches,
  sortFor,
  groupLabelFor,
  withGroupHeaders,
} from '../utils/boardOrder.js';
import { useSetting, setSetting } from '../settings/store.js';

import { t } from '../i18n/index.js';
// Four small stacked buttons, same w-6 footprint the old drag handle used so
// strip rows don't reflow. Order top-to-bottom mirrors the spatial action
// (jump-to-top above step-up, step-down above jump-to-bottom).
function ReorderButtons({ canMoveUp, canMoveDown, onMoveTop, onMoveUp, onMoveDown, onMoveBottom }) {
  const btnClass =
    'flex flex-1 items-center justify-center border-b border-radar-line text-[11px] leading-none text-neutral-500 last:border-b-0 active:bg-radar-line disabled:cursor-not-allowed disabled:text-neutral-800 disabled:active:bg-transparent';
  return (
    <div className="flex w-6 flex-shrink-0 flex-col border border-radar-line bg-radar-inset-strong">
      <button type="button" className={btnClass} disabled={!canMoveUp} onClick={onMoveTop} aria-label={t('To the very top')}>
        ⏫
      </button>
      <button type="button" className={btnClass} disabled={!canMoveUp} onClick={onMoveUp} aria-label={t('Up one place')}>
        ▲
      </button>
      <button type="button" className={btnClass} disabled={!canMoveDown} onClick={onMoveDown} aria-label={t('Down one place')}>
        ▼
      </button>
      <button type="button" className={btnClass} disabled={!canMoveDown} onClick={onMoveBottom} aria-label={t('To the very bottom')}>
        ⏬
      </button>
    </div>
  );
}

// Best-effort "who's relevant" dimming for the last tier ("rest") - emergency
// and assumed-by-me strips are unambiguously relevant and never dimmed. A
// strip assumed by someone else or not assumed by anyone yet both dim the
// same amount. interaction settings: leftHanded puts the step/jump buttons on
// the right, reorderButtons=false drops them (and their spacer) altogether.
function StripRow({ strip, dimmed, reorderProps, leftHanded, showReorder, children }) {
  return (
    <div className={`flex items-stretch gap-1 ${leftHanded ? 'flex-row-reverse' : ''} ${dimmed ? 'opacity-60' : ''}`}>
      {showReorder &&
        (reorderProps ? (
          <ReorderButtons {...reorderProps} />
        ) : (
          <div className="w-6 flex-shrink-0 border border-radar-line bg-radar-inset-weak" aria-hidden="true" />
        ))}
      {/* min-w-0 + flex-1: the strip itself is now a compact flex-wrap
          layout (see FlightStrip.jsx), not a rigid wide grid - it fills the
          column's width and reflows its own content internally instead of
          this row ever needing to scroll horizontally. */}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function EmptyHint({ text }) {
  return (
    <div className="border border-dashed border-radar-line p-6 text-center font-mono text-sm text-neutral-600">
      {text}
    </div>
  );
}

// Group label between strips when the column is sorted by runway.
function GroupHeader({ label }) {
  return (
    <div className="mt-1 border-b border-radar-line px-1 pb-0.5 font-mono text-[10px] font-bold tracking-widest text-neutral-500">
      {label}
    </div>
  );
}

// One column (Inbound or Outbound): emergency strips first as plain, fixed
// rows, then the strips assumed by me, then the rest - those last two each
// with their own step/jump buttons, moving within their own tier (moving a
// strip never changes its tier; assuming/releasing does). "mine" and "rest"
// are ONE keyed list (the emergency strips too: the EMERG tap moves a strip into the
// first tier and the emergency box it opens must survive that), so a strip keeps its React state (open popovers,
// collapsed flag) when assuming moves it from one tier to the other. The rest
// tier gets group headers when the column's default sort is by runway.
function BoardColumn({ emergency, mine, rest, onReorderMine, onReorderRest, renderStrip, groupLabel, leftHanded, showReorder }) {
  const reorderPropsFor = (list, index, onReorder) => ({
    canMoveUp: index > 0,
    canMoveDown: index < list.length - 1,
    onMoveTop: () => onReorder(index, 0),
    onMoveUp: () => onReorder(index, index - 1),
    onMoveDown: () => onReorder(index, index + 1),
    onMoveBottom: () => onReorder(index, list.length - 1),
  });
  const rows = [
    ...emergency.map((strip) => ({ strip, tier: 'emergency' })),
    ...mine.map((strip, index) => ({ strip, index, tier: 'mine' })),
    ...withGroupHeaders(rest, groupLabel).map((entry, index) => ({ ...entry, index, tier: 'rest' })),
  ];
  return (
    <>
      <div className="flex flex-col gap-2">
        {rows.map(({ strip, header, index, tier }) => (
          <Fragment key={strip.callsign}>
            {header && <GroupHeader label={header} />}
            <StripRow
              strip={strip}
              dimmed={tier === 'rest' && !strip.assumedStation}
              reorderProps={
                tier === 'emergency'
                  ? undefined
                  : tier === 'mine'
                    ? reorderPropsFor(mine, index, onReorderMine)
                    : reorderPropsFor(rest, index, onReorderRest)
              }
              leftHanded={leftHanded}
              showReorder={showReorder}
            >
              {renderStrip(strip)}
            </StripRow>
          </Fragment>
        ))}
      </div>
    </>
  );
}

const COLUMN_NAME = { inbound: 'Inbound', outbound: 'Outbound' };

export default function InboundOutboundBoard({
  strips,
  waypoints,
  atcPosition,
  onlineStations,
  runwayConfig,
  sidTable,
  lvpActive,
  baylist,
  standbyQueue,
  whazzupPilots,
  airlines,
  qdmPair,
  onQdmToggle,
  order,
  actions,
  visibleStations,
  neighborAtc,
  ownCallsign,
  visible,
  sorts,
  showGate,
  avoidRwy18,
}) {
  const board = useSetting((s) => s.board);
  const columnsSetting = useSetting((s) => s.view.columns);
  const layoutSetting = useSetting((s) => s.view.layout);
  const onlyMine = useSetting((s) => s.view.onlyMine);
  const leftHanded = useSetting((s) => s.interaction.leftHanded);
  const showReorder = useSetting((s) => s.interaction.reorderButtons);
  const [activeTab, setActiveTab] = useState('inbound');

  // "Nur meine Streifen": what Aurora says is assumed by this station, plus
  // every emergency. Without a known own callsign nothing can be called "mine" -
  // the filter then stays off rather than emptying the board.
  const keep = (s) => !onlyMine || !ownCallsign || s.emergency || s.assumedStation === ownCallsign;

  // Clean-Screen-Prinzip: archived strips (set by the server on every hand-off
  // and release, inbound or outbound, and by the strip's own ✕) stay out of the
  // active board entirely - still reachable via the Global Fallback List,
  // which deliberately does NOT apply this filter (and offers REAKTIVIEREN
  // for everything the board doesn't show). The rules: utils/boardFilter.js.
  const inboundStrips = useMemo(
    () => strips.filter((s) => isInbound(s, board.inboundWindowMin) && keep(s)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [strips, board.inboundWindowMin, onlyMine, ownCallsign]
  );
  const outboundStrips = useMemo(
    () => strips.filter((s) => isOutbound(s) && keep(s)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [strips, onlyMine, ownCallsign]
  );

  // sorts: the effective default sort per column - the menu's choice, or for
  // 'auto' the seat's (utils/seatView.js, resolved in App.jsx).
  const inboundSort = useMemo(() => sortFor(sorts.inbound, callsignSort), [sorts.inbound]);
  const outboundSort = useMemo(() => sortFor(sorts.outbound, eobtSort), [sorts.outbound]);

  const inboundOrder = useMemo(
    () => computeDisplayOrder(inboundStrips, order.inbound, inboundSort, ownCallsign),
    [inboundStrips, order.inbound, inboundSort, ownCallsign]
  );
  const outboundOrder = useMemo(
    () => computeDisplayOrder(outboundStrips, order.outbound, outboundSort, ownCallsign),
    [outboundStrips, order.outbound, outboundSort, ownCallsign]
  );

  // "rest": the shared manual order (order.inbound/outbound, server-held).
  function handleReorderRest(direction, list, fromIndex, toIndex) {
    const next = reorder(list, fromIndex, toIndex);
    if (next === list) return; // already at that end, no-op
    actions.setOrder(direction, next.map((s) => s.callsign));
  }

  // "mine": the order IS the strips' assumedAt keys, so a move hands those
  // around (see assumedKeyPatches) - same server-held, all-devices state.
  function handleReorderMine(list, fromIndex, toIndex) {
    assumedKeyPatches(list, fromIndex, toIndex).forEach(({ callsign, assumedAt }) =>
      actions.patchLocal(callsign, { assumedAt })
    );
  }

  const columnSize = (o) => o.emergency.length + o.mine.length + o.rest.length;

  const stripProps = {
    waypoints,
    atcPosition,
    onlineStations,
    runwayConfig,
    sidTable,
    lvpActive,
    baylist,
    standbyQueue,
    whazzupPilots,
    airlines,
    qdmPair,
    onQdmToggle,
    actions,
    visibleStations,
    neighborAtc,
    ownCallsign,
    showGate,
    avoidRwy18,
  };

  const filtering = onlyMine && Boolean(ownCallsign);
  const both = visible.inbound && visible.outbound;
  // Layout only matters with two columns on screen. 'auto' = the old rule
  // (side by side from a wide screen on, stacked below).
  const gridClass =
    !both || layoutSetting === 'stacked' || layoutSetting === 'tabs'
      ? 'grid-cols-1'
      : layoutSetting === 'side'
      ? 'grid-cols-2'
      : 'grid-cols-1 xl:grid-cols-2';
  const tabbed = both && layoutSetting === 'tabs';
  const shown = tabbed ? { inbound: activeTab === 'inbound', outbound: activeTab === 'outbound' } : visible;

  const sections = [
    {
      key: 'inbound',
      title: 'INBOUND',
      tone: 'text-radar-cyan',
      order: inboundOrder,
      empty: filtering ? t('No inbounds of your own (filter "Only mine" active).') : t('No inbounds (<{min}min).', { min: board.inboundWindowMin }),
      groupLabel: groupLabelFor(sorts.inbound),
      onReorderMine: (from, to) => handleReorderMine(inboundOrder.mine, from, to),
      onReorderRest: (from, to) => handleReorderRest('inbound', inboundOrder.rest, from, to),
    },
    {
      key: 'outbound',
      title: 'OUTBOUND',
      tone: 'text-radar-amber',
      order: outboundOrder,
      empty: filtering ? t('No outbounds of your own (filter "Only mine" active).') : t('No outbounds.'),
      groupLabel: groupLabelFor(sorts.outbound),
      onReorderMine: (from, to) => handleReorderMine(outboundOrder.mine, from, to),
      onReorderRest: (from, to) => handleReorderRest('outbound', outboundOrder.rest, from, to),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      {visible.hidden.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-dashed border-radar-line px-3 py-1.5 font-mono text-[11px] text-neutral-500">
          <span>
            {visible.hidden.map((c) => COLUMN_NAME[c]).join(' + ')} {t('hidden -')}{' '}
            {columnsSetting === 'auto' ? t('automatically by seat and staffed neighbour stations') : t('as set in the settings')}
          </span>
          <button
            className="h-7 border border-radar-cyan px-2 font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10"
            onClick={() => setSetting('view.columns', 'both')}
          >
            {t('SHOW BOTH')}
          </button>
        </div>
      )}

      {tabbed && (
        <div className="flex border border-radar-line" role="tablist">
          {sections.map((sec) => (
            <button
              key={sec.key}
              role="tab"
              aria-selected={activeTab === sec.key}
              onClick={() => setActiveTab(sec.key)}
              className={`h-9 flex-1 font-mono text-sm font-bold tracking-widest ${
                activeTab === sec.key ? 'bg-radar-cyan-solid text-black' : `bg-radar-inset ${sec.tone} active:bg-radar-hover`
              }`}
            >
              {sec.title} ({columnSize(sec.order)})
            </button>
          ))}
        </div>
      )}

      <div className={`grid gap-6 ${gridClass}`}>
        {sections
          .filter((sec) => shown[sec.key])
          .map((sec) => (
            <section key={sec.key}>
              {!tabbed && (
                <h2 className={`mb-2 font-mono text-sm font-bold tracking-widest ${sec.tone}`}>
                  {sec.title} ({columnSize(sec.order)})
                </h2>
              )}
              <div className="flex flex-col gap-2">
                <BoardColumn
                  emergency={sec.order.emergency}
                  mine={sec.order.mine}
                  rest={sec.order.rest}
                  onReorderMine={sec.onReorderMine}
                  onReorderRest={sec.onReorderRest}
                  groupLabel={sec.groupLabel}
                  leftHanded={leftHanded}
                  showReorder={showReorder}
                  renderStrip={(strip) => <FlightStrip strip={strip} direction={sec.key} {...stripProps} />}
                />
                {columnSize(sec.order) === 0 && <EmptyHint text={sec.empty} />}
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}
