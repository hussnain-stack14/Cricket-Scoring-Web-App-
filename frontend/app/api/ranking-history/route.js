import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { connectDB } from '../../../lib/server/db';
import { RankingSnapshot } from '../../../lib/server/models';
import { getSessionOptions } from '../../../lib/server/session';
import { getCurrentSessionAccount } from '../../../lib/server/accountAuth';
import { no1Legacy, totalNo1Days } from '../../../lib/rankingHistory';

export async function GET(request) {
  const response = NextResponse.json(null);
  const session = await getIronSession(request, response, getSessionOptions());
  if (!session.teamId || !(await getCurrentSessionAccount(session)))
    return NextResponse.json({ error: 'Sign in to view ranking history.' }, { status: 401 });
  const searchParams = new URL(request.url).searchParams;
  const playerId = searchParams.get('playerId');
  const leadersOnly = searchParams.get('leaders') === '1';
  if (!leadersOnly && (!playerId || playerId.length > 100))
    return NextResponse.json({ error: 'A valid player is required.' }, { status: 400 });

  await connectDB();
  const snapshots = await RankingSnapshot.find(
    { scope: 'team', teamId: session.teamId },
    { _id: 0, category: 1, playerId: 1, snapshotDate: 1 },
  )
    .sort({ snapshotDate: 1 })
    .lean();
  if (leadersOnly) {
    const leaders = {};
    const no1Days = {};
    for (const snapshot of snapshots)
      if (
        !leaders[snapshot.category] ||
        leaders[snapshot.category].snapshotDate < snapshot.snapshotDate
      )
        leaders[snapshot.category] = {
          playerId: snapshot.playerId,
          snapshotDate: snapshot.snapshotDate,
        };
    for (const playerId of [...new Set(snapshots.map((snapshot) => snapshot.playerId).filter(Boolean))]) {
      no1Days[playerId] = {};
      for (const entry of no1Legacy(snapshots, playerId))
        no1Days[playerId][
          entry.category === 'Batters'
            ? 'battingPerformance'
            : entry.category === 'Bowlers'
              ? 'bowlingPerformance'
              : 'allRounderRating'
        ] = entry.totalDays > 0 ? entry.totalDays : 0;
    }
    return NextResponse.json({
      scope: 'team',
      trackingStart: snapshots[0]?.snapshotDate || null,
      leaders,
      no1Days,
    });
  }
  return NextResponse.json({
    scope: 'team',
    trackingStart: snapshots[0]?.snapshotDate || null,
    totalDays: totalNo1Days(snapshots, playerId),
    legacy: no1Legacy(snapshots, playerId),
  });
}
