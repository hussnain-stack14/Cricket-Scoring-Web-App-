'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  ChevronDown,
  CircleDot,
  Hand,
  Pencil,
  Star,
  Trophy,
} from 'lucide-react';
import { career } from '../lib/engine';
import { useRouter } from 'next/navigation';
import { saveRecord, deleteRecord } from '../lib/db';
import { Avatar, Select, Button, Sheet, Tabs } from './ui';
import { fetchWithTimeout } from '../lib/request';

const display = (value) => (value === null || value === undefined || value === '' ? '—' : value);

function monthLabel(month) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00.000Z`));
}

function formatFirstReachedDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '—';
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

const RANKING_RECORD_CATEGORIES = [
  { key: 'Batters', label: 'Batting', Icon: BarChart3 },
  { key: 'Bowlers', label: 'Bowling', Icon: CircleDot },
  { key: 'All-Rounders', label: 'All-rounder', Icon: Star },
];

function StatCard({ label, value, featured = false }) {
  return (
    <article className={'profile-stat-card' + (featured ? ' featured' : '')}>
      <strong>{display(value)}</strong>
      <span>{label}</span>
    </article>
  );
}

function No1RankingRecord({ legacy, totalDays, trackingStart, error }) {
  if (error)
    return (
      <p className="no1-record-error" role="status">
        {error}
      </p>
    );
  const byCategory = new Map((legacy || []).map((entry) => [entry.category, entry]));
  const categories = RANKING_RECORD_CATEGORIES.map(({ key, label, Icon }) => {
    const entry = byCategory.get(key);
    return {
      key,
      label,
      Icon,
      totalDays: Number.isSafeInteger(entry?.totalDays) && entry.totalDays > 0 ? entry.totalDays : 0,
      currentStreak:
        Number.isSafeInteger(entry?.currentStreak) && entry.currentStreak > 0
          ? entry.currentStreak
          : 0,
      firstDate: entry?.firstDate || null,
      monthlyHistory: Array.isArray(entry?.monthlyHistory) ? entry.monthlyHistory : [],
    };
  });
  const hasAnyHistory = categories.some((entry) => entry.totalDays > 0);
  if (!totalDays || !hasAnyHistory) return null;

  const monthlyGroups = categories.filter(
    (entry) => entry.totalDays > 0 && entry.monthlyHistory.length > 0,
  );

  return (
    <section className="no1-record" aria-labelledby="no1-record-heading">
      <div className="no1-record-header">
        <div className="no1-record-title">
          <span className="no1-record-icon" aria-hidden="true">
            <Trophy size={18} />
          </span>
          <div>
            <h2 id="no1-record-heading">No.1 Ranking Record</h2>
            <p className="no1-record-subtitle">
              Private team rankings
              {trackingStart ? ` · tracking since ${formatFirstReachedDate(trackingStart)}` : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="no1-record-grid">
        {categories.map(({ key, label, Icon, totalDays: days, currentStreak, firstDate }) => {
          const ranked = days > 0;
          return (
            <article
              className={`no1-record-card ${ranked ? 'is-ranked' : 'is-unranked'}`}
              key={key}
              data-category={key}
            >
              <div className="no1-record-card-head">
                <span className="no1-record-category">
                  <Icon size={14} aria-hidden="true" />
                  <span>{label}</span>
                </span>
                {ranked && (
                  <span className="no1-record-badge">
                    <Trophy size={11} aria-hidden="true" />
                    <span>No.1</span>
                  </span>
                )}
              </div>

              <div className="no1-record-metric">
                <strong>
                  {days} {days === 1 ? 'day' : 'days'}
                </strong>
                <span>{ranked ? 'Total at No.1' : 'Not ranked yet'}</span>
              </div>

              {ranked && (
                <dl className="no1-record-details">
                  <div>
                    <dt>Current streak</dt>
                    <dd>
                      {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
                    </dd>
                  </div>
                  <div>
                    <dt>First reached</dt>
                    <dd>{formatFirstReachedDate(firstDate)}</dd>
                  </div>
                </dl>
              )}
            </article>
          );
        })}
      </div>

      {monthlyGroups.length > 0 && (
        <details className="no1-record-months">
          <summary>
            <span>Monthly history</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="no1-record-months-grid">
            {monthlyGroups.map(({ key, label, monthlyHistory }) => (
              <div className="no1-record-month-group" key={key}>
                <h3>{label}</h3>
                <ul>
                  {monthlyHistory.map(({ month, days }) => (
                    <li key={month}>
                      <span>{monthLabel(month)}</span>
                      <strong>
                        {days} {days === 1 ? 'day' : 'days'}
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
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
  const [legacyTotalDays, setLegacyTotalDays] = useState(null);
  const [trackingStart, setTrackingStart] = useState(null);
  const [legacyError, setLegacyError] = useState(null);
  useEffect(() => {
    if (!p) return undefined;
    let active = true;
    setLegacy(null);
    setLegacyTotalDays(null);
    setTrackingStart(null);
    setLegacyError(null);
    fetchWithTimeout(`/api/ranking-history?playerId=${encodeURIComponent(id)}`, {
      cache: 'no-store',
      credentials: 'include',
    })
      .then(async (response) => {
        if (!active) return null;
        if (response.status === 401) {
          setLegacyError('Sign in to your team account to view private No. 1 history.');
          return null;
        }
        if (!response.ok) throw new Error('Ranking history unavailable.');
        return response.json();
      })
      .then((response) => {
        if (!active || !response) return;
        if (
          !Number.isSafeInteger(response.totalDays) ||
          response.totalDays < 0 ||
          !Array.isArray(response.legacy)
        )
          throw new Error('Ranking history response is invalid.');
        setLegacy(response.legacy);
        setLegacyTotalDays(response.totalDays);
        setTrackingStart(response.trackingStart || null);
      })
      .catch(() =>
        active &&
        setLegacyError('Official No. 1 history is temporarily unavailable. Try again later.'),
      );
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
      <No1RankingRecord
        legacy={legacy}
        totalDays={legacyTotalDays}
        trackingStart={trackingStart}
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
