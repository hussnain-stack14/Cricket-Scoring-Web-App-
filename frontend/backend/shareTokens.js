import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ENCRYPTION_CONTEXT = 'crease-public-share-token-encryption-v1';

export function createShareToken() {
  return randomBytes(32).toString('base64url');
}

export function isValidShareToken(token) {
  return typeof token === 'string' && TOKEN_PATTERN.test(token) && Buffer.from(token, 'base64url').length === 32;
}

export function hashShareToken(token) {
  if (!isValidShareToken(token)) throw new Error('Invalid public share token.');
  return createHash('sha256').update(token).digest('hex');
}

function encryptionKey(secret = process.env.SESSION_SECRET) {
  if (typeof secret !== 'string' || secret.length < 32)
    throw new Error('SESSION_SECRET must be configured to manage public sharing links.');
  return createHmac('sha256', secret).update(ENCRYPTION_CONTEXT).digest();
}

export function encryptShareToken(token, secret) {
  if (!isValidShareToken(token)) throw new Error('Invalid public share token.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

export function decryptShareToken(value, secret) {
  const [encodedIv, encodedTag, encodedData, ...extra] = String(value || '').split('.');
  if (!encodedIv || !encodedTag || !encodedData || extra.length)
    throw new Error('Stored sharing link is invalid.');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(secret),
    Buffer.from(encodedIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  const token = Buffer.concat([
    decipher.update(Buffer.from(encodedData, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  if (!isValidShareToken(token)) throw new Error('Stored sharing link is invalid.');
  return token;
}

export function activeShareKey(teamId, type, resourceId) {
  return createHash('sha256')
    .update(`${teamId}\0${type}\0${resourceId}`)
    .digest('hex');
}

export function canManagePublicShares(session) {
  return Boolean(session?.teamId && ['owner', 'scorer'].includes(session.role));
}

export function isActivePublicShare(share, now = Date.now()) {
  return Boolean(
    share &&
      !share.revokedAt &&
      (!share.expiresAt || new Date(share.expiresAt).getTime() > now),
  );
}
