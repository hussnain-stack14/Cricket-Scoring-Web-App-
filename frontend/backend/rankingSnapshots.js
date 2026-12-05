import { RankingSnapshot, SyncRecord, TeamAccount } from './models.js';
import { RATING_ENGINE_VERSION } from '../lib/leaderboards.js';
import {
  normalizeSnapshotDate,
  rankingSnapshotCategories,
  upsertDailyTeamSnapshot,
  utcSnapshotDate,
  workspaceRankingLeaders,
} from '../lib/rankingHistory.js';

export const RANKING_TABLES = ['players', 'teams', 'memberships', 'matches', 'innings', 'events'];
const CATEGORY_COUNT = Object.keys(rankingSnapshotCategories).length;

let cachedDate = '';
const completedTeamsForDate = new Set();
const inFlightSnapshots = new Map();

function resetDateCacheIfNeeded(snapshotDate) {
  if (cachedDate !== snapshotDate) {
    cachedDate = snapshotDate;
    completedTeamsForDate.clear();
  }
}

/** Builds normalized workspace tables from non-deleted SyncRecord documents. */
export function workspaceDataFromSyncRecords(records = []) {
  const rows = Array.isArray(records) ? records : [];
  return Object.fromEntries(
    RANKING_TABLES.map((table) => [
      table,
      rows
        .filter((record) => record?.table === table && record?.data && typeof record.data === 'object')
        .map((record) =>
          record.recordId && !record.data.id
            ? { ...record.data, id: record.recordId }
            : record.data,
        ),
    ]),
  );
}

async function computeAndStoreTeamSnapshots({
  teamId,
  snapshotDate,
  skipIfAllNull,
  RankingSnapshotModel,
  SyncRecordModel,
  useCache,
}) {
  const existingCount = await RankingSnapshotModel.countDocuments({
    snapshotDate,
    scope: 'team',
    teamId,
  });
  if (existingCount >= CATEGORY_COUNT) {
    if (useCache) completedTeamsForDate.add(teamId);
    return { snapshotDate, created: 0, skipped: true };
  }

  const records = await SyncRecordModel.find(
    { teamId, table: { $in: RANKING_TABLES }, deletedAt: null },
    { table: 1, recordId: 1, data: 1, _id: 0 },
  ).lean();
  const leaders = workspaceRankingLeaders(workspaceDataFromSyncRecords(records));

  if (skipIfAllNull) {
    const hasLeader = leaders.some((leader) => Boolean(leader.playerId));
    if (!hasLeader) {
      const hasPriorHistory = await RankingSnapshotModel.exists({ scope: 'team', teamId });
      if (!hasPriorHistory) {
        return { snapshotDate, created: 0, skipped: true };
      }
    }
  }

  let created = 0;
  for (const leader of leaders) {
    created += await upsertDailyTeamSnapshot(RankingSnapshotModel, {
      ...leader,
      snapshotDate,
      scope: 'team',
      teamId,
      engineVersion: RATING_ENGINE_VERSION,
    });
  }
  if (useCache) completedTeamsForDate.add(teamId);
  return { snapshotDate, created, skipped: false };
}

/**
 * Ensures the official UTC daily ranking snapshots exist for a team without overwriting
 * existing historical records. Safe to call repeatedly across cron and sync flows.
 */
export async function ensureDailyTeamSnapshots({
  teamId,
  snapshotDate = utcSnapshotDate(),
  skipIfAllNull = false,
  models = null,
} = {}) {
  const normalizedDate = normalizeSnapshotDate(snapshotDate);
  if (typeof teamId !== 'string' || !teamId || !normalizedDate) {
    return { snapshotDate: normalizedDate, created: 0, skipped: true };
  }

  const useCache = !models;
  const RankingSnapshotModel = models?.RankingSnapshot || RankingSnapshot;
  const SyncRecordModel = models?.SyncRecord || SyncRecord;

  if (useCache) {
    resetDateCacheIfNeeded(normalizedDate);
    if (completedTeamsForDate.has(teamId)) {
      return { snapshotDate: normalizedDate, created: 0, skipped: true };
    }
    const flightKey = `${normalizedDate}:${teamId}`;
    if (inFlightSnapshots.has(flightKey)) {
      return inFlightSnapshots.get(flightKey);
    }
    const job = computeAndStoreTeamSnapshots({
      teamId,
      snapshotDate: normalizedDate,
      skipIfAllNull,
      RankingSnapshotModel,
      SyncRecordModel,
      useCache: true,
    }).finally(() => {
      inFlightSnapshots.delete(flightKey);
    });
    inFlightSnapshots.set(flightKey, job);
    return job;
  }

  return computeAndStoreTeamSnapshots({
    teamId,
    snapshotDate: normalizedDate,
    skipIfAllNull,
    RankingSnapshotModel,
    SyncRecordModel,
    useCache: false,
  });
}

/** Records UTC daily ranking snapshots for all registered team accounts. */
export async function recordAllTeamSnapshots({
  snapshotDate = utcSnapshotDate(),
  models = null,
} = {}) {
  const normalizedDate = normalizeSnapshotDate(snapshotDate);
  const TeamAccountModel = models?.TeamAccount || TeamAccount;
  const accounts = await TeamAccountModel.find({}, { teamId: 1, _id: 0 }).lean();
  let snapshotsCreated = 0;

  for (const account of accounts) {
    const result = await ensureDailyTeamSnapshots({
      teamId: account.teamId,
      snapshotDate: normalizedDate,
      skipIfAllNull: false,
      models,
    });
    snapshotsCreated += result.created;
  }

  return {
    snapshotDate: normalizedDate,
    teamsProcessed: accounts.length,
    snapshotsCreated,
  };
}
