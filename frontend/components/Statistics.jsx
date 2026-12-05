'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  CalendarDays,
  ChevronDown,
  CircleDot,
  Clock3,
  Flame,
  Gauge,
  Hash,
  Info,
  Medal,
  Percent,
  Shield,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { Avatar, Empty, Field, Tabs } from './ui';
import TeamStatistics from './TeamStatistics';
import {
  defaultQualification,
  playerTotals,
  rankPlayers,
  rankingMetrics,
  requiresQualification,
} from '../lib/leaderboards';
import { teamStatistics } from '../lib/statistics';
import { rankingSnapshotCategories } from '../lib/rankingHistory';
import { fetchWithTimeout } from '../lib/request';
const display = (value) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'number' && !Number.isInteger(value)
      ? value.toFixed(2)
      : value;
function FilterSelect({ label, options, ...props }) {
  return (
    <Field label={label}>
      <select {...props}>
        {options.map((option) => (
          <option key={option.id ?? option} value={option.id ?? option}>
            {option.name ?? option}
          </option>
        ))}
      </select>
    </Field>
  );
}
const STAT_ICONS = {
  innings: Hash,
  runs: TrendingUp,
  average: Percent,
  strikeRate: Zap,
  fours: Target,
  sixes: Flame,
  fifties: Award,
  hundreds: Trophy,
  matches: CalendarDays,
  overs: Clock3,
  maidens: Shield,
  conceded: Activity,
  wickets: CircleDot,
  bowlingAverage: Percent,
  economy: Gauge,
  bowlingStrikeRate: Zap,
  threeWickets: Medal,
  fourWickets: Medal,
  fiveWickets: Medal,
};

function StatStrip({ items, className = '' }) {
  return (
    <dl className={`ranking-stat-strip ${className}`.trim()}>
      {items.map(([key, label, value]) => {
        const Icon = STAT_ICONS[key];
        return (
          <div key={key} data-stat={key}>
            <dt title={label}>
              {Icon && <Icon size={11} className="ranking-stat-icon" aria-hidden="true" />}
              <span>{label}</span>
            </dt>
            <dd>{display(value)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function TeamReportCard({ team, data }) {
  const stats = teamStatistics(team.id, data.matches, data.innings, data.events);
  return (
    <article className="team-report-card">
      <div className="team-report-header">
        <Avatar name={team.name} src={team.logo} kind="team" className="team-report-avatar" />
        <div>
          <span className="team-report-rank">Team report</span>
          <h2>{team.name}</h2>
        </div>
      </div>
      <StatStrip
        items={[
          ['matches', 'Matches', stats.matches],
          ['won', 'Won', stats.won],
          ['lost', 'Lost', stats.lost],
          ['tied', 'Tied', stats.tied],
          ['runs', 'Runs', stats.runs],
          ['wickets', 'Wickets', stats.wickets],
          ['winRate', 'Win rate', stats.winPercentage === null ? null : `${display(stats.winPercentage)}%`],
        ]}
      />
    </article>
  );
}

function RankingCard({ player, category, label, no1Days }) {
  const no1Category = rankingSnapshotCategories[category];
  const no1Value = no1Category ? no1Days?.[no1Category] : null;
  const no1Total = Number.isInteger(no1Value) && no1Value > 0 ? no1Value : null;
  const primary =
    category === 'Batters'
      ? [`${display(player.runs)} runs`, 'Batting Performance']
      : category === 'Bowlers'
        ? [`${display(player.wickets)} wickets`, 'Bowling Performance']
        : [`${display(player.runs)} runs`, 'Batting & bowling performance'];
  const categoryBadge =
    category === 'Batters' ? 'B' : category === 'Bowlers' ? 'BW' : 'AR';
  return (
    <Link
      href={'/app/player/?id=' + player.id}
      className={`ranking-card ranking-card-${Math.min(player.rank, 3)} ranking-card-category-${category.toLowerCase().replace(/[^a-z]/g, '-')}`}
      aria-label={`View ${player.name}'s profile`}
    >
      <div className={`ranking-card-header${no1Total !== null ? ' has-no1' : ''}`}>
        <span className={'rank-badge rank-' + player.rank}>{player.rank}</span>
        <span className="ranking-category-badge" aria-hidden="true">
          {categoryBadge}
        </span>
        <div className="ranking-card-player">
          <span>{player.name}</span>
          <div className="ranking-card-meta">
            <span>
              {display(player.matches)} match{player.matches === 1 ? '' : 'es'}
              {player.archived ? ' · Archived' : ''}
            </span>
          </div>
        </div>
        {no1Total !== null && (
          <div className="ranking-no1-row">
            <span className="ranking-current-no1">
              <Trophy size={11} aria-hidden="true" />
              <span>
                {no1Total} {no1Total === 1 ? 'day' : 'days'} as No.1
              </span>
            </span>
          </div>
        )}
        <div className="ranking-card-primary">
          {category === 'All-Rounders' ? (
            <>
              <strong>{display(player.runs)} <small>runs</small></strong>
              <strong>{display(player.wickets)} <small>wickets</small></strong>
              <span>{label || primary[1]}</span>
            </>
          ) : (
            <>
              <strong>{primary[0]}</strong>
              <span>{label || primary[1]}</span>
            </>
          )}
        </div>
      </div>
      <StatStrip
        className={`ranking-stat-strip-${category.toLowerCase().replace(/[^a-z]/g, '-')}`}
        items={
          category === 'Batters'
            ? [
                ['innings', 'Innings', player.innings],
                ['runs', 'Runs', player.runs],
                ['average', 'Average', player.average],
                ['strikeRate', 'Strike Rate', player.strikeRate],
                ['fours', 'Fours', player.fours],
                ['sixes', 'Sixes', player.sixes],
                ['fifties', 'Fifties', player.fifties],
                ['hundreds', 'Hundreds', player.hundreds],
              ]
            : category === 'Bowlers'
              ? [
                  ['matches', 'Matches', player.matches],
                  ['overs', 'Overs', player.overs],
                  ['maidens', 'Maidens', player.maidens],
                  ['conceded', 'Runs', player.conceded],
                  ['wickets', 'Wickets', player.wickets],
                  ['bowlingAverage', 'Average', player.bowlingAverage],
                  ['economy', 'Economy', player.economy],
                  ['bowlingStrikeRate', 'Strike Rate', player.bowlingStrikeRate],
                  ['threeWickets', '3W', player.threeWickets],
                  ['fourWickets', '4W', player.fourWickets],
                  ['fiveWickets', '5W', player.fiveWickets],
                ]
              : [
                  ['matches', 'Matches', player.matches],
                  ['runs', 'Runs', player.runs],
                  ['average', 'Average', player.average],
                  ['strikeRate', 'Strike Rate', player.strikeRate],
                  ['fours', 'Fours', player.fours],
                  ['sixes', 'Sixes', player.sixes],
                  ['fifties', 'Fifties', player.fifties],
                  ['hundreds', 'Hundreds', player.hundreds],
                  ['overs', 'Overs', player.overs],
                  ['wickets', 'Wickets', player.wickets],
                  ['bowlingAverage', 'Bowl Avg', player.bowlingAverage],
                  ['economy', 'Economy', player.economy],
                ]
        }
      />
    </Link>
  );
}
export default function Statistics({ data, session, lastSuccessfulSync }) {
  const [category, setCategory] = useState('Batters'),
    [metric, setMetric] = useState('battingPerformance'),
    [teamId, setTeamId] = useState(''),
    [format, setFormat] = useState(''),
    [period, setPeriod] = useState(''),
    [tournament, setTournament] = useState('');
  const [no1Days, setNo1Days] = useState({});
  const [criteria, setCriteria] = useState({
    ...defaultQualification,
  });
  const activeTeamKey = session?.workspaceKey || session?.teamId || '';
  useEffect(() => {
    let active = true;
    fetchWithTimeout('/api/ranking-history?leaders=1', {
      cache: 'no-store',
      credentials: 'include',
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('No ranking snapshots.');
        return response.json();
      })
      .then((response) => {
        if (!active) return;
        setNo1Days(
          response?.no1Days && typeof response.no1Days === 'object' ? response.no1Days : {},
        );
      })
      .catch(() => {
        if (!active) return;
        setNo1Days({});
      });
    return () => {
      active = false;
    };
  }, [activeTeamKey, session?.offlineCached, lastSuccessfulSync, data.matches.length]);
  const teams = useMemo(
    () => [
      ...new Map(
        [...data.matches.flatMap((m) => m.teams), ...data.teams].map((t) => [t.id, { ...t }]),
      ).values(),
    ],
    [data.teams, data.matches],
  );
  const since = period
    ? new Date(Date.now() - Number(period) * 86400000).toISOString().slice(0, 10)
    : '';
  const totals = useMemo(
    () => playerTotals(data, { teamId, format, since, tournament }),
    [data, teamId, format, since, tournament],
  );
  const rows = useMemo(
    () => (category === 'Team reports' ? [] : rankPlayers(totals, category, metric, criteria)),
    [totals, category, metric, criteria],
  );
  const provisionalRows = useMemo(
    () =>
      category === 'Team reports' || !requiresQualification(metric)
        ? []
        : rankPlayers(totals, category, metric, criteria, { provisional: true }),
    [totals, category, metric, criteria],
  );
  const tournaments = [
    ...new Set(
      data.matches
        .map((m) => m.tournamentId || m.tournament)
        .filter((t) => typeof t === 'string' && t),
    ),
  ];
  const label = rankingMetrics[category]?.find((m) => m[0] === metric)?.[1];
  const usesQualification = category !== 'Team reports' && requiresQualification(metric);
  const team = teams.find((t) => t.id === (teamId || teams[0]?.id));
  return (
    <section className="statistics-view leaderboards">
      <Tabs
        items={['Batters', 'Bowlers', 'All-Rounders', 'Team reports']}
        value={category}
        onChange={(value) => {
          setCategory(value);
          setMetric(rankingMetrics[value]?.[0][0] || 'runs');
        }}
        id="rankings"
        label="Statistics views"
      />
      <div className="ranking-filters">
        <FilterSelect
          label="Team"
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          options={[{ id: '', name: 'All Teams' }, ...teams]}
        />
        {category !== 'Team reports' && (
          <>
            <FilterSelect
              label="Match format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              options={[
                { id: '', name: 'All Formats' },
                ...[...new Set(data.matches.map((m) => m.rules.overs))]
                  .sort((a, b) => a - b)
                  .map((n) => ({ id: String(n), name: n + ' overs' })),
              ]}
            />
            <FilterSelect
              label="Time period"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              options={[
                { id: '', name: 'All Time' },
                { id: '30', name: 'Last 30 days' },
                { id: '90', name: 'Last 90 days' },
                { id: '365', name: 'Last year' },
              ]}
            />
            {tournaments.length > 0 && (
              <FilterSelect
                label="Tournament"
                value={tournament}
                onChange={(e) => setTournament(e.target.value)}
                options={[{ id: '', name: 'All tournaments' }, ...tournaments]}
              />
            )}
            <FilterSelect
              label="Ranking"
              value={metric}
              onChange={(e) => {
                if (e.target.value) setMetric(e.target.value);
              }}
              options={rankingMetrics[category].map(([id, name, dir]) => ({
                id,
                name: name + (dir === 'asc' ? ' ↑' : ' ↓'),
              }))}
            />
          </>
        )}
      </div>
      <div role="tabpanel" id="rankings-panel" aria-labelledby={'rankings-' + category}>
        {category === 'Team reports' ? (
          team ? (
            <>
              <TeamReportCard team={team} data={data} />
              <TeamStatistics
                team={{
                  ...team,
                  squad: data.memberships
                    .filter((m) => m.teamId === team.id)
                    .map((m) => data.players.find((p) => p.id === m.playerId))
                    .filter(Boolean),
                }}
                data={data}
                session={session}
              />
            </>
          ) : (
            <Empty title="No team reports yet">Complete a match to see team performance.</Empty>
          )
        ) : (
          <>
            <div className="ranking-heading">
              <div>
                <h2>{category === 'All-Rounders' ? 'Top All-Rounders' : `Top ${category}`}</h2>
                <p>
                  {category === 'Batters'
                    ? 'Batting Performance'
                    : category === 'Bowlers'
                      ? 'Bowling Performance'
                      : 'Overall Performance'}
                </p>
              </div>
              <span>
                {rows.length} {usesQualification ? 'qualified players' : 'players'}
              </span>
            </div>
            <details className="ranking-qualification ranking-explainer">
              <summary>
                <Info size={16} aria-hidden="true" />
                <span>How rankings work</span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <p className="help">
                Rankings use completed, included matches and stable tie-breakers. Batting
                performance compares runs, then average and strike rate. Bowling performance
                compares wickets, then lower average and economy.
              </p>
              <p className="help">
                Rate and rating tables need enough appearances and relevant balls; other players
                remain provisional.
              </p>
              {category === 'All-Rounders' && (
                <p className="help">
                  The performance rating combines the existing batting and bowling ratings. Legacy
                  Crease points remain a separate ranking method.
                </p>
              )}
            </details>
            {usesQualification && (
              <details className="ranking-qualification">
                <summary>Qualification</summary>
                <div className="ranking-filters">
                  {Object.entries(criteria)
                    .filter(
                      ([key]) =>
                        (category === 'Batters' &&
                          ['minBatInnings', 'minBatBalls'].includes(key)) ||
                        (category === 'Bowlers' &&
                          ['minBowlInnings', 'minBowlBalls'].includes(key)) ||
                        (category === 'All-Rounders' &&
                          [
                            'minBatInnings',
                            'minBatBalls',
                            'minBowlInnings',
                            'minBowlBalls',
                          ].includes(key)),
                    )
                    .map(([key, value]) => (
                      <Field
                        key={key}
                        label={
                          {
                            minBatInnings: 'Minimum batting innings',
                            minBatBalls: 'Minimum balls faced',
                            minBowlInnings: 'Minimum bowling appearances',
                            minBowlBalls: 'Minimum legal balls',
                          }[key]
                        }
                        type="number"
                        min="0"
                        max="100000"
                        value={value}
                        onChange={(e) =>
                          setCriteria({
                            ...criteria,
                            [key]: Math.max(0, Math.min(100000, Number(e.target.value) || 0)),
                          })
                        }
                      />
                    ))}
                </div>
              </details>
            )}
            {!rows.length ? (
              <Empty
                title={
                  !data.matches.some((match) => match.status === 'completed')
                    ? `No ${category === 'All-Rounders' ? 'all-rounder' : category === 'Bowlers' ? 'bowling' : 'batting'} stats yet`
                    : usesQualification
                      ? 'No qualifying performance records'
                      : 'No matching statistics'
                }
              >
                {!data.matches.some((match) => match.status === 'completed')
                  ? 'Finish matches to see rankings.'
                  : usesQualification
                    ? 'Finish more matches or adjust the qualification.'
                    : 'Try changing your filters.'}
              </Empty>
            ) : (
              <>
                <div key={category} className="ranking-cards" aria-label={`${category} rankings`}>
                  {rows.map((player) => (
                    <RankingCard
                      key={player.id}
                      player={player}
                      category={category}
                      label={label}
                      no1Days={no1Days[player.id]}
                    />
                  ))}
                </div>
              </>
            )}
            {usesQualification && provisionalRows.length > 0 && (
              <details className="ranking-qualification">
                <summary>Provisional players ({provisionalRows.length})</summary>
                <p className="help">
                  These players have recorded completed-match statistics but have not reached the
                  selected participation threshold.
                </p>
                <ul className="ranking-provisional-list">
                  {provisionalRows.map((p) => (
                    <li key={p.id}>
                      <Link href={'/app/player/?id=' + p.id}>{p.name}</Link>
                      <span>
                        {category === 'Batters'
                          ? p.battingProgress
                          : category === 'Bowlers'
                            ? p.bowlingProgress
                            : `${p.battingProgress}; ${p.bowlingProgress}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  );
}
