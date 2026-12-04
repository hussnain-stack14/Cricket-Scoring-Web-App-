'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  CircleDot,
  Download,
  FileText,
  Percent,
  Star,
  Target,
  Trophy,
} from 'lucide-react';
import { inspectMatchStates, result as matchResult } from '../lib/engine';
import { compareStatistic, sortStatistics, teamStatistics } from '../lib/statistics';
import { downloadCsv, printReport } from '../lib/reports';
import { Avatar, Button, Select, Tabs } from './ui';
import ShareLinkManager from './public/ShareLinkManager';

const battingSorts = [
  ['runs', 'Most runs'],
  ['average', 'Best average'],
  ['strikeRate', 'Highest strike rate'],
  ['highest', 'Highest score'],
];
const bowlingSorts = [
  ['wickets', 'Most wickets'],
  ['economy', 'Best economy'],
  ['bowlingAverage', 'Best average'],
  ['bestWickets', 'Best bowling figures'],
];
const show = (value, decimals = 2) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'number' && !Number.isInteger(value)
      ? value.toFixed(decimals)
      : value;

function Metric({ title, value, Icon }) {
  return (
    <div className="team-stat-metric">
      <span className="team-stat-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <strong>{value}</strong>
      <span className="team-stat-label">{title}</span>
    </div>
  );
}

function formatTeamMatchDate(match) {
  const dateOnly = !match.scheduledAt && /^\d{4}-\d{2}-\d{2}$/.test(match.date || '');
  const value = match.scheduledAt || (match.date ? `${match.date}T00:00:00Z` : '');
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
  }).format(date);
}

function getTeamMatchRows(team, data) {
  return data.matches
    .filter((match) => match.teams.some((matchTeam) => matchTeam.id === team.id))
    .map((match) => {
      const teamIndex = match.teams.findIndex((matchTeam) => matchTeam.id === team.id);
      const opponent = match.teams[1 - teamIndex];
      const matchInnings = data.innings.filter((inning) => inning.matchId === match.id);
      const matchEvents = data.events.filter((event) => event.matchId === match.id);
      const history =
        match.status === 'completed' ? inspectMatchStates(match, matchInnings, matchEvents) : null;
      const firstBat =
        Number.isInteger(match.firstBat) && [0, 1].includes(match.firstBat) ? match.firstBat : null;
      let outcome =
        match.status === 'live' || match.status === 'in_progress'
          ? 'Live'
          : match.status === 'scheduled'
            ? 'Upcoming'
            : match.status === 'draft'
              ? 'Draft'
              : match.status === 'cancelled'
                ? 'Cancelled'
                : 'Match record';
      let resultTone = match.status === 'cancelled' ? 'neutral' : 'pending';
      let score = '';
      let margin = '';

      if (match.status === 'completed') {
        const states = history?.ok ? history.states : null;
        if (states?.length === 2 && states.every((state) => state.done) && firstBat !== null) {
          const teamBattedFirst = match.teams[firstBat].id === team.id;
          const teamScore = states[teamBattedFirst ? 0 : 1].runs;
          const opponentScore = states[teamBattedFirst ? 1 : 0].runs;
          outcome =
            teamScore === opponentScore ? 'Tied' : teamScore > opponentScore ? 'Won' : 'Lost';
          resultTone = outcome.toLowerCase();
          score = `${teamScore} - ${opponentScore}`;
          if (outcome !== 'Tied') margin = matchResult(match, states);
        } else {
          outcome = 'Result unavailable';
          resultTone = 'neutral';
        }
      }

      const scheduledTime = Date.parse(match.scheduledAt || match.date || '');
      return {
        match,
        opponent,
        opponentProfile: data.teams.find((item) => item.id === opponent?.id),
        outcome,
        resultTone,
        score,
        margin,
        date: formatTeamMatchDate(match),
        timestamp: Number.isFinite(scheduledTime) ? scheduledTime : 0,
      };
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

function TeamMatchRow({ entry, team }) {
  return (
    <article className="team-profile-match-row">
      <div className="team-match-identities">
        <div className="team-match-side">
          <Avatar name={team.name} src={team.logo} kind="team" />
          <strong>{team.name}</strong>
        </div>
        <span className="team-match-versus">vs</span>
        <div className="team-match-side">
          <Avatar
            name={entry.opponent?.name || 'Opponent'}
            src={entry.opponentProfile?.logo}
            kind="team"
          />
          <strong>{entry.opponent?.name || 'Opponent'}</strong>
        </div>
      </div>
      <div className="team-match-result-details">
        <span className={`team-match-outcome ${entry.resultTone}`}>{entry.outcome}</span>
        {entry.date && (
          <time dateTime={entry.match.scheduledAt || entry.match.date}>{entry.date}</time>
        )}
        {entry.score && <span className="team-match-score">{entry.score}</span>}
        {entry.margin && <span className="team-match-margin">{entry.margin}</span>}
      </div>
      <Link
        className="team-match-open"
        href={`/app/match/?id=${encodeURIComponent(entry.match.id)}`}
        aria-label={`${entry.match.status === 'completed' ? 'View scorecard' : 'Open match'}: ${team.name} vs ${entry.opponent?.name || 'Opponent'}`}
      >
        {entry.match.status === 'completed' ? 'View scorecard' : 'Open match'}
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </article>
  );
}

function TeamPerformerRow({ player, rank, kind, profile }) {
  const name = profile?.name || player.name;
  const figure =
    kind === 'batting'
      ? `${player.runs} runs · ${show(player.average)} average`
      : `${player.wickets} wickets · ${show(player.economy)} economy`;
  return (
    <div className="team-performer-row">
      <span className="team-performer-rank">{rank}</span>
      <Avatar name={name} src={profile?.photo} />
      <span className="team-performer-info">
        <strong>{name}</strong>
        <small>{figure}</small>
      </span>
    </div>
  );
}

function TeamSquadCard({ player, team }) {
  const isCaptain = team.captain === player.id;
  const isKeeper = team.keeper === player.id;
  return (
    <div className="team-squad-card">
      <Avatar name={player.name} src={player.photo} />
      <strong>{player.name}</strong>
      <span>{player.role || 'Squad member'}</span>
      {(isCaptain || isKeeper) && (
        <div className="team-squad-badges">
          {isCaptain && <small>Captain</small>}
          {isKeeper && <small>Wicketkeeper</small>}
        </div>
      )}
    </div>
  );
}

function PlayerStatisticCard({ player, kind, profile }) {
  const batting = kind === 'batting';
  const name = profile?.name || player.name;
  const mainStats = batting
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
  const secondaryStats = batting
    ? [
        ['Strike rate', show(player.strikeRate)],
        ['Highest', show(player.highest)],
        ['50s', player.fifties],
        ['100s', player.hundreds],
        ['4s', player.fours],
        ['6s', player.sixes],
      ]
    : [
        ['Average', show(player.bowlingAverage)],
        ['Strike rate', show(player.bowlingStrikeRate)],
        ['Best', show(player.bestFigures)],
        ['Maidens', player.maidens],
      ];

  return (
    <Link
      className={`team-player-stat-card ${batting ? 'batting' : 'bowling'}`}
      href={`/app/player/?id=${encodeURIComponent(player.id)}`}
      aria-label={`View ${name}'s profile`}
    >
      <div className="team-player-stat-heading">
        <Avatar name={name} src={profile?.photo} />
        <span className="team-player-stat-identity">
          <strong>{name}</strong>
          <small>{profile?.role || 'Player'}</small>
        </span>
        <ArrowRight size={17} aria-hidden="true" />
      </div>
      <div className="team-player-stat-primary">
        {mainStats.map(([label, value]) => (
          <span key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </span>
        ))}
      </div>
      <div className="team-player-stat-secondary">
        {secondaryStats.map(([label, value]) => (
          <span key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </span>
        ))}
      </div>
    </Link>
  );
}

function ProfileEmpty({ children }) {
  return <p className="team-profile-empty">{children}</p>;
}

const recordIcons = [ChartNoAxesCombined, ChartNoAxesCombined, Star, Activity, CircleDot, Target];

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

export default function TeamStatistics({ team, data, onBack, onEdit, session }) {
  const [tab, setTab] = useState('Overview');
  const [battingSort, setBattingSort] = useState('runs');
  const [bowlingSort, setBowlingSort] = useState('wickets');
  const [playerA, setPlayerA] = useState(team.squad[0]?.id ?? '');
  const [playerB, setPlayerB] = useState(team.squad[1]?.id ?? team.squad[0]?.id ?? '');
  const [exportError, setExportError] = useState('');
  const stats = useMemo(
    () => teamStatistics(team.id, data.matches, data.innings, data.events),
    [team.id, data.matches, data.innings, data.events],
  );
  const playerProfiles = useMemo(
    () => new Map(data.players.map((player) => [player.id, player])),
    [data.players],
  );
  const playerProfile = (player) =>
    playerProfiles.get(player.id) || team.squad.find((member) => member.id === player.id);
  const matchRows = useMemo(
    () => getTeamMatchRows(team, data),
    [team, data.matches, data.innings, data.events, data.teams],
  );
  const completedMatches = matchRows.filter((entry) => entry.match.status === 'completed');
  const recentMatches = completedMatches.slice(0, 3);
  const firstWin = [...completedMatches].reverse().find((entry) => entry.outcome === 'Won');
  const canShareTeamStats =
    !!session?.teamId &&
    ['owner', 'scorer'].includes(session.role) &&
    data.teams.some((item) => item.id === team.id);
  const sortDirection = (key) =>
    ['average', 'economy', 'bowlingAverage', 'bowlingStrikeRate'].includes(key) ? 'asc' : 'desc';
  const battingRows = sortStatistics(stats.batting, battingSort, sortDirection(battingSort));
  const bowlingRows =
    bowlingSort === 'bestWickets'
      ? sortStatistics(sortStatistics(stats.bowling, 'bestRuns', 'asc'), 'bestWickets', 'desc')
      : sortStatistics(stats.bowling, bowlingSort, sortDirection(bowlingSort));
  const topBatters = sortStatistics(
    stats.batting.filter((player) => player.qualified && player.performanceScore !== null),
    'performanceScore',
  ).slice(0, 3);
  const topBowlers = sortStatistics(
    stats.bowling.filter((player) => player.qualified && player.performanceScore !== null),
    'performanceScore',
  ).slice(0, 3);
  const topRunScorer = sortStatistics(
    stats.batting.filter((player) => player.runs > 0),
    'runs',
  )[0];
  const highestScorer = sortStatistics(
    stats.batting.filter((player) => player.highest !== null),
    'highest',
  )[0];
  const mostWickets = sortStatistics(
    stats.bowling.filter((player) => player.wickets > 0),
    'wickets',
  )[0];
  const bestBowling = sortStatistics(
    sortStatistics(
      stats.bowling.filter((player) => player.bestRuns !== null),
      'bestRuns',
      'asc',
    ),
    'bestWickets',
  )[0];
  const recordCards = [
    { title: 'Highest team score', value: show(stats.highest) },
    { title: 'Lowest team score', value: show(stats.lowest) },
    {
      title: 'Highest individual score',
      value: show(highestScorer?.highest),
      detail: highestScorer?.name,
    },
    {
      title: 'Most runs',
      value: show(topRunScorer?.runs),
      detail: topRunScorer?.name,
    },
    {
      title: 'Most wickets',
      value: show(mostWickets?.wickets),
      detail: mostWickets?.name,
    },
    {
      title: 'Best bowling figures',
      value: show(bestBowling?.bestFigures),
      detail: bestBowling?.name,
    },
  ];
  const comparePlayers = [
    ...new Map(
      [...team.squad, ...stats.batting, ...stats.bowling].map((player) => [player.id, player]),
    ).values(),
  ];
  const selectedA = playerA || comparePlayers[0]?.id || '';
  const selectedB =
    playerB && playerB !== selectedA
      ? playerB
      : (comparePlayers.find((player) => player.id !== selectedA)?.id ?? selectedA);
  const batterA = stats.batting.find((player) => player.id === selectedA);
  const batterB = stats.batting.find((player) => player.id === selectedB);
  const bowlerA = stats.bowling.find((player) => player.id === selectedA);
  const bowlerB = stats.bowling.find((player) => player.id === selectedB);
  const playerName = (id) => comparePlayers.find((player) => player.id === id)?.name ?? 'Player';

  function exportTable(kind, rows) {
    const isBatting = kind === 'Batting';
    const columns = isBatting
      ? [
          ['Rank', 'rank'],
          ['Player', 'name'],
          ['Matches', 'matches'],
          ['Innings', 'innings'],
          ['Runs', 'runs'],
          ['Balls', 'balls'],
          ['Highest score', 'highest'],
          ['Average', 'average'],
          ['Strike rate', 'strikeRate'],
          ['Fours', 'fours'],
          ['Sixes', 'sixes'],
          ['Not outs', 'notOuts'],
          ['30s', 'thirties'],
          ['50s', 'fifties'],
          ['100s', 'hundreds'],
        ]
      : [
          ['Rank', 'rank'],
          ['Player', 'name'],
          ['Matches', 'matches'],
          ['Innings', 'innings'],
          ['Overs', 'overs'],
          ['Legal balls', 'balls'],
          ['Runs conceded', 'runs'],
          ['Wickets', 'wickets'],
          ['Bowling average', 'bowlingAverage'],
          ['Economy rate', 'economy'],
          ['Bowling strike rate', 'bowlingStrikeRate'],
          ['Dot balls', 'dots'],
          ['Maidens', 'maidens'],
          ['Best figures', 'bestFigures'],
        ];
    downloadCsv(
      `${team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${kind.toLowerCase()}.csv`,
      columns.map(([label]) => label),
      rows.map((player, index) =>
        columns.map(([, key]) => (key === 'rank' ? index + 1 : (player[key] ?? ''))),
      ),
    );
  }

  function exportTeamReport() {
    const battingColumns = [
      ['Player', 'name'],
      ['Matches', 'matches'],
      ['Innings', 'innings'],
      ['Runs', 'runs'],
      ['Balls', 'balls'],
      ['Average', 'average'],
      ['Strike rate', 'strikeRate'],
      ['Highest', 'highest'],
      ['Fours', 'fours'],
      ['Sixes', 'sixes'],
      ['Not outs', 'notOuts'],
      ['30s', 'thirties'],
      ['50s', 'fifties'],
      ['100s', 'hundreds'],
    ];
    const bowlingColumns = [
      ['Player', 'name'],
      ['Matches', 'matches'],
      ['Innings', 'innings'],
      ['Overs', 'overs'],
      ['Runs', 'runs'],
      ['Wickets', 'wickets'],
      ['Average', 'bowlingAverage'],
      ['Economy', 'economy'],
      ['Strike rate', 'bowlingStrikeRate'],
      ['Dots', 'dots'],
      ['Maidens', 'maidens'],
      ['Best', 'bestFigures'],
    ];
    try {
      setExportError('');
      printReport({
        title: `${team.name} · Team statistics`,
        subtitle: 'Completed matches only',
        sections: [
          {
            title: 'Team overview',
            headers: [
              'Matches',
              'Won',
              'Lost',
              'Tied',
              'No results',
              'Runs',
              'Wickets',
              'Win %',
              'Highest',
              'Lowest',
            ],
            rows: [
              [
                stats.matches,
                stats.won,
                stats.lost,
                stats.tied,
                stats.noResults,
                stats.runs,
                stats.wickets,
                show(stats.winPercentage),
                show(stats.highest),
                show(stats.lowest),
              ],
            ],
          },
          {
            title: 'Batting leaderboard',
            headers: battingColumns.map(([label]) => label),
            rows: battingRows.map((player) => battingColumns.map(([, key]) => player[key] ?? '—')),
          },
          {
            title: 'Bowling leaderboard',
            headers: bowlingColumns.map(([label]) => label),
            rows: bowlingRows.map((player) => bowlingColumns.map(([, key]) => player[key] ?? '—')),
          },
        ],
      });
    } catch (error) {
      setExportError(error.message || 'Could not open the report. Allow pop-ups and try again.');
    }
  }

  function exportComparison() {
    const rows = [
      ['Matches', 'matches', false, batterA?.matches, batterB?.matches],
      ['Runs', 'runs', false, batterA?.runs, batterB?.runs],
      ['Average', 'average', false, batterA?.average, batterB?.average],
      ['Strike rate', 'strikeRate', false, batterA?.strikeRate, batterB?.strikeRate],
      ['Highest score', 'highest', false, batterA?.highest, batterB?.highest],
      ['Fours', 'fours', false, batterA?.fours, batterB?.fours],
      ['Sixes', 'sixes', false, batterA?.sixes, batterB?.sixes],
      ['Wickets', 'wickets', false, bowlerA?.wickets, bowlerB?.wickets],
      ['Economy', 'economy', true, bowlerA?.economy, bowlerB?.economy],
      ['Bowling average', 'bowlingAverage', true, bowlerA?.bowlingAverage, bowlerB?.bowlingAverage],
      [
        'Bowling strike rate',
        'bowlingStrikeRate',
        true,
        bowlerA?.bowlingStrikeRate,
        bowlerB?.bowlingStrikeRate,
      ],
      ['Dot balls', 'dots', false, bowlerA?.dots, bowlerB?.dots],
      ['Best bowling', 'bestFigures', null, bowlerA?.bestFigures, bowlerB?.bestFigures],
    ];
    const headers = ['Metric', playerName(selectedA), playerName(selectedB), 'Edge'];
    const values = rows.map(([label, key, lower, a, b]) => {
      const better = lower === null ? null : compareStatistic(a, b, key, lower);
      return [
        label,
        show(a),
        show(b),
        better === 'a'
          ? playerName(selectedA)
          : better === 'b'
            ? playerName(selectedB)
            : 'Not enough data',
      ];
    });
    downloadCsv(
      `${team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-player-comparison.csv`,
      headers,
      values,
    );
    try {
      setExportError('');
      printReport({
        title: `${team.name} · Player comparison`,
        subtitle: `${playerName(selectedA)} compared with ${playerName(selectedB)}`,
        sections: [{ title: 'Batting and bowling', headers, rows: values }],
      });
    } catch (error) {
      setExportError(error.message || 'Could not open the report. Allow pop-ups and try again.');
    }
  }

  return (
    <section className="team-statistics">
      {onBack && (
        <button className="team-profile-back" onClick={onBack}>
          <ArrowLeft size={17} aria-hidden="true" /> Teams
        </button>
      )}
      <header className="team-profile-hero">
        <div className="team-profile-identity">
          <Avatar name={team.name} src={team.logo} kind="team" className="team-profile-logo" />
          <div className="team-profile-title">
            <span className="team-profile-kicker">Team profile</span>
            <h1 aria-label={`${team.name} statistics`}>{team.name}</h1>
            <p>Team performance, squad and match history</p>
          </div>
        </div>
        <div className="team-profile-actions">
          {onEdit && (
            <button type="button" className="button team-profile-edit-button" onClick={onEdit}>
              Edit team
            </button>
          )}
          {canShareTeamStats && (
            <div className="team-profile-share">
              <ShareLinkManager
                type="team"
                resourceId={team.id}
                resourceName={team.name}
                buttonLabel="Share Team Stats"
              />
            </div>
          )}
          <Button secondary onClick={exportTeamReport}>
            <FileText size={16} aria-hidden="true" /> Report PDF
          </Button>
        </div>
      </header>
      <div className="team-stat-grid team-profile-stat-grid">
        {[
          { title: 'Matches played', value: stats.matches, Icon: CalendarDays },
          { title: 'Wins', value: stats.won, Icon: Trophy },
          { title: 'Losses', value: stats.lost, Icon: Target },
          {
            title: 'Win rate',
            value: stats.winPercentage === null ? '—' : `${show(stats.winPercentage)}%`,
            Icon: Percent,
          },
          { title: 'Runs scored', value: stats.runs, Icon: Activity },
          { title: 'Wickets', value: stats.wickets, Icon: CircleDot },
          { title: 'Highest score', value: show(stats.highest), Icon: Star },
        ].map((metric) => (
          <Metric key={metric.title} {...metric} />
        ))}
      </div>
      {exportError && (
        <p role="alert" className="notice error">
          {exportError}
        </p>
      )}
      {stats.incompleteCompleted > 0 && (
        <p className="notice error" role="status">
          {stats.incompleteCompleted} completed match{stats.incompleteCompleted === 1 ? '' : 'es'}{' '}
          is still missing scorecard data on this device. It is excluded until sync finishes.
        </p>
      )}
      {stats.invalidHistory > 0 && (
        <p className="notice error" role="alert">
          {stats.invalidHistory} completed match{stats.invalidHistory === 1 ? '' : 'es'} have
          scoring history that needs review. Their saved deliveries are retained and excluded from
          these totals.
        </p>
      )}

      <Tabs
        id="team-profile-tabs"
        label={`${team.name} profile sections`}
        items={['Overview', 'Batting', 'Bowling', 'Match History', 'Compare']}
        value={tab}
        onChange={setTab}
      />
      <div
        className="team-profile-tab-panel"
        role="tabpanel"
        id="team-profile-tabs-panel"
        aria-labelledby={`team-profile-tabs-${tab}`}
        tabIndex={0}
      >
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
                    {recentMatches.map((entry) => (
                      <TeamMatchRow key={entry.match.id} entry={entry} team={team} />
                    ))}
                  </div>
                ) : (
                  <ProfileEmpty>
                    No completed matches have been recorded for this team yet.
                  </ProfileEmpty>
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
                        <TeamPerformerRow
                          key={player.id}
                          player={player}
                          rank={index + 1}
                          kind="batting"
                          profile={playerProfile(player)}
                        />
                      ))
                    ) : (
                      <ProfileEmpty>
                        Not enough completed batting data to rank players yet.
                      </ProfileEmpty>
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
                        <TeamPerformerRow
                          key={player.id}
                          player={player}
                          rank={index + 1}
                          kind="bowling"
                          profile={playerProfile(player)}
                        />
                      ))
                    ) : (
                      <ProfileEmpty>
                        Not enough completed bowling data to rank players yet.
                      </ProfileEmpty>
                    )}
                  </section>
                </div>
              </section>
            </div>

            <div className={`team-profile-lower-grid ${firstWin ? '' : 'single-column'}`}>
              <section className="team-profile-panel">
                <div className="team-profile-panel-heading">
                  <h2>Team squad</h2>
                  <span>
                    {team.squad.length} {team.squad.length === 1 ? 'player' : 'players'}
                  </span>
                </div>
                {team.squad.length ? (
                  <div className="team-profile-squad-preview">
                    {team.squad.map((player) => (
                      <TeamSquadCard key={player.id} player={player} team={team} />
                    ))}
                  </div>
                ) : (
                  <div className="team-profile-empty team-profile-squad-empty">
                    <p>No players are assigned to this team yet.</p>
                    {onEdit && (
                      <button type="button" onClick={onEdit}>
                        Add players
                      </button>
                    )}
                  </div>
                )}
              </section>

              {firstWin && (
                <aside className="team-journey-card">
                  <span className="team-journey-icon" aria-hidden="true">
                    <Trophy size={20} />
                  </span>
                  <span className="team-profile-kicker">Team journey</span>
                  <h2>Earliest recorded win</h2>
                  <p>vs {firstWin.opponent?.name || 'Opponent'}</p>
                  {firstWin.date && (
                    <time dateTime={firstWin.match.scheduledAt || firstWin.match.date}>
                      {firstWin.date}
                    </time>
                  )}
                </aside>
              )}
            </div>
            <section className="team-profile-panel team-profile-records-panel">
              <div className="team-profile-panel-heading">
                <h2>Team records</h2>
              </div>
              {stats.matches ? (
                <TeamRecordCards records={recordCards} />
              ) : (
                <ProfileEmpty>
                  No completed match records have been recorded for this team yet.
                </ProfileEmpty>
              )}
            </section>
          </>
        )}

        {tab === 'Match History' && (
          <section className="team-profile-panel">
            <div className="team-profile-panel-heading">
              <h2>Match history</h2>
              <span>
                {matchRows.length} {matchRows.length === 1 ? 'match' : 'matches'}
              </span>
            </div>
            {matchRows.length ? (
              <div className="team-profile-match-list">
                {matchRows.map((entry) => (
                  <TeamMatchRow key={entry.match.id} entry={entry} team={team} />
                ))}
              </div>
            ) : (
              <ProfileEmpty>No matches have been recorded for this team yet.</ProfileEmpty>
            )}
          </section>
        )}

        {tab === 'Batting' && (
          <>
            <div className="stats-toolbar">
              <Select
                label="Sort batting by"
                value={battingSort}
                onChange={(event) => setBattingSort(event.target.value)}
                options={battingSorts.map(([id, name]) => ({ id, name }))}
              />
              <Button secondary onClick={() => exportTable('Batting', battingRows)}>
                <Download size={16} /> CSV
              </Button>
            </div>
            <div className="team-player-stat-grid">
              {battingRows.length ? (
                battingRows.map((player) => (
                  <PlayerStatisticCard
                    key={player.id}
                    player={player}
                    kind="batting"
                    profile={playerProfile(player)}
                  />
                ))
              ) : (
                <ProfileEmpty>
                  No batting figures have been recorded for this team yet.
                </ProfileEmpty>
              )}
            </div>
          </>
        )}

        {tab === 'Bowling' && (
          <>
            <div className="stats-toolbar">
              <Select
                label="Sort bowling by"
                value={bowlingSort}
                onChange={(event) => setBowlingSort(event.target.value)}
                options={bowlingSorts.map(([id, name]) => ({ id, name }))}
              />
              <Button secondary onClick={() => exportTable('Bowling', bowlingRows)}>
                <Download size={16} /> CSV
              </Button>
            </div>
            <div className="team-player-stat-grid">
              {bowlingRows.length ? (
                bowlingRows.map((player) => (
                  <PlayerStatisticCard
                    key={player.id}
                    player={player}
                    kind="bowling"
                    profile={playerProfile(player)}
                  />
                ))
              ) : (
                <ProfileEmpty>
                  No bowling figures have been recorded for this team yet.
                </ProfileEmpty>
              )}
            </div>
          </>
        )}

        {tab === 'Compare' && (
          <>
            {comparePlayers.length < 2 ? (
              <p className="notice">Add at least two players to this squad to compare players.</p>
            ) : (
              <>
                <div className="two-col">
                  <Select
                    label="First player"
                    value={selectedA}
                    onChange={(event) => {
                      const next = event.target.value;
                      setPlayerA(next);
                      if (next === selectedB)
                        setPlayerB(comparePlayers.find((player) => player.id !== next)?.id ?? '');
                    }}
                    options={comparePlayers}
                  />
                  <Select
                    label="Second player"
                    value={selectedB}
                    onChange={(event) => {
                      const next = event.target.value;
                      setPlayerB(next);
                      if (next === selectedA)
                        setPlayerA(comparePlayers.find((player) => player.id !== next)?.id ?? '');
                    }}
                    options={comparePlayers.filter((player) => player.id !== selectedA)}
                  />
                </div>
                <div className="comparison-table-wrap">
                  <table className="comparison-table">
                    <thead>
                      <tr>
                        <th>Statistic</th>
                        <th>{playerName(selectedA)}</th>
                        <th>{playerName(selectedB)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ['Matches', 'matches', false, batterA?.matches, batterB?.matches],
                        ['Runs', 'runs', false, batterA?.runs, batterB?.runs],
                        ['Average', 'average', false, batterA?.average, batterB?.average],
                        [
                          'Strike rate',
                          'strikeRate',
                          false,
                          batterA?.strikeRate,
                          batterB?.strikeRate,
                        ],
                        ['Highest score', 'highest', false, batterA?.highest, batterB?.highest],
                        ['Fours', 'fours', false, batterA?.fours, batterB?.fours],
                        ['Sixes', 'sixes', false, batterA?.sixes, batterB?.sixes],
                        ['Wickets', 'wickets', false, bowlerA?.wickets, bowlerB?.wickets],
                        ['Economy', 'economy', true, bowlerA?.economy, bowlerB?.economy],
                        [
                          'Bowling average',
                          'bowlingAverage',
                          true,
                          bowlerA?.bowlingAverage,
                          bowlerB?.bowlingAverage,
                        ],
                        [
                          'Bowling strike rate',
                          'bowlingStrikeRate',
                          true,
                          bowlerA?.bowlingStrikeRate,
                          bowlerB?.bowlingStrikeRate,
                        ],
                        ['Dot balls', 'dots', false, bowlerA?.dots, bowlerB?.dots],
                        [
                          'Best bowling',
                          'bestFigures',
                          null,
                          bowlerA?.bestFigures,
                          bowlerB?.bestFigures,
                        ],
                      ].map(([label, key, lower, a, b]) => {
                        const better = lower === null ? null : compareStatistic(a, b, key, lower);
                        return (
                          <tr key={label}>
                            <th>{label}</th>
                            <td className={better === 'a' ? 'comparison-better' : ''}>{show(a)}</td>
                            <td className={better === 'b' ? 'comparison-better' : ''}>{show(b)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="help">
                  Highlighted figures are better for that measure. A dash means the figure is
                  undefined; close comparisons need more data.
                </p>
                <Button secondary onClick={exportComparison}>
                  <FileText size={16} /> Export comparison
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
