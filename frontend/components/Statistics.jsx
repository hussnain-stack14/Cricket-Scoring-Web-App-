'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { Avatar, Empty, Field, Tabs } from './ui';
import TeamStatistics from './TeamStatistics';
import {
  defaultQualification,
  playerTotals,
  rankPlayers,
  rankingMetrics,
  requiresQualification,
} from '../lib/leaderboards';
import { fetchWithTimeout } from '../lib/request';
const display = (value) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'number' && !Number.isInteger(value)
      ? value.toFixed(2)
      : value;
const primaryValue = (player, category, metric) =>
  metric === 'battingPerformance'
    ? `${player.runs} runs`
    : metric === 'bowlingPerformance'
      ? `${player.wickets} wickets`
      : display(player[metric]);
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
function RankingCard({ player, category, metric, columns, label, currentLeader }) {
  return (
    <article className={'ranking-card ranking-card-' + Math.min(player.rank, 3)}>
      <span className={'rank-badge rank-' + player.rank}>{player.rank}</span>
      <Avatar name={player.name} src={player.photo} className="ranking-avatar" />
      <div className="ranking-card-player">
        <Link href={'/app/player/?id=' + player.id}>{player.name}</Link>
        <small>
          {player.matches} match{player.matches === 1 ? '' : 'es'}
          {player.archived ? ' · Archived' : ''}
        </small>
        {currentLeader && <em className="ranking-current-no1">Current team No. 1</em>}
      </div>
      <div className="ranking-card-primary">
        <strong>{primaryValue(player, category, metric)}</strong>
        <span>{label || 'Performance'}</span>
      </div>
      <dl>
        {columns.map(([key, title]) => (
          <div key={key}>
            <dt title={title}>{title}</dt>
            <dd>{display(player[key])}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
export default function Statistics({ data }) {
  const [category, setCategory] = useState('Batters'),
    [metric, setMetric] = useState('battingPerformance'),
    [teamId, setTeamId] = useState(''),
    [format, setFormat] = useState(''),
    [period, setPeriod] = useState(''),
    [tournament, setTournament] = useState('');
  const [currentLeaders, setCurrentLeaders] = useState({});
  const [criteria, setCriteria] = useState({
    ...defaultQualification,
  });
  useEffect(() => {
    let active = true;
    fetchWithTimeout('/api/ranking-history?leaders=1')
      .then(async (response) => {
        if (!response.ok) throw new Error('No ranking snapshots.');
        return response.json();
      })
      .then((response) => active && setCurrentLeaders(response.leaders || {}))
      .catch(() => active && setCurrentLeaders({}));
    return () => {
      active = false;
    };
  }, []);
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
  const columns =
    category === 'Batters'
      ? [
          ['matches', 'Matches'],
          ['runs', 'Runs'],
          ['average', 'Average'],
          ['strikeRate', 'SR'],
          ['fours', '4s'],
          ['sixes', '6s'],
        ]
      : category === 'Bowlers'
        ? [
            ['matches', 'Matches'],
            ['overs', 'Overs'],
            ['conceded', 'Runs conceded'],
            ['wickets', 'Wickets'],
            ['bowlingAverage', 'Average'],
            ['economy', 'Economy'],
          ]
        : [
            ['matches', 'Matches'],
            ['runs', 'Runs'],
            ['average', 'Bat avg'],
            ['wickets', 'Wickets'],
            ['economy', 'Economy'],
            ['battingRating', 'Bat rating'],
            ['bowlingRating', 'Bowl rating'],
            ['allRounderRating', 'All-round rating'],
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
            <TeamStatistics
              team={{
                ...team,
                squad: data.memberships
                  .filter((m) => m.teamId === team.id)
                  .map((m) => data.players.find((p) => p.id === m.playerId))
                  .filter(Boolean),
              }}
              data={data}
            />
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
                      metric={metric}
                      columns={columns}
                      label={label}
                      currentLeader={currentLeaders[category]?.playerId === player.id}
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
