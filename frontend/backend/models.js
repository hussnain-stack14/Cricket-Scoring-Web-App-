import mongoose from 'mongoose';

const LoginAttemptSchema = new mongoose.Schema(
  {
    _id: String,
    failures: Number,
    lockedUntil: Number,
    revision: Number,
  },
  { collection: 'loginAttempts' },
);
export const LoginAttempt =
  mongoose.models.LoginAttempt || mongoose.model('LoginAttempt', LoginAttemptSchema);

const RateLimitSchema = new mongoose.Schema(
  {
    _id: String,
    count: Number,
    expiresAt: Date,
  },
  { collection: 'rateLimits' },
);
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimit = mongoose.models.RateLimit || mongoose.model('RateLimit', RateLimitSchema);

// ─── TeamAccount ─────────────────────────────────────────────────────────────
// One document per registered team account.
const TeamAccountSchema = new mongoose.Schema(
  {
    teamId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      immutable: true,
    },
    loginTeamId: {
      type: String,
      trim: true,
      uppercase: true,
      minlength: 4,
      maxlength: 24,
      match: /^[A-Z0-9_-]+$/,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    passwordHash: { type: String, required: true },
    authVersion: { type: Number, default: 0 },
    // Optional email for account recovery (hashed for storage, raw kept for sending)
    recoveryEmail: { type: String, default: null },
    recoveryEmailHash: { type: String, default: null },
    // Recovery token (bcrypt hash of the token we emailed)
    recoveryTokenHash: { type: String, default: null },
    recoveryTokenExpiry: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
    lastLoginAt: { type: Date, default: null },
  },
  { collection: 'teamAccounts' },
);
TeamAccountSchema.index({ loginTeamId: 1 }, { unique: true, sparse: true });

// ─── TeamMember ───────────────────────────────────────────────────────────────
// Stores invite-based members with individual roles.
// The team owner is stored in TeamAccount but also has an entry here.
const TeamMemberSchema = new mongoose.Schema(
  {
    teamId: { type: String, required: true, index: true },
    memberId: {
      type: String,
      required: true,
      // Stable UUID for this member slot, generated server-side
    },
    displayName: { type: String, required: true, trim: true, maxlength: 100 },
    role: {
      type: String,
      required: true,
      enum: ['owner', 'scorer', 'viewer'],
      default: 'viewer',
    },
    // Members use invite tokens to activate their account.
    // They don't share the owner password.
    inviteTokenHash: { type: String, default: null },
    inviteExpiry: { type: Date, default: null },
    activatedAt: { type: Date, default: null },
    // After activation, members set their own PIN / passphrase (hashed).
    credentialHash: { type: String, default: null },
    lastActiveAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'teamMembers' },
);
TeamMemberSchema.index({ teamId: 1, memberId: 1 }, { unique: true });

// ─── SyncRecord ───────────────────────────────────────────────────────────────
// Mirrors each IndexedDB record for a team.
// Table names match the client-side Dexie table names.
const SyncRecordSchema = new mongoose.Schema(
  {
    teamId: { type: String, required: true, index: true },
    table: {
      type: String,
      required: true,
      enum: ['players', 'teams', 'memberships', 'matches', 'innings', 'events', 'audits', 'drafts'],
    },
    recordId: { type: String, required: true }, // client UUID
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    revision: { type: Number, default: 0 },
    lastChangeId: { type: String, default: null },
    deletedAt: { type: Date, default: null }, // soft-delete
    updatedAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'syncRecords' },
);
// Compound index for efficient per-team queries
SyncRecordSchema.index({ teamId: 1, table: 1, recordId: 1 }, { unique: true });
SyncRecordSchema.index({ teamId: 1, updatedAt: 1 });
SyncRecordSchema.index({ teamId: 1, updatedAt: 1, table: 1, recordId: 1 });
SyncRecordSchema.index({ teamId: 1, table: 1, 'data.matchId': 1, deletedAt: 1 });

// ─── SyncLock ─────────────────────────────────────────────────────────────────
// Enforces one active scoring device per match.
const SyncLockSchema = new mongoose.Schema(
  {
    teamId: { type: String, required: true, index: true },
    matchId: { type: String, required: true },
    lockedBy: { type: String, required: true }, // device/session identifier
    lockedByName: { type: String, default: '' }, // human-readable device name
    lockedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true }, // lockedAt + 60 min
    lastHeartbeat: { type: Date, default: Date.now },
  },
  { collection: 'syncLocks' },
);
SyncLockSchema.index({ teamId: 1, matchId: 1 }, { unique: true });
// TTL index: MongoDB will auto-remove expired locks
SyncLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SessionRevocationSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'sessionRevocations' },
);
SessionRevocationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Official UTC daily No. 1 result. These records are server-managed and never synced to devices.
const RankingSnapshotSchema = new mongoose.Schema(
  {
    snapshotDate: { type: String, required: true }, // YYYY-MM-DD in UTC
    scope: { type: String, required: true, enum: ['team'] },
    teamId: { type: String, required: true, index: true },
    category: { type: String, required: true, enum: ['Batters', 'Bowlers', 'All-Rounders'] },
    metric: { type: String, required: true },
    // Null snapshots are official records that no eligible player held No. 1 that day.
    playerId: { type: String, default: null },
    engineVersion: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'rankingSnapshots' },
);
RankingSnapshotSchema.index(
  { snapshotDate: 1, scope: 1, teamId: 1, category: 1 },
  { unique: true },
);
RankingSnapshotSchema.index({ teamId: 1, playerId: 1, category: 1, snapshotDate: 1 });

const PublicShareLinkSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, enum: ['match', 'team'] },
    teamId: { type: String, required: true },
    resourceId: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    tokenCiphertext: { type: String, required: true },
    activeKey: { type: String },
    createdByMemberId: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { collection: 'publicShareLinks' },
);
PublicShareLinkSchema.index(
  { activeKey: 1 },
  { unique: true, partialFilterExpression: { activeKey: { $type: 'string' } } },
);
PublicShareLinkSchema.index({ teamId: 1, type: 1, resourceId: 1, revokedAt: 1 });

// ─── Export models (guard against re-compile in hot-reload) ──────────────────
export const TeamAccount =
  mongoose.models.TeamAccount || mongoose.model('TeamAccount', TeamAccountSchema);

export const TeamMember =
  mongoose.models.TeamMember || mongoose.model('TeamMember', TeamMemberSchema);

export const SyncRecord =
  mongoose.models.SyncRecord || mongoose.model('SyncRecord', SyncRecordSchema);

export const SyncLock = mongoose.models.SyncLock || mongoose.model('SyncLock', SyncLockSchema);

export const SessionRevocation =
  mongoose.models.SessionRevocation || mongoose.model('SessionRevocation', SessionRevocationSchema);

export const RankingSnapshot =
  mongoose.models.RankingSnapshot || mongoose.model('RankingSnapshot', RankingSnapshotSchema);

export const PublicShareLink =
  mongoose.models.PublicShareLink || mongoose.model('PublicShareLink', PublicShareLinkSchema);
