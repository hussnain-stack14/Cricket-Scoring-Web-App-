'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, CircleDot, Hand, Pencil, Trophy } from 'lucide-react';
import { career } from '../lib/engine';
import { useRouter } from 'next/navigation';
import { saveRecord, deleteRecord } from '../lib/db';
import { Avatar, Select, Button, Sheet, Tabs } from './ui';
import { fetchWithTimeout } from '../lib/request';

const display = (value) => (value === null || value === undefined || value === '' ? '—' : value);

function StatCard({ label, value, featured = false }) {
  return (
    <article className={'profile-stat-card' + (featured ? ' featured' : '')}>
      <strong>{display(value)}</strong>
      <span>{label}</span>
    </article>
  );
}

function No1Legacy({ legacy, trackingStart, loading, error }) {
  return (
    <section className="no1-legacy" aria-labelledby="no1-legacy-heading">
      <div className="no1-legacy-heading">
        <Trophy size={20} aria-hidden="true" />
        <div>
          <h2 id="no1-legacy-heading">No. 1 Legacy</h2>
          <p>Official UTC daily snapshots · Team scope</p>
        </div>
      </div>
      {loading ? (
        <p className="help">Loading official ranking history…</p>
      ) : error ? (
        <p className="help">
          No. 1 history will appear after an official daily snapshot is available.
        </p>
      ) : trackingStart && legacy?.length ? (
        <div className="no1-legacy-grid">
          {legacy.map((entry) => (
            <article className="no1-legacy-card" key={entry.category}>
              <strong>{entry.totalDays}</strong>
              <span>{entry.category} No. 1 days</span>
              <dl>
                <div>
                  <dt>Current streak</dt>
                  <dd>{entry.currentStreak} days</dd>
                </div>
                <div>
                  <dt>Longest reign</dt>
                  <dd>{entry.longestStreak} days</dd>
                </div>
                <div>
                  <dt>Last No. 1</dt>
                  <dd>{entry.latestDate || '—'}</dd>
                </div>
              </dl>
              {entry.periods.length > 0 && (
                <details className="no1-legacy-periods">
                  <summary>View reigns</summary>
                  <ul>
                    {entry.periods.map((period) => (
                      <li key={period.start}>
                        {period.start}
                        {period.end !== period.start ? ` to ${period.end}` : ''} · {period.days} day
                        {period.days === 1 ? '' : 's'}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="help">
          Tracking begins with the first official snapshot; no earlier days are inferred.
        </p>
      )}
      <p className="no1-legacy-overall">
        Overall No. 1 is not shown because Crease keeps team workspaces private. It will be
        introduced only with an explicit platform visibility policy.
      </p>
    </section>
  );
}

export default function Profile({ data, w, run, error, session }) {
  const router = useRouter();
  const [action, setAction] = useState(null);
  const owner = !session || session.role === 'owner';
  const base = '/app';
  const id = new URLSearchParams(window.location.search).get('id');
  const p = data.players.find((x) => x.id === id);
  const [tab, setTab] = useState('Batting');
  const [format, setFormat] = useState('all');
  const [legacy, setLegacy] = useState(null);
  const [trackingStart, setTrackingStart] = useState(null);
  const [legacyError, setLegacyError] = useState(false);
  useEffect(() => {
    if (!p) return undefined;
    let active = true;
    setLegacy(null);
    setTrackingStart(null);
    setLegacyError(false);
    fetchWithTimeout(`/api/ranking-history?playerId=${encodeURIComponent(id)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('Ranking history unavailable.');
        return response.json();
      })
      .then((response) => {
        if (!active) return;
        setLegacy(response.legacy || []);
        setTrackingStart(response.trackingStart || null);
      })
      .catch(() => active && setLegacyError(true));
    return () => {
      active = false;
    };
  }, [id, p?.id]);
  if (!p)
    return (
      <div className="profile-missing">
        <h1>Player not found</h1>
        <p>This player is not available on this device.</p>
        <Link className="button secondary" href={`${base}/players/`}>
          View players
        </Link>
      </div>
    );

  const stats = career(id, data.matches, data.innings, data.events, format);
  const overs = `${Math.floor(stats.legalBalls / 6)}.${stats.legalBalls % 6}`;
  const batting = [
    ['Matches', stats.matches],
    ['Innings', stats.innings],
    ['Runs', stats.runs, true],
    ['Balls faced', stats.balls],
    ['Best score', stats.innings ? stats.highest : null, true],
    ['Average', stats.average, true],
    ['Strike Rate', stats.strikeRate, true],
    ['Dismissals', stats.dismissals],
    ['Run outs', stats.runOuts],
    ['Not outs', stats.notOuts],
    ['Dot balls', stats.battingDots],
    ['Fours', stats.fours],
    ['Sixes', stats.sixes],
    ['Fifties (50s)', stats.fifties],
    ['Hundreds (100s)', stats.hundreds],
  ];
  const bowling = [
    ['Matches', stats.matches],
    ['Innings', stats.bowlingInnings],
    ['Overs', overs, true],
    ['Maidens', stats.maidens],
    ['Runs conceded', stats.conceded],
    ['Wickets', stats.wickets, true],
    ['Average', stats.bowlingAverage, true],
    ['Economy', stats.economy, true],
    ['Strike rate', stats.bowlingStrikeRate],
    ['Best figures', stats.bestRuns === null ? null : `${stats.bestWickets}/${stats.bestRuns}`],
    ['Dot balls', stats.dots],
    ['3-wicket hauls', stats.threeWickets],
    ['4-wicket hauls', stats.fourWickets],
    ['5-wicket hauls', stats.fiveWickets],
  ];
  const formats = [
    ...new Set(data.matches.map((m) => m.rules?.overs).filter(Number.isFinite)),
  ].sort((a, b) => a - b);
  const title =
    tab === 'Batting'
      ? 'Batting statistics'
      : tab === 'Bowling'
        ? 'Bowling statistics'
        : 'Fielding statistics';
  const summary = stats.matches
    ? `${stats.matches} completed match${stats.matches === 1 ? '' : 'es'} are included for this player${format === 'all' ? '.' : ` in the selected format.`}`
    : 'Career statistics will provide a clearer performance picture as more matches are recorded.';

  return (
    <section className="player-profile">
      <Link className="profile-back" href={`${base}/players/`} aria-label="Back to players">
        <ArrowLeft size={20} /> Players
      </Link>
      <header className="player-profile-hero">
        <Avatar name={p.name} src={p.photo} className="player-profile-avatar" />
        <div className="player-profile-identity">
          <h1>{p.name}</h1>
          <p>{p.role || 'Player'}</p>
          <div className="player-profile-meta">
            {p.battingStyle && <span>{p.battingStyle}</span>}
            {p.bowlingStyle && <span>{p.bowlingStyle}</span>}
            {!p.battingStyle && !p.bowlingStyle && <span>Cricket player</span>}
          </div>
        </div>
        <div className="player-profile-actions">
          <Link className="button secondary" href={`${base}/statistics/`}>
            <BarChart3 size={17} />
            View full career
          </Link>
          {owner && (
            <Link
              className="button secondary"
              href={`${base}/players/?edit=${encodeURIComponent(p.id)}`}
            >
              <Pencil size={17} />
              Edit profile
            </Link>
          )}
        </div>
      </header>
      <div className="player-profile-controls">
        <Select
          label="Format"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          options={[
            { id: 'all', name: 'All formats' },
            ...formats.map((n) => ({ id: String(n), name: `${n} overs` })),
          ]}
        />
      </div>
      <Tabs
        items={['Batting', 'Bowling', 'Fielding']}
        value={tab}
        onChange={setTab}
        id="player-statistics"
        label="Player statistics"
      />
      <section className="player-profile-section" aria-labelledby="player-statistics-heading">
        <div className="player-profile-section-heading">
          {tab === 'Batting' ? <BarChart3 /> : tab === 'Bowling' ? <CircleDot /> : <Hand />}
          <div>
            <h2 id="player-statistics-heading">{title}</h2>
            <p>Completed matches · {format === 'all' ? 'All formats' : `${format} overs`}</p>
          </div>
        </div>
        {tab === 'Fielding' ? (
          <div className="profile-fielding-empty">
            <Hand size={28} aria-hidden="true" />
            <h3>Fielding detail is not recorded yet</h3>
            <p>
              Crease preserves batting and bowling figures from scored deliveries. Catches,
              run-outs, and stumpings are not attributed to individual fielders, so this page does
              not estimate them.
            </p>
          </div>
        ) : (
          <div className="player-stat-grid">
            {(tab === 'Batting' ? batting : bowling).map(([label, value, featured]) => (
              <StatCard key={label} label={label} value={value} featured={featured} />
            ))}
          </div>
        )}
      </section>
      <aside className="player-profile-summary">
        <Trophy size={24} aria-hidden="true" />
        <p>{summary}</p>
      </aside>
      <No1Legacy
        legacy={legacy}
        trackingStart={trackingStart}
        loading={legacy === null && !legacyError}
        error={legacyError}
      />
      <p className="profile-data-note">Career totals include finalized matches only.</p>
      {stats.invalidMatches > 0 && (
        <p className="notice error" role="alert">
          {stats.invalidMatches} completed match{stats.invalidMatches === 1 ? '' : 'es'} need
          scoring-history review and are excluded from these totals.
        </p>
      )}
      {owner && (
        <details className="profile-management">
          <summary>Player management</summary>
          <div className="actions">
            <Button secondary onClick={() => setAction('archive')}>
              {p.archived ? 'Restore player' : 'Archive player'}
            </Button>
            <Button
              secondary
              danger
              disabled={data.matches.some((m) =>
                m.teams.some((t) => t.squad.some((x) => x.id === p.id)),
              )}
              onClick={() => setAction('delete')}
            >
              Delete player
            </Button>
          </div>
        </details>
      )}
      {action && (
        <Sheet
          title={
            action === 'delete'
              ? 'Delete player?'
              : p.archived
                ? 'Restore player?'
                : 'Archive player?'
          }
          close={() => setAction(null)}
        >
          <p>
            {action === 'delete'
              ? `Permanently delete ${p.name}? This cannot be undone.`
              : `${p.archived ? 'Restore' : 'Archive'} ${p.name}? Historical matches and statistics are preserved.`}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <Button
              danger={action === 'delete'}
              onClick={async () => {
                const saved = await run(() =>
                  action === 'delete'
                    ? deleteRecord(w.id, 'players', p.id)
                    : saveRecord(w.id, 'players', { ...p, archived: !p.archived }),
                );
                if (saved) {
                  setAction(null);
                  if (action === 'delete') router.push('/app/players/');
                }
              }}
            >
              {action === 'delete'
                ? 'Permanently delete'
                : p.archived
                  ? 'Confirm restore'
                  : 'Confirm archive'}
            </Button>
            <Button secondary onClick={() => setAction(null)}>
              Cancel
            </Button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
