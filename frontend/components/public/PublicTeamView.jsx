'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  CircleDot,
  Download,
  FileText,
  Percent,
  Share2,
  Star,
  Target,
  Trophy,
} from 'lucide-react';
import { Avatar, Select, Tabs } from '../ui';
import CreaseLogo from '../CreaseLogo';
import { printReport } from '../../lib/reports';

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

function scoreParts(value) {
  const parsed = /^(\d+)\/(\d+)$/.exec(String(value || ''));
  return parsed ? { runs: Number(parsed[1]), wickets: Number(parsed[2]) } : null;
}

function resultDetails(match) {
  const team = scoreParts(match.teamScore);
  const opponent = scoreParts(match.opponentScore);
  if (/tied/i.test(match.result || '') || (team && opponent && team.runs === opponent.runs))
    return { outcome: 'Tied', margin: '', tone: 'tied' };
  if (!team || !opponent) return { outcome: 'Result', margin: '', tone: 'neutral' };
  const won = team.runs > opponent.runs;
  const margin = String(match.result || '').split(' won by ')[1];
  return {
    outcome: won ? 'Won' : 'Lost',
    margin: margin ? `${won ? 'Won' : 'Lost'} by ${margin}` : '',
    tone: won ? 'won' : 'lost',
  };
}

function Metric({ label, value, Icon }) {
  return (
    <div className="team-stat-metric">
      <span className="team-stat-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <strong>{value}</strong>
      <span className="team-stat-label">{label}</span>
    </div>
  );
}

function PublicMatchRow({ match, team, expanded, onToggle }) {
  const details = resultDetails(match);
  return (
    <article className="team-profile-match-row">
      <div className="team-match-identities">
        <div className="team-match-side">
          <Avatar name={team.name} src={team.logo} kind="team" />
          <strong>{team.name}</strong>
        </div>
        <span className="team-match-versus">vs</span>
        <div className="team-match-side">
          <Avatar name={match.opponent} kind="team" />
          <strong>{match.opponent}</strong>
        </div>
      </div>
      <div className="team-match-result-details">
        <span className={`team-match-outcome ${details.tone}`}>{details.outcome}</span>
        <time dateTime={match.date || undefined}>{dateLabel(match.date)}</time>
        <span className="team-match-score">
          {match.teamScore} · {match.opponentScore}
        </span>
        {details.margin && <span className="team-match-margin">{details.margin}</span>}
      </div>
      <button type="button" className="team-match-open" aria-expanded={expanded} onClick={onToggle}>
        {expanded ? 'Hide score summary' : 'View score summary'}
        <ArrowRight size={14} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="team-match-summary">
          <strong>Public score summary</strong>
          <span>
            {team.name}: {match.teamScore}
          </span>
          <span>
            {match.opponent}: {match.opponentScore}
          </span>
          <small>{match.result}</small>
        </div>
      )}
    </article>
  );
}

function PublicPerformerRow({ player, rank, kind }) {
  const figures =
    kind === 'batting'
      ? `${player.runs} runs · ${show(player.average)} average`
      : `${player.wickets} wickets · ${show(player.economy)} economy`;
  return (
    <div className="team-performer-row">
      <span className="team-performer-rank">{rank}</span>
      <Avatar name={player.name} />
      <span className="team-performer-info">
        <strong>{player.name}</strong>
        <small>{figures}</small>
      </span>
    </div>
  );
}

function PublicSquadCard({ player }) {
  return (
    <div className="team-squad-card">
      <Avatar name={player.name} src={player.photo} />
      <strong>{player.name}</strong>
      <span>
        {player.role ||
          `${player.matches} matches · ${player.runs} runs · HS ${show(player.highest)}`}
      </span>
    </div>
  );
}

function PublicPlayerCard({ player, kind }) {
  const batting = kind === 'batting';
  const primary = batting
    ? [
        ['Matches', player.matches],
        ['Innings', player.innings],
        ['Runs', player.runs],
        ['Average', show(player.average)],
      ]
    : [
        ['Matches', player.matches],
        ['Overs', player.overs],
        ['Wickets', player.wickets],
        ['Economy', show(player.economy)],
      ];
  const secondary = batting
    ? [
        ['Strike rate', show(player.strikeRate)],
        ['Highest', show(player.highest)],
        ['50s', player.fifties],
        ['100s', player.hundreds],
        ['Fours', player.fours],
        ['Sixes', player.sixes],
      ]
    : [
        ['Average', show(player.bowlingAverage)],
        ['Strike rate', show(player.bowlingStrikeRate)],
        ['Best', show(player.bestFigures)],
        ['Maidens', player.maidens],
      ];

  return (
    <article className={`team-player-stat-card public-team-player-card ${kind}`}>
      <div className="team-player-stat-heading">
        <Avatar name={player.name} src={player.photo} />
        <span className="team-player-stat-identity">
          <strong>{player.name}</strong>
          <small>{player.role || 'Player statistics'}</small>
        </span>
      </div>
      <div className="team-player-stat-primary">
        {primary.map(([label, value]) => (
          <span key={label}>
            <small>{label}</small>
            <strong>{show(value)}</strong>
          </span>
        ))}
      </div>
      <div className="team-player-stat-secondary">
        {secondary.map(([label, value]) => (
          <span key={label}>
            <small>{label}</small>
            <strong>{show(value)}</strong>
          </span>
        ))}
      </div>
    </article>
  );
}

function PlayerList({ rows, kind }) {
  return rows.length ? (
    <div className="team-player-stat-grid">
      {rows.map((player, index) => (
        <PublicPlayerCard key={`${player.name}-${index}`} player={player} kind={kind} />
      ))}
    </div>
  ) : (
    <p className="team-profile-empty">
      No {kind} figures have been recorded for this team in the selected matches.
    </p>
  );
}

const recordIcons = [Trophy, Target, Star, Activity, CircleDot, ChartNoAxesCombined];

function TeamRecordCards({ records }) {
  return (
    <div className="team-profile-records-grid">
      {records.map((record, index) => {
        const RecordIcon = recordIcons[index];
        return (
          <article className="team-profile-record-card" key={record.title}>
            <RecordIcon size={18} aria-hidden="true" />
            <span>{record.title}</span>
            <strong>{record.value}</strong>
            {record.detail && <small>{record.detail}</small>}
          </article>
        );
      })}
    </div>
  );
}

function bestFigures(player) {
  const parsed = /^(\d+)\/(\d+)$/.exec(String(player.bestFigures || ''));
  return parsed ? { wickets: Number(parsed[1]), runs: Number(parsed[2]) } : null;
}

export default function PublicTeamView({ token, initialTeam }) {
  const [teamData, setTeamData] = useState(initialTeam);
  const [format, setFormat] = useState(initialTeam.filters.format);
  const [period, setPeriod] = useState(initialTeam.filters.period);
  const [tab, setTab] = useState('Overview');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [expandedMatch, setExpandedMatch] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const topBatters = teamData.stats.batting.filter((player) => player.runs > 0).slice(0, 3);
  const topBowlers = teamData.stats.bowling.filter((player) => player.wickets > 0).slice(0, 3);
  const recentMatches = teamData.matchHistory.slice(0, 3);
  const squad = useMemo(
    () =>
      [...teamData.stats.batting]
        .filter((player) => player.matches > 0)
        .sort((a, b) => b.matches - a.matches || b.runs - a.runs),
    [teamData.stats.batting],
  );
  const squadPreview = squad.slice(0, 6);
  const compareRows = useMemo(
    () =>
      teamData.matchHistory
        .map((match) => ({
          match,
          team: scoreParts(match.teamScore),
          opponent: scoreParts(match.opponentScore),
        }))
        .filter((row) => row.team && row.opponent),
    [teamData.matchHistory],
  );
  const compareSummary = useMemo(() => {
    const total = compareRows.length;
    if (!total) return null;
    const teamWins = compareRows.filter((row) => row.team.runs > row.opponent.runs).length;
    const opponentWins = compareRows.filter((row) => row.team.runs < row.opponent.runs).length;
    const tied = total - teamWins - opponentWins;
    const teamRuns = compareRows.reduce((sum, row) => sum + row.team.runs, 0);
    const opponentRuns = compareRows.reduce((sum, row) => sum + row.opponent.runs, 0);
    const teamWickets = compareRows.reduce((sum, row) => sum + row.team.wickets, 0);
    const opponentWickets = compareRows.reduce((sum, row) => sum + row.opponent.wickets, 0);
    return {
      total,
      teamWins,
      opponentWins,
      tied,
      teamAverageRuns: teamRuns / total,
      opponentAverageRuns: opponentRuns / total,
      teamAverageWickets: teamWickets / total,
      opponentAverageWickets: opponentWickets / total,
    };
  }, [compareRows]);

  useEffect(() => {
    if (format === initialTeam.filters.format && period === initialTeam.filters.period) {
      setTeamData(initialTeam);
      setUnavailable(false);
      setMessage('');
      setFeedback('');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const search = new URLSearchParams();
    if (format) search.set('format', format);
    if (period) search.set('period', period);
    const query = search.size ? `?${search}` : '';
    setLoading(true);
    setMessage('');
    setFeedback('');
    setExpandedMatch(null);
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
        if (error.name !== 'AbortError')
          setMessage('Could not update these statistics. Try again.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [format, initialTeam.filters.format, initialTeam.filters.period, period, token]);

  async function sharePublicLink() {
    setFeedback('');
    setMessage('');
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${teamData.team.name} team statistics`,
          text: `View ${teamData.team.name}'s public cricket statistics on Crease.`,
          url: window.location.href,
        });
        return;
      }
      if (!navigator.clipboard?.writeText)
        throw new Error('Sharing is unavailable in this browser. Copy the page URL to share it.');
      await navigator.clipboard.writeText(window.location.href);
      setFeedback('Public link copied to clipboard.');
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not share this link. Try copying the page URL.',
      );
    }
  }

  function downloadReport() {
    const battingColumns = [
      ['Player', 'name'],
      ['Matches', 'matches'],
      ['Innings', 'innings'],
      ['Runs', 'runs'],
      ['Average', 'average'],
      ['Strike rate', 'strikeRate'],
      ['Highest', 'highest'],
      ['Fours', 'fours'],
      ['Sixes', 'sixes'],
      ['Fifties', 'fifties'],
      ['Hundreds', 'hundreds'],
    ];
    const bowlingColumns = [
      ['Player', 'name'],
      ['Matches', 'matches'],
      ['Overs', 'overs'],
      ['Runs conceded', 'runs'],
      ['Wickets', 'wickets'],
      ['Average', 'bowlingAverage'],
      ['Economy', 'economy'],
      ['Strike rate', 'bowlingStrikeRate'],
      ['Best figures', 'bestFigures'],
      ['Maidens', 'maidens'],
    ];
    try {
      setMessage('');
      setFeedback('');
      printReport({
        title: `${teamData.team.name} · Team statistics`,
        subtitle: `Public report · Updated ${updatedLabel(teamData.lastUpdated)}`,
        sections: [
          {
            title: 'Team overview',
            headers: [
              'Matches',
              'Wins',
              'Losses',
              'Ties',
              'Win rate',
              'Runs',
              'Wickets',
              'Highest score',
              'Lowest score',
            ],
            rows: [
              [
                teamData.stats.matches,
                teamData.stats.won,
                teamData.stats.lost,
                teamData.stats.tied,
                show(teamData.stats.winPercentage, '%'),
                teamData.stats.runs,
                teamData.stats.wickets,
                show(teamData.stats.highest),
                show(teamData.stats.lowest),
              ],
            ],
          },
          {
            title: 'Batting',
            headers: battingColumns.map(([label]) => label),
            rows: teamData.stats.batting.map((player) =>
              battingColumns.map(([, field]) => player[field] ?? '—'),
            ),
          },
          {
            title: 'Bowling',
            headers: bowlingColumns.map(([label]) => label),
            rows: teamData.stats.bowling.map((player) =>
              bowlingColumns.map(([, field]) => player[field] ?? '—'),
            ),
          },
          {
            title: 'Match history',
            headers: ['Date', 'Format', 'Opponent', 'Result', 'Team score', 'Opponent score'],
            rows: teamData.matchHistory.map((match) => [
              dateLabel(match.date),
              match.format,
              match.opponent,
              match.result,
              match.teamScore,
              match.opponentScore,
            ]),
          },
        ],
      });
      setFeedback('Report opened. Choose Save as PDF in the print dialog.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The report could not be opened.');
    }
  }

  if (unavailable)
    return (
      <main className="public-share-shell public-team-profile">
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
  const highestScorer = [...stats.batting]
    .filter((player) => player.highest !== null)
    .sort((a, b) => b.highest - a.highest)[0];
  const mostRuns = stats.batting.find((player) => player.runs > 0);
  const mostWickets = stats.bowling.find((player) => player.wickets > 0);
  const bestBowler = stats.bowling
    .filter((player) => bestFigures(player)?.wickets > 0)
    .sort((a, b) => {
      const aFigures = bestFigures(a);
      const bFigures = bestFigures(b);
      return bFigures.wickets - aFigures.wickets || aFigures.runs - bFigures.runs;
    })[0];
  const recordCards = [
    { title: 'Highest team score', value: show(stats.highest) },
    { title: 'Lowest team score', value: show(stats.lowest) },
    {
      title: 'Highest individual score',
      value: show(highestScorer?.highest),
      detail: highestScorer?.name,
    },
    { title: 'Most runs', value: show(mostRuns?.runs), detail: mostRuns?.name },
    { title: 'Most wickets', value: show(mostWickets?.wickets), detail: mostWickets?.name },
    {
      title: 'Best bowling figures',
      value: show(bestBowler?.bestFigures),
      detail: bestBowler?.name,
    },
  ];
  const metrics = [
    { title: 'Matches played', value: stats.matches, Icon: CalendarDays },
    { title: 'Wins', value: stats.won, Icon: Trophy },
    { title: 'Losses', value: stats.lost, Icon: Target },
    {
      title: 'Win percentage',
      value: stats.winPercentage === null ? '—' : `${show(stats.winPercentage)}%`,
      Icon: Percent,
    },
    { title: 'Runs scored', value: stats.runs, Icon: Activity },
    { title: 'Wickets taken', value: stats.wickets, Icon: CircleDot },
    { title: 'Highest score', value: show(stats.highest), Icon: Star },
  ];

  return (
    <main className="public-share-shell team-statistics public-team-profile">
      <header className="public-share-brand">
        <Link href="/" aria-label="Crease home">
          <CreaseLogo size="small" />
        </Link>
        <span className="public-viewer-label">Public team statistics</span>
      </header>

      <section className="team-profile-hero">
        <div className="team-profile-identity">
          <Avatar name={team.name} src={team.logo} kind="team" className="team-profile-logo" />
          <div className="team-profile-title">
            <span className="team-profile-kicker">Team profile</span>
            <h1>{team.name}</h1>
            {team.description && <p>{team.description}</p>}
            <small className="public-profile-updated">
              <CalendarDays size={14} aria-hidden="true" />
              Updated {updatedLabel(teamData.lastUpdated)}
            </small>
          </div>
        </div>
        <div className="team-profile-actions">
          <div className="team-profile-share">
            <button type="button" className="button" onClick={sharePublicLink}>
              <Share2 size={16} aria-hidden="true" />
              Share Team Stats
            </button>
          </div>
          <button type="button" className="button" onClick={downloadReport}>
            <Download size={16} aria-hidden="true" />
            Download Report
          </button>
        </div>
      </section>

      <div className="team-stat-grid team-profile-stat-grid">
        {metrics.map((metric) => (
          <Metric key={metric.title} {...metric} />
        ))}
      </div>
      {message && (
        <p role="alert" className="notice error">
          {message}
        </p>
      )}
      {feedback && (
        <p role="status" className="public-profile-feedback">
          {feedback}
        </p>
      )}
      {stats.incompleteCompleted > 0 && (
        <p className="notice">
          {stats.incompleteCompleted} completed match
          {stats.incompleteCompleted === 1 ? '' : 'es'} still need scorecard data and are not
          included.
        </p>
      )}
      {stats.invalidHistory > 0 && (
        <p className="notice error" role="alert">
          {stats.invalidHistory} completed match
          {stats.invalidHistory === 1 ? '' : 'es'} have scoring history that needs review and are
          not included.
        </p>
      )}

      <Tabs
        id="public-team-profile-tabs"
        label={`${team.name} profile sections`}
        items={['Overview', 'Batting', 'Bowling', 'Match History', 'Compare']}
        value={tab}
        onChange={setTab}
      />
      <div
        className="team-profile-tab-panel"
        role="tabpanel"
        id="public-team-profile-tabs-panel"
        aria-labelledby={`public-team-profile-tabs-${tab}`}
        tabIndex={0}
      >
        <div className="stats-toolbar public-team-profile-filters">
          <Select
            label="Match format"
            value={format}
            onChange={(event) => setFormat(event.target.value)}
            options={[
              { id: '', name: 'All formats' },
              ...teamData.availableFormats.map((overs) => ({
                id: overs,
                name: `${overs} overs`,
              })),
            ]}
          />
          <Select
            label="Time period"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
            options={[
              { id: '', name: 'All time' },
              { id: '30', name: 'Last 30 days' },
              { id: '90', name: 'Last 90 days' },
              { id: '365', name: 'Last year' },
            ]}
          />
          {loading && <span role="status">Updating statistics…</span>}
        </div>
        {tab === 'Overview' && (
          <>
            <div className="team-profile-overview-grid">
              <section className="team-profile-panel">
                <div className="team-profile-panel-heading">
                  <h2>Recent matches</h2>
                  <button type="button" onClick={() => setTab('Match History')}>
                    See all <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
                {recentMatches.length ? (
                  <div className="team-profile-match-list">
                    {recentMatches.map((match, index) => (
                      <PublicMatchRow
                        key={`${match.date}-${match.opponent}-${index}`}
                        match={match}
                        team={team}
                        expanded={expandedMatch === index}
                        onToggle={() => setExpandedMatch(expandedMatch === index ? null : index)}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="team-profile-empty">No completed matches in this report yet.</p>
                )}
              </section>

              <section className="team-profile-panel">
                <div className="team-profile-panel-heading">
                  <h2>Top performers</h2>
                </div>
                <div className="team-performer-groups">
                  <section className="team-performer-group">
                    <div className="team-performer-group-heading">
                      <h3>Batting</h3>
                      <button type="button" onClick={() => setTab('Batting')}>
                        View all
                      </button>
                    </div>
                    {topBatters.length ? (
                      topBatters.map((player, index) => (
                        <PublicPerformerRow
                          key={`${player.name}-${index}`}
                          player={player}
                          rank={index + 1}
                          kind="batting"
                        />
                      ))
                    ) : (
                      <p className="team-profile-empty">
                        Not enough completed batting data to rank players.
                      </p>
                    )}
                  </section>
                  <section className="team-performer-group">
                    <div className="team-performer-group-heading">
                      <h3>Bowling</h3>
                      <button type="button" onClick={() => setTab('Bowling')}>
                        View all
                      </button>
                    </div>
                    {topBowlers.length ? (
                      topBowlers.map((player, index) => (
                        <PublicPerformerRow
                          key={`${player.name}-${index}`}
                          player={player}
                          rank={index + 1}
                          kind="bowling"
                        />
                      ))
                    ) : (
                      <p className="team-profile-empty">
                        Not enough completed bowling data to rank players.
                      </p>
                    )}
                  </section>
                </div>
              </section>
            </div>

            <section className="team-profile-panel public-team-squad-panel">
              <div className="team-profile-panel-heading">
                <div>
                  <h2>Team squad</h2>
                  <p>Players listed in the completed matches shared in this report.</p>
                </div>
                <button type="button" onClick={() => setTab('Batting')}>
                  View batting <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
              {squad.length ? (
                <div className="team-profile-squad-preview">
                  {squadPreview.map((player, index) => (
                    <PublicSquadCard key={`${player.name}-${index}`} player={player} />
                  ))}
                </div>
              ) : (
                <p className="team-profile-empty">
                  No player names are available in the completed match records.
                </p>
              )}
              {squad.length > squadPreview.length && (
                <p className="public-squad-count">
                  Showing {squadPreview.length} of {squad.length} player records.
                </p>
              )}
            </section>

            <section className="team-profile-panel team-profile-records-panel">
              <div className="team-profile-panel-heading">
                <div>
                  <h2>Team records</h2>
                  <p>Best figures recorded in completed matches.</p>
                </div>
              </div>
              {stats.matches ? (
                <TeamRecordCards records={recordCards} />
              ) : (
                <p className="team-profile-empty">
                  No completed match records have been recorded for this team yet.
                </p>
              )}
            </section>
          </>
        )}

        {tab === 'Batting' && (
          <section className="team-profile-panel">
            <div className="team-profile-panel-heading">
              <div>
                <h2>Batting</h2>
                <p>Player batting figures from the selected completed matches.</p>
              </div>
              <span>{stats.batting.length} players</span>
            </div>
            <PlayerList rows={stats.batting} kind="batting" />
          </section>
        )}

        {tab === 'Bowling' && (
          <section className="team-profile-panel">
            <div className="team-profile-panel-heading">
              <div>
                <h2>Bowling</h2>
                <p>Player bowling figures from the selected completed matches.</p>
              </div>
              <span>{stats.bowling.length} players</span>
            </div>
            <PlayerList rows={stats.bowling} kind="bowling" />
          </section>
        )}

        {tab === 'Match History' && (
          <section className="team-profile-panel">
            <div className="team-profile-panel-heading">
              <div>
                <h2>Match history</h2>
                <p>Final scores included in this public report.</p>
              </div>
              <span>{teamData.matchHistory.length} matches</span>
            </div>
            {teamData.matchHistory.length ? (
              <div className="team-profile-match-list">
                {teamData.matchHistory.map((match, index) => (
                  <PublicMatchRow
                    key={`${match.date}-${match.opponent}-${index}`}
                    match={match}
                    team={team}
                    expanded={expandedMatch === `history-${index}`}
                    onToggle={() =>
                      setExpandedMatch(
                        expandedMatch === `history-${index}` ? null : `history-${index}`,
                      )
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="team-profile-empty">No completed matches in this report yet.</p>
            )}
          </section>
        )}

        {tab === 'Compare' && (
          <section className="team-profile-panel">
            <div className="team-profile-panel-heading">
              <div>
                <h2>Team vs opponents</h2>
                <p>Aggregate comparison from available public score summaries.</p>
              </div>
              {compareSummary && <span>{compareSummary.total} matches</span>}
            </div>
            {compareSummary ? (
              <div className="comparison-table-wrap">
                <table className="comparison-table">
                  <thead>
                    <tr>
                      <th scope="col">Measure</th>
                      <th scope="col">{team.name}</th>
                      <th scope="col">Opponents</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">Wins</th>
                      <td>{compareSummary.teamWins}</td>
                      <td>{compareSummary.opponentWins}</td>
                    </tr>
                    <tr>
                      <th scope="row">Ties</th>
                      <td>{compareSummary.tied}</td>
                      <td>{compareSummary.tied}</td>
                    </tr>
                    <tr>
                      <th scope="row">Average runs</th>
                      <td>{show(compareSummary.teamAverageRuns)}</td>
                      <td>{show(compareSummary.opponentAverageRuns)}</td>
                    </tr>
                    <tr>
                      <th scope="row">Average wickets lost</th>
                      <td>{show(compareSummary.teamAverageWickets)}</td>
                      <td>{show(compareSummary.opponentAverageWickets)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="team-profile-empty">
                No complete score summaries are available to compare yet.
              </p>
            )}
          </section>
        )}
      </div>
      <footer className="public-profile-footer">Public team statistics · Crease</footer>
    </main>
  );
}
