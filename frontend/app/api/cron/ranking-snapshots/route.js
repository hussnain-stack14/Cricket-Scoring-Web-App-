import { NextResponse } from 'next/server';
import { connectDB } from '../../../../lib/server/db';
import { recordAllTeamSnapshots } from '../../../../lib/server/rankingSnapshots';

export const dynamic = 'force-dynamic';

/** Invoked once per UTC day by Vercel Cron. Protected against public access and duplicate runs. */
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  await connectDB();
  const result = await recordAllTeamSnapshots();
  return NextResponse.json(result);
}
