'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar } from '../ui';
import CreaseLogo from '../CreaseLogo';

function show(value, suffix = '') {
  if (value === null || value === undefined) return '—';
  return `${typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(2) : value}${suffix}`;
}

function dateLabel(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(date);
}

function updatedLabel(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : `${new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(date)} UTC`;
}

function Metric({ label, value }) {
  return (
    <div className="public-team-metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

const battingFields = [
  ['Matches', 'matches'],
  ['Runs', 'runs'],
  ['Average', 'average'],
  ['Strike rate', 'strikeRate'],
  ['Fours', 'fours'],
  ['Sixes', 'sixes'],
  ['Fifties', 'fifties'],
  ['Hundreds', 'hundreds'],
];
const bowlingFields = [
  ['Matches', 'matches'],
  ['Overs', 'overs'],
  ['Runs conceded', 'runs'],
  ['Wickets', 'wickets'],
  ['Average', 'bowlingAverage'],
  ['Economy', 'economy'],
  ['Strike rate', 'bowlingStrikeRate'],
];

function PlayerList({ title, rows, fields }) {
  return (
    <section className="public-share-card public-player-section">
      <div className="public-section-heading">
        <h2>{title}</h2>
        <span>{rows.length} players</span>
      </div>
      {rows.length ? (
        <div className="public-player-list">
          {rows.map((player, index) => (
            <article className="public-player-card" key={`${player.name}-${index}`}>
              <h3>{player.name}</h3>
              <dl>
                {fields.map(([label, key]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{show(player[key])}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      ) : (
        <p className="public-muted">No completed-match figures yet.</p>
      )}
    </section>
  );
}

export default function PublicTeamView({ token, initialTeam }) {
  const [teamData, setTeamData] = useState(initialTeam);
  const [format, setFormat] = useState(initialTeam.filters.format);
  const [period, setPeriod] = useState(initialTeam.filters.period);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (format === initialTeam.filters.format && period === initialTeam.filters.period) return;
    const controller = new AbortController();
    const search = new URLSearchParams();
    if (format) search.set('format', format);
    if (period) search.set('period', period);
    const query = search.size ? `?${search}` : '';
    setLoading(true);
    setMessage('');
    fetch(`/api/public/team/${encodeURIComponent(token)}${query}`, {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) {
          setUnavailable(true);
          return;
        }
        if (!response.ok) throw new Error('Statistics could not be updated.');
        const latest = await response.json();
        setTeamData(latest);
        setUnavailable(false);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setMessage('Could not update these statistics. Try again.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [format, initialTeam.filters.format, initialTeam.filters.period, period, token]);

  if (unavailable)
    return (
      <main className="public-share-shell">
        <header className="public-share-brand">
          <Link href="/" aria-label="Crease home">
            <CreaseLogo size="small" />
          </Link>
        </header>
        <section className="public-share-card public-share-unavailable">
          <h1>This sharing link is no longer available</h1>
          <p>The team may have turned off sharing or the link may have expired.</p>
        </section>
      </main>
    );

  const { team, stats } = teamData;
  return (
    <main className="public-share-shell">
      <header className="public-share-brand">
        <Link href="/" aria-label="Crease home">
          <CreaseLogo size="small" />
        </Link>
        <span className="public-viewer-label">Public team performance</span>
      </header>
      <section className="public-share-card public-team-heading">
        <Avatar name={team.name} src={team.logo} kind="team" className="public-team-logo" />
        <div>
          <span className="public-eyebrow">Public Team Performance</span>
          <h1>{team.name}</h1>
          {team.description && <p>{team.description}</p>}
          <small>Updated {updatedLabel(teamData.lastUpdated)}</small>
        </div>
      </section>

      <section className="public-share-card public-team-overview">
        <div className="public-section-heading">
          <h2>Team overview</h2>
          <span>{loading ? 'Updating…' : 'Completed matches'}</span>
        </div>
        <div className="public-team-metrics">
          <Metric label="Matches" value={stats.matches} />
          <Metric label="Wins" value={stats.won} />
          <Metric label="Losses" value={stats.lost} />
          <Metric label="Ties" value={stats.tied} />
          <Metric label="No results" value={stats.noResults} />
          <Metric label="Runs scored" value={stats.runs} />
          <Metric label="Wickets taken" value={stats.wickets} />
          <Metric label="Highest score" value={show(stats.highest)} />
          <Metric
            label="Win rate"
            value={stats.winPercentage === null ? '—' : show(stats.winPercentage, '%')}
          />
        </div>
      </section>

      <section className="public-team-filters" aria-label="Statistics filters">
        <label>
          <span>Match format</span>
          <select value={format} onChange={(event) => setFormat(event.target.value)}>
            <option value="">All formats</option>
            {teamData.availableFormats.map((overs) => (
              <option value={overs} key={overs}>
                {overs} overs
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Time period</span>
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="">All time</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last year</option>
          </select>
        </label>
      </section>
      {message && (
        <p className="public-update-error" role="alert">
          {message}
        </p>
      )}
      {stats.incompleteCompleted > 0 && (
        <p className="notice" role="status">
          {stats.incompleteCompleted} completed match{stats.incompleteCompleted === 1 ? '' : 'es'}{' '}
          still need scorecard data and are not included.
        </p>
      )}
      {stats.invalidHistory > 0 && (
        <p className="notice error" role="alert">
          {stats.invalidHistory} completed match{stats.invalidHistory === 1 ? '' : 'es'} have scoring
          history that needs review and are not included.
        </p>
      )}

      <PlayerList title="Batting" rows={stats.batting} fields={battingFields} />
      <PlayerList title="Bowling" rows={stats.bowling} fields={bowlingFields} />

      <section className="public-share-card public-team-history">
        <div className="public-section-heading">
          <h2>Match history</h2>
          <span>Latest {teamData.matchHistory.length}</span>
        </div>
        {teamData.matchHistory.length ? (
          <div className="public-match-history-list">
            {teamData.matchHistory.map((match, index) => (
              <article className="public-match-history-row" key={`${match.date}-${index}`}>
                <div>
                  <strong>vs {match.opponent}</strong>
                  <span>{dateLabel(match.date)} · {match.format}</span>
                </div>
                <div className="public-history-result">
                  <strong>{match.result}</strong>
                  <span>
                    {match.teamScore} · {match.opponentScore}
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="public-muted">No completed match results for these filters.</p>
        )}
      </section>
      <footer className="public-share-footer">Shared with Crease</footer>
    </main>
  );
}
