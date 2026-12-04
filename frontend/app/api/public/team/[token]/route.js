import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  getClientIp,
  publicShareReadLimiter,
} from '../../../../../backend/rateLimit.js';
import { getSafeErrorDetails } from '../../../../../lib/server/db';
import { getPublicTeam } from '../../../../../lib/server/publicSharing';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function json(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

export async function GET(request, { params }) {
  const limited = await checkRateLimit(
    publicShareReadLimiter,
    `${getClientIp(request)}:team`,
  );
  if (limited) return limited;
  try {
    const { token } = await params;
    const search = new URL(request.url).searchParams;
    const format = search.get('format') || '';
    const period = search.get('period') || '';
    if (format && (!/^\d{1,2}$/.test(format) || Number(format) < 1 || Number(format) > 50))
      return json({ error: 'Choose a supported match format.' }, 400);
    if (period && !['30', '90', '365'].includes(period))
      return json({ error: 'Choose a supported time period.' }, 400);

    const team = await getPublicTeam(token, { format, period });
    return team ? json(team) : json({ error: 'This sharing link is unavailable.' }, 404);
  } catch (error) {
    console.error('Public team statistics read failed:', getSafeErrorDetails(error));
    return json({ error: 'The team statistics could not be loaded. Please try again.' }, 503);
  }
}
