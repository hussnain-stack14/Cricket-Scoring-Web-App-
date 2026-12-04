import 'server-only';
import { connectDB } from './db';
import { PublicShareLink, SyncRecord } from './models';
import { invitationOrigin } from '../../lib/invitationUrl.js';
import {
  activeShareKey,
  createShareToken,
  decryptShareToken,
  encryptShareToken,
  hashShareToken,
  isActivePublicShare,
  isValidShareToken,
} from '../../backend/shareTokens.js';
import { publicMatchData, publicTeamData } from '../../backend/publicShareData.js';

const recordProjection = { _id: 0, teamId: 1, recordId: 1, data: 1, updatedAt: 1 };

function publicUrl(request, type, token) {
  return new URL(`/share/${type}/${token}`, invitationOrigin(request)).toString();
}

function activeFilter(teamId, type, resourceId) {
  return {
    teamId,
    type,
    resourceId,
    revokedAt: null,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  };
}

function viewShare(link, request) {
  const token = decryptShareToken(link.tokenCiphertext);
  if (hashShareToken(token) !== link.tokenHash)
    throw new Error('Stored sharing link failed validation.');
  return {
    active: true,
    shareUrl: publicUrl(request, link.type, token),
    createdAt: link.createdAt,
    expiresAt: link.expiresAt || null,
  };
}

export async function resourceBelongsToTeam(teamId, type, resourceId) {
  const table = type === 'match' ? 'matches' : 'teams';
  const record = await SyncRecord.findOne({
    teamId,
    table,
    recordId: resourceId,
    deletedAt: null,
  })
    .select({ data: 1, _id: 0 })
    .lean();
  if (!record) return null;
  if (
    type === 'match' &&
    !['live', 'completed'].includes(record.data?.status)
  )
    return null;
  return record;
}

export async function getShareLink(teamId, type, resourceId, request) {
  const link = await PublicShareLink.findOne(activeFilter(teamId, type, resourceId)).lean();
  return link && isActivePublicShare(link) ? viewShare(link, request) : { active: false, shareUrl: null };
}

export async function createShareLink(teamId, memberId, type, resourceId, request) {
  const key = activeShareKey(teamId, type, resourceId);
  const existing = await PublicShareLink.findOne(activeFilter(teamId, type, resourceId)).lean();
  if (existing && isActivePublicShare(existing)) return viewShare(existing, request);

  const token = createShareToken();
  try {
    const link = await PublicShareLink.create({
      type,
      teamId,
      resourceId,
      activeKey: key,
      tokenHash: hashShareToken(token),
      tokenCiphertext: encryptShareToken(token),
      createdByMemberId: memberId,
      revokedAt: null,
      expiresAt: null,
    });
    return viewShare(link, request);
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const concurrent = await PublicShareLink.findOne(activeFilter(teamId, type, resourceId)).lean();
    if (concurrent && isActivePublicShare(concurrent)) return viewShare(concurrent, request);
    throw error;
  }
}

export async function revokeShareLink(teamId, type, resourceId) {
  const link = await PublicShareLink.findOneAndUpdate(
    activeFilter(teamId, type, resourceId),
    { $set: { revokedAt: new Date() }, $unset: { activeKey: 1, tokenCiphertext: 1 } },
    { new: true },
  );
  return Boolean(link);
}

async function findActivePublicLink(token, type) {
  if (!isValidShareToken(token)) return null;
  const link = await PublicShareLink.findOne({
    type,
    tokenHash: hashShareToken(token),
    revokedAt: null,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  })
    .select({ teamId: 1, resourceId: 1, type: 1, expiresAt: 1, revokedAt: 1, _id: 0 })
    .lean();
  return isActivePublicShare(link) ? link : null;
}

export async function getPublicMatch(token) {
  if (!isValidShareToken(token)) return null;
  await connectDB();
  const link = await findActivePublicLink(token, 'match');
  if (!link) return null;
  const matchRecord = await SyncRecord.findOne({
    teamId: link.teamId,
    table: 'matches',
    recordId: link.resourceId,
    deletedAt: null,
  })
    .select(recordProjection)
    .lean();
  if (!matchRecord || !['live', 'completed'].includes(matchRecord.data?.status)) return null;

  const [inningRecords, eventRecords, teamRecords] = await Promise.all([
    SyncRecord.find({
      teamId: link.teamId,
      table: 'innings',
      deletedAt: null,
      'data.matchId': link.resourceId,
    })
      .select(recordProjection)
      .lean(),
    SyncRecord.find({
      teamId: link.teamId,
      table: 'events',
      deletedAt: null,
      'data.matchId': link.resourceId,
    })
      .select(recordProjection)
      .lean(),
    SyncRecord.find({
      teamId: link.teamId,
      table: 'teams',
      deletedAt: null,
      recordId: { $in: (matchRecord.data?.teams || []).map((team) => team.id).filter(Boolean) },
    })
      .select(recordProjection)
      .lean(),
  ]);
  return publicMatchData({ matchRecord, inningRecords, eventRecords, teamRecords });
}

export async function getPublicTeam(token, { format = '', period = '' } = {}) {
  if (!isValidShareToken(token)) return null;
  await connectDB();
  const link = await findActivePublicLink(token, 'team');
  if (!link) return null;
  const teamRecord = await SyncRecord.findOne({
    teamId: link.teamId,
    table: 'teams',
    recordId: link.resourceId,
    deletedAt: null,
  })
    .select(recordProjection)
    .lean();
  if (!teamRecord) return null;

  const matchRecords = await SyncRecord.find({
    teamId: link.teamId,
    table: 'matches',
    deletedAt: null,
    'data.teams.id': link.resourceId,
    'data.status': 'completed',
  })
    .select(recordProjection)
    .lean();
  const matchIds = matchRecords.map((record) => record.recordId);
  const [inningRecords, eventRecords] = matchIds.length
    ? await Promise.all([
        SyncRecord.find({
          teamId: link.teamId,
          table: 'innings',
          deletedAt: null,
          'data.matchId': { $in: matchIds },
        })
          .select(recordProjection)
          .lean(),
        SyncRecord.find({
          teamId: link.teamId,
          table: 'events',
          deletedAt: null,
          'data.matchId': { $in: matchIds },
        })
          .select(recordProjection)
          .lean(),
      ])
    : [[], []];

  return publicTeamData({
    teamRecord,
    matchRecords,
    inningRecords,
    eventRecords,
    format,
    period,
  });
}
