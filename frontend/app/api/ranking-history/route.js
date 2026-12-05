import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { connectDB } from '../../../lib/server/db';
import { RankingSnapshot } from '../../../lib/server/models';
import { getSessionOptions } from '../../../lib/server/session';
import { getCurrentSessionAccount } from '../../../lib/server/accountAuth';
import { ensureDailyTeamSnapshots } from '../../../lib/server/rankingSnapshots';
import {
  currentCategoryLeaders,
  no1DaysByPlayer,
  no1Legacy,
  totalNo1Days,
  utcSnapshotDate,
} from '../../../lib/rankingHistory';
import { reportOperationalEvent } from '../../../backend/monitoring.js';

export const dynamic = 'force-dynamic';

function noStoreJson(body, init = {}) {
  return NextResponse.json(body, {
    ...init,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      ...init.headers,
    },
  });
}

export async function GET(request) {
  const response = NextResponse.json(null);
  const session = await getIronSession(request, response, getSessionOptions());
  const account = session.teamId ? await getCurrentSessionAccount(session) : null;
  if (!session.teamId || !account)
    return noStoreJson({ error: 'Sign in to view ranking history.' }, { status: 401 });

  const searchParams = new URL(request.url).searchParams;
  const playerId = searchParams.get('playerId');
  const leadersOnly = searchParams.get('leaders') === '1';
  if (!leadersOnly && (!playerId || playerId.length > 100))
    return noStoreJson({ error: 'A valid player is required.' }, { status: 400 });

  await connectDB();
  const teamId = account.teamId;
  await ensureDailyTeamSnapshots({ teamId, skipIfAllNull: true }).catch((error) => {
    reportOperationalEvent('ranking_snapshot_read_error', {
      status: 'error',
      code: error?.code || error?.name || 'unknown',
    });
  });

  const snapshots = await RankingSnapshot.find(
    { scope: 'team', teamId },
    { _id: 0, scope: 1, teamId: 1, category: 1, playerId: 1, snapshotDate: 1 },
  )
    .sort({ snapshotDate: 1 })
    .lean();

  const trackingStart = snapshots[0]?.snapshotDate || null;
  if (leadersOnly) {
    return noStoreJson({
      scope: 'team',
      trackingStart,
      leaders: currentCategoryLeaders(snapshots, { teamId }),
      no1Days: no1DaysByPlayer(snapshots, { teamId }),
    });
  }
  return noStoreJson({
    scope: 'team',
    trackingStart,
    totalDays: totalNo1Days(snapshots, playerId, { teamId }),
    legacy: no1Legacy(snapshots, playerId, utcSnapshotDate(), { teamId }),
  });
}
