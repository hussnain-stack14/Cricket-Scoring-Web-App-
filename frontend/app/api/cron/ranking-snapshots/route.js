import { NextResponse } from 'next/server';
import { connectDB } from '../../../../lib/server/db';
import { RankingSnapshot, SyncRecord, TeamAccount } from '../../../../lib/server/models';
import { RATING_ENGINE_VERSION } from '../../../../lib/leaderboards';
import { teamRankingLeaders, utcSnapshotDate } from '../../../../lib/rankingHistory';

export const dynamic = 'force-dynamic';

const rankingTables = ['players', 'teams', 'memberships', 'matches', 'innings', 'events'];

function workspaceData(records) {
  return Object.fromEntries(
    rankingTables.map((table) => [
      table,
      records.filter((record) => record.table === table).map((record) => record.data),
    ]),
  );
}

/** Invoked once per UTC day by Vercel Cron. Protected against public access and duplicate runs. */
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  await connectDB();
  const snapshotDate = utcSnapshotDate();
  const accounts = await TeamAccount.find({}, { teamId: 1, _id: 0 }).lean();
  let created = 0;

  for (const account of accounts) {
    const records = await SyncRecord.find(
      { teamId: account.teamId, table: { $in: rankingTables }, deletedAt: null },
      { table: 1, data: 1, _id: 0 },
    ).lean();
    const leaders = teamRankingLeaders(workspaceData(records), account.teamId);
    for (const leader of leaders) {
      const result = await RankingSnapshot.updateOne(
        { snapshotDate, scope: 'team', teamId: account.teamId, category: leader.category },
        {
          $setOnInsert: {
            ...leader,
            snapshotDate,
            scope: 'team',
            teamId: account.teamId,
            engineVersion: RATING_ENGINE_VERSION,
          },
        },
        { upsert: true },
      );
      created += Number(result.upsertedCount || 0);
    }
  }
  return NextResponse.json({
    snapshotDate,
    teamsProcessed: accounts.length,
    snapshotsCreated: created,
  });
}
