import test from 'node:test';
import assert from 'node:assert/strict';
import { invitationOrigin, invitationUrl } from '../lib/invitationUrl.js';

const invite = { token: 'token+/=', teamId: 'TEAM & ONE', memberId: 'member/one' };

test('invitation links use the current local origin and preserve encoded parameters', () => {
  const url = invitationUrl(new Request('http://localhost:3000/api/team/members'), invite, {
    NEXT_PUBLIC_BASE_URL: 'https://creaseweb.com',
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'http://localhost:3000');
  assert.equal(parsed.pathname, '/account/join/');
  assert.equal(parsed.searchParams.get('token'), invite.token);
  assert.equal(parsed.searchParams.get('teamId'), invite.teamId);
  assert.equal(parsed.searchParams.get('memberId'), invite.memberId);
});

test('invitation links use the configured production origin or the canonical production fallback', () => {
  const request = new Request('https://internal-deployment.example/api/team/members');
  assert.equal(
    invitationOrigin(request, {
      VERCEL_ENV: 'production',
      NEXT_PUBLIC_BASE_URL: 'https://creaseweb.com/',
    }),
    'https://creaseweb.com',
  );
  assert.equal(invitationOrigin(request, { VERCEL_ENV: 'production' }), 'https://creaseweb.com');
});

test('preview links use Vercel preview origins and never accept invalid configured values', () => {
  const request = new Request('https://ignored.example/api/team/members');
  assert.equal(
    invitationOrigin(request, {
      VERCEL_ENV: 'preview',
      VERCEL_URL: 'crease-git-fix-team.vercel.app',
    }),
    'https://crease-git-fix-team.vercel.app',
  );
  assert.equal(
    invitationOrigin(request, { NEXT_PUBLIC_BASE_URL: 'undefined' }),
    'https://ignored.example',
  );
  assert.throws(
    () => invitationUrl({ url: 'not a URL' }, invite, { NEXT_PUBLIC_BASE_URL: 'undefined' }),
    /valid application origin/i,
  );
});
