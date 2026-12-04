import { inspectMatchStates, overs, rate, result } from '../lib/engine.js';
import { buildScorecard } from '../lib/scorecard.js';
import { sortStatistics, teamStatistics } from '../lib/statistics.js';

function recordData(record) {
  return record?.data && typeof record.data === 'object'
    ? { ...record.data, id: record.recordId }
    : null;
}

function safeLogo(value) {
  return typeof value === 'string' &&
    value.length <= 90_000 &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    ? value
    : null;
}

function latestTimestamp(records) {
  const latest = records.reduce((current, record) => {
    const time = new Date(record?.updatedAt || 0).getTime();
    return Number.isFinite(time) && time > current ? time : current;
  }, 0);
  return latest ? new Date(latest).toISOString() : null;
}

function safeDate(value) {
  return typeof value === 'string' && value.length <= 40 ? value : null;
}

function inningsView(state, match, index) {
  const battingIndex = index === 0 ? match.firstBat : 1 - match.firstBat;
  const battingTeam = match.teams[battingIndex];
  const bowlingTeam = match.teams[1 - battingIndex];
  const byId = (id) => (id ? state.batting[id] || null : null);
  const currentBowler = state.bowling[state.bowler] || null;
  const runsLeft =
    index === 1 && state.target !== null ? Math.max(0, state.target - state.runs) : null;
  const ballsLeft = Math.max(0, match.rules.overs * 6 - state.balls);

  return {
    number: index + 1,
    battingTeam: battingTeam.name,
    bowlingTeam: bowlingTeam.name,
    runs: state.runs,
    wickets: state.wickets,
    balls: state.balls,
    overs: overs(state.balls),
    runRate: rate(state.runs, state.balls, 6),
    extras: { ...state.extras },
    partnership: state.partnership,
    striker: byId(state.striker)
      ? {
          name: byId(state.striker).name,
          runs: byId(state.striker).runs,
          balls: byId(state.striker).balls,
        }
      : null,
    nonStriker: byId(state.nonStriker)
      ? {
          name: byId(state.nonStriker).name,
          runs: byId(state.nonStriker).runs,
          balls: byId(state.nonStriker).balls,
        }
      : null,
    batters: Object.values(state.batting)
      .filter((player) => player.played)
      .map((player) => ({
        name: player.name,
        runs: player.runs,
        balls: player.balls,
        fours: player.fours,
        sixes: player.sixes,
        dismissal: player.out ? player.dismissal || 'Out' : 'Not out',
        strikeRate: rate(player.runs, player.balls, 100),
      })),
    bowlers: Object.values(state.bowling)
      .filter((player) => player.bowled)
      .map((player) => ({
        name: player.name,
        overs: overs(player.balls),
        maidens: player.maidens,
        runs: player.runs,
        wickets: player.wickets,
        economy: rate(player.runs, player.balls, 6),
      })),
    currentBowler: currentBowler
      ? {
          name: currentBowler.name,
          overs: overs(currentBowler.balls),
          maidens: currentBowler.maidens,
          runs: currentBowler.runs,
          wickets: currentBowler.wickets,
          economy: rate(currentBowler.runs, currentBowler.balls, 6),
        }
      : null,
    target: index === 1 ? state.target : null,
    runsLeft,
    ballsLeft: index === 1 ? ballsLeft : null,
    requiredRunRate:
      index === 1 && runsLeft !== null && ballsLeft > 0
        ? rate(runsLeft, ballsLeft, 6)
        : null,
    recentDeliveries: state.deliveries.slice(-12).map((delivery) => ({
      label: delivery.label,
      runs: delivery.total,
      extra: delivery.extra === 'none' ? null : delivery.extra,
      wicket: delivery.wicket?.kind || null,
    })),
  };
}

export function publicMatchData({ matchRecord, inningRecords, eventRecords, teamRecords }) {
  const match = recordData(matchRecord);
  if (
    !match ||
    !['live', 'completed'].includes(match.status) ||
    !Array.isArray(match.teams) ||
    match.teams.length !== 2 ||
    ![0, 1].includes(match.firstBat) ||
    !Number.isInteger(match.rules?.overs) ||
    match.rules.overs < 1 ||
    match.rules.overs > 50
  )
    return null;

  const innings = inningRecords.map(recordData).filter(Boolean);
  const events = eventRecords.map(recordData).filter(Boolean);
  const history = inspectMatchStates(match, innings, events);
  if (!history.ok) return null;

  const states = history.states.map((state, index) => {
    const prior = index === 1 ? history.states[0] : null;
    return { ...state, target: prior ? prior.runs + 1 : null };
  });
  const logos = new Map(
    teamRecords.map((record) => [record.recordId, safeLogo(record.data?.logo)]),
  );
  const matchTeams = match.teams.map((team) => ({
    name: String(team?.name || 'Team').slice(0, 100),
    logo: logos.get(team?.id) || null,
  }));
  let scorecard = null;
  if (match.status === 'completed') {
    try {
      scorecard = buildScorecard(match, states);
    } catch {
      scorecard = null;
    }
  }
  const records = [matchRecord, ...inningRecords, ...eventRecords];

  return {
    match: {
      status: match.status,
      date: safeDate(match.date),
      scheduledAt: safeDate(match.scheduledAt),
      venue: typeof match.venue === 'string' ? match.venue.slice(0, 160) : '',
      format:
        typeof match.format === 'string'
          ? match.format.slice(0, 80)
          : `${match.rules?.overs || ''} overs`,
      overs: match.rules?.overs || null,
      teams: matchTeams,
    },
    innings: states.map((state, index) => inningsView(state, match, index)),
    result: match.status === 'completed' && scorecard ? result(match, states) : null,
    scorecard,
    lastUpdated: latestTimestamp(records),
  };
}

const publicBattingFields = [
  'matches',
  'innings',
  'runs',
  'highest',
  'average',
  'strikeRate',
  'fours',
  'sixes',
  'fifties',
  'hundreds',
];
const publicBowlingFields = [
  'matches',
  'innings',
  'overs',
  'runs',
  'wickets',
  'bestFigures',
  'maidens',
  'bowlingAverage',
  'economy',
  'bowlingStrikeRate',
];

function publicPlayerRows(rows, fields) {
  return rows.map((row) =>
    Object.fromEntries([
      ['name', String(row.name || 'Player').slice(0, 100)],
      ...fields.map((field) => [field, row[field] ?? null]),
    ]),
  );
}

export function publicTeamData({
  teamRecord,
  matchRecords,
  inningRecords,
  eventRecords,
  format = '',
  period = '',
  now = new Date(),
}) {
  const team = recordData(teamRecord);
  if (!team) return null;

  const allMatches = matchRecords.map(recordData).filter(Boolean);
  const availableFormats = [
    ...new Set(
      allMatches
        .map((match) => match.rules?.overs)
        .filter((value) => Number.isInteger(value) && value > 0)
        .map(String),
    ),
  ].sort((a, b) => Number(a) - Number(b));
  const since = period
    ? new Date(now.getTime() - Number(period) * 86_400_000).toISOString().slice(0, 10)
    : '';
  const matches = allMatches.filter(
    (match) =>
      match.status === 'completed' &&
      match.statisticsExcluded !== true &&
      match.teams?.some((entry) => entry.id === team.id) &&
      (!format || String(match.rules?.overs) === format) &&
      (!since || Date.parse(match.scheduledAt || match.date) >= Date.parse(since)),
  );
  const matchIds = new Set(matches.map((match) => match.id));
  const innings = inningRecords
    .map(recordData)
    .filter((record) => record && matchIds.has(record.matchId));
  const events = eventRecords
    .map(recordData)
    .filter((record) => record && matchIds.has(record.matchId));
  const stats = teamStatistics(team.id, matches, innings, events);
  const history = [];

  for (const match of [...matches].sort((a, b) => {
    const dateA = Date.parse(a.scheduledAt || a.date) || 0;
    const dateB = Date.parse(b.scheduledAt || b.date) || 0;
    return dateB - dateA;
  })) {
    const matchInnings = innings.filter((inning) => inning.matchId === match.id);
    const matchEvents = events.filter((event) => event.matchId === match.id);
    const replay = inspectMatchStates(match, matchInnings, matchEvents);
    if (!replay.ok || replay.states.length !== 2 || !replay.states[1].done) continue;

    const teamBattedFirst = match.teams[match.firstBat]?.id === team.id;
    const teamState = replay.states[teamBattedFirst ? 0 : 1];
    const opponentState = replay.states[teamBattedFirst ? 1 : 0];
    history.push({
      date: safeDate(match.scheduledAt) || safeDate(match.date),
      opponent:
        match.teams.find((entry) => entry.id !== team.id)?.name || 'Opponent',
      result: result(match, replay.states),
      teamScore: `${teamState.runs}/${teamState.wickets}`,
      opponentScore: `${opponentState.runs}/${opponentState.wickets}`,
      format:
        typeof match.format === 'string'
          ? match.format.slice(0, 80)
          : `${match.rules?.overs || ''} overs`,
    });
    if (history.length === 50) break;
  }

  return {
    team: {
      name: String(team.name || 'Team').slice(0, 100),
      logo: safeLogo(team.logo),
      description:
        typeof team.description === 'string' ? team.description.slice(0, 240) : '',
    },
    stats: {
      matches: stats.matches,
      won: stats.won,
      lost: stats.lost,
      tied: stats.tied,
      noResults: stats.noResults,
      incompleteCompleted: stats.incompleteCompleted,
      invalidHistory: stats.invalidHistory,
      winPercentage: stats.winPercentage,
      runs: stats.runs,
      wickets: stats.wickets,
      highest: stats.highest,
      lowest: stats.lowest,
      batting: publicPlayerRows(sortStatistics(stats.batting, 'runs'), publicBattingFields),
      bowling: publicPlayerRows(sortStatistics(stats.bowling, 'wickets'), publicBowlingFields),
    },
    matchHistory: history,
    availableFormats,
    filters: { format, period },
    lastUpdated: latestTimestamp([teamRecord, ...matchRecords, ...inningRecords, ...eventRecords]),
  };
}
