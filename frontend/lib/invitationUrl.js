const PRODUCTION_ORIGIN = 'https://creaseweb.com';

function validOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function requestOrigin(request) {
  try {
    return validOrigin(request?.url);
  } catch {
    return null;
  }
}

function isLocalOrigin(origin) {
  if (!origin) return false;
  const { hostname } = new URL(origin);
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/**
 * Selects a safe, deployment-appropriate application origin for outbound invite links.
 * This route executes on the server, so VERCEL_URL is available for Preview deployments.
 */
export function invitationOrigin(request, environment = process.env) {
  const currentOrigin = requestOrigin(request);
  if (isLocalOrigin(currentOrigin)) return currentOrigin;

  if (environment.VERCEL_ENV === 'preview') {
    const previewOrigin = validOrigin(`https://${environment.VERCEL_URL || ''}`);
    if (previewOrigin) return previewOrigin;
  }

  const configuredOrigin = validOrigin(environment.NEXT_PUBLIC_BASE_URL);
  if (environment.VERCEL_ENV === 'production') return configuredOrigin || PRODUCTION_ORIGIN;
  return configuredOrigin || currentOrigin;
}

export function invitationUrl(request, { token, teamId, memberId }, environment = process.env) {
  const origin = invitationOrigin(request, environment);
  if (!origin) throw new Error('A valid application origin is required to create an invitation.');
  const url = new URL('/account/join/', origin);
  url.search = new URLSearchParams({ token, teamId, memberId }).toString();
  return url.toString();
}
