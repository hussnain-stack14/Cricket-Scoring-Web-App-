import 'server-only';
import { getIronSession } from 'iron-session';
import { NextResponse } from 'next/server';
import { authenticationServiceFailure } from '../../backend/authErrors.js';
import {
  checkRateLimit,
  getClientIp,
  shareManagementLimiter,
} from '../../backend/rateLimit.js';
import { canManagePublicShares } from '../../backend/shareTokens.js';
import { getCurrentSessionAccount, hasSameOrigin } from './accountAuth';
import { connectDB, getSafeErrorDetails } from './db';
import { getSessionOptions } from './session';
import {
  createShareLink,
  getShareLink,
  resourceBelongsToTeam,
  revokeShareLink,
} from './publicSharing';

const RESOURCE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}

function failure(error, label) {
  console.error(label, getSafeErrorDetails(error));
  const serviceError = authenticationServiceFailure(error);
  return json({ error: serviceError.error }, serviceError.status);
}

async function authenticatedManager(req) {
  const response = NextResponse.json(null);
  const session = await getIronSession(req, response, getSessionOptions());
  if (!session.teamId) return { response: json({ error: 'Sign in to manage sharing links.' }, 401) };
  if (!(await getCurrentSessionAccount(session)))
    return { response: json({ error: 'Your session has expired. Sign in again.' }, 401) };
  if (!canManagePublicShares(session))
    return { response: json({ error: 'Your account cannot manage sharing links.' }, 403) };
  return { session };
}

async function limited(req, session) {
  return checkRateLimit(
    shareManagementLimiter,
    `${getClientIp(req)}:${session.teamId}`,
  );
}

function validResourceId(value) {
  return typeof value === 'string' && RESOURCE_ID.test(value);
}

async function parseBody(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export async function handleShareManagement(req, type, method) {
  try {
    if (!['match', 'team'].includes(type))
      return json({ error: 'Sharing type is unavailable.' }, 404);
    if (method !== 'GET' && !hasSameOrigin(req))
      return json({ error: 'This request could not be verified.' }, 403);

    const authentication = await authenticatedManager(req);
    if (authentication.response) return authentication.response;
    const { session } = authentication;
    if (method !== 'GET') {
      const rateLimitResponse = await limited(req, session);
      if (rateLimitResponse) return rateLimitResponse;
    }

    const input =
      method === 'GET'
        ? Object.fromEntries(new URL(req.url).searchParams)
        : await parseBody(req);
    const resourceId = input?.[type === 'match' ? 'matchId' : 'teamId'];
    if (!validResourceId(resourceId))
      return json({ error: `A valid ${type} is required.` }, 400);

    await connectDB();
    if (method !== 'DELETE') {
      const resource = await resourceBelongsToTeam(session.teamId, type, resourceId);
      if (!resource) return json({ error: `${type === 'match' ? 'Match' : 'Team'} not found.` }, 404);
    }

    if (method === 'GET')
      return json(await getShareLink(session.teamId, type, resourceId, req));
    if (method === 'POST')
      return json(
        await createShareLink(session.teamId, session.memberId, type, resourceId, req),
        201,
      );
    if (method === 'DELETE')
      return json({ revoked: await revokeShareLink(session.teamId, type, resourceId) });
    return json({ error: 'Method not allowed.' }, 405);
  } catch (error) {
    return failure(error, `Public ${type} share management failed:`);
  }
}
