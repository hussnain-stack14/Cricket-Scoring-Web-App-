import { NextResponse } from 'next/server';
import { publicShareReadLimiter, checkRateLimit, getClientIp } from '../../../../../backend/rateLimit.js';
import { getSafeErrorDetails } from '../../../../../lib/server/db';
import { getPublicMatch } from '../../../../../lib/server/publicSharing';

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
    `${getClientIp(request)}:match`,
  );
  if (limited) return limited;
  try {
    const { token } = await params;
    const match = await getPublicMatch(token);
    return match ? json(match) : json({ error: 'This sharing link is unavailable.' }, 404);
  } catch (error) {
    console.error('Public match read failed:', getSafeErrorDetails(error));
    return json({ error: 'The match could not be loaded. Please try again.' }, 503);
  }
}
