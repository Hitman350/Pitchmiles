import mongoose, { Schema } from 'mongoose';

/** Finished jobs and cached runs are removed after this long, keeping well inside Atlas's 0.5 GB. */
export const TTL_SECONDS = 7 * 24 * 3600;

const venueSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    city: { type: String, required: true },
    hub: { type: String, required: true },
    lat: { type: Number, required: true },
    lon: { type: Number, required: true },
    aliases: { type: [String], default: [] },
  },
  { versionKey: false },
);

const matchSchema = new Schema(
  {
    _id: { type: String, required: true },
    season: { type: Number, required: true, index: true },
    date: { type: String, required: true },
    slot: { type: String, enum: ['15:30', '19:30'], required: true },
    venue: { type: String, required: true },
    teams: { type: [String], required: true },
    homeTeam: { type: String, default: null },
    stage: { type: String, enum: ['league', 'playoff'], required: true },
    matchNumber: { type: Number, default: null },
    playoffStage: { type: String, default: null },
    winner: { type: String, default: null },
    resultType: { type: String, enum: ['win', 'tie', 'no result', 'abandoned'], required: true },
    source: { type: String, enum: ['cricsheet', 'manual'], required: true },
    /** Date and slot in the saved full reschedule (league matches of 2023 to 2026); null otherwise. */
    rescheduled: {
      type: new Schema({ date: String, slot: String }, { _id: false }),
      default: null,
    },
  },
  { versionKey: false },
);

const legSchema = new Schema(
  {
    from: String,
    to: String,
    date: String,
    restDays: Number,
    mode: String,
    km: Number,
    hours: Number,
    co2Kg: Number,
    needsCoordination: Boolean,
  },
  { _id: false },
);

/**
 * What a stored season analysis describes: today's schedule with today's travel ('baseline'), today's
 * schedule with the recommended travel ('switch'), or the saved reschedule with the recommended travel
 * ('optimised').
 */
export const STORED_POLICIES = ['baseline', 'switch', 'optimised'] as const;

/** One team's legs and totals in one season, under one stored policy. */
const teamSeasonSchema = new Schema(
  {
    season: { type: Number, required: true },
    team: { type: String, required: true },
    policy: { type: String, enum: STORED_POLICIES, required: true },
    base: { type: String, required: true },
    legs: { type: [legSchema], default: [] },
    totals: { type: Schema.Types.Mixed, required: true },
    rank: { type: Number, required: true },
  },
  { versionKey: false },
);
teamSeasonSchema.index({ season: 1, team: 1, policy: 1 }, { unique: true });

/** Season totals and fairness, stored by the batch analysis so read endpoints stay fast. */
const seasonSummarySchema = new Schema(
  {
    season: { type: Number, required: true },
    policy: { type: String, enum: STORED_POLICIES, required: true },
    totals: { type: Schema.Types.Mixed, required: true },
    fairness: { type: Schema.Types.Mixed, required: true },
    ranks: { type: Schema.Types.Mixed, required: true },
  },
  { versionKey: false },
);
seasonSummarySchema.index({ season: 1, policy: 1 }, { unique: true });

const jobSchema = new Schema(
  {
    type: { type: String, enum: ['optimise'], default: 'optimise' },
    status: { type: String, enum: ['queued', 'running', 'done', 'failed'], required: true },
    season: { type: Number, required: true },
    settingsHash: { type: String, required: true },
    settings: { type: Schema.Types.Mixed, required: true },
    seeds: { type: [Number], required: true },
    lockedAt: { type: Date, default: null },
    workerId: { type: String, default: null },
    progress: {
      iteration: { type: Number, default: 0 },
      totalIterations: { type: Number, default: 0 },
      bestCo2Kg: { type: Number, default: null },
      seedsDone: { type: Number, default: 0 },
    },
    attempts: { type: Number, default: 0 },
    error: { type: String, default: null },
    finishedAt: { type: Date, default: null },
  },
  { versionKey: false, timestamps: true },
);
jobSchema.index({ status: 1, createdAt: 1 });
// One active run per season and settings: a duplicate request gets 409 without a race.
jobSchema.index(
  { season: 1, settingsHash: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['queued', 'running'] } } },
);
jobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: TTL_SECONDS });

const optimisationRunSchema = new Schema(
  {
    jobId: { type: Schema.Types.ObjectId, required: true, index: true },
    season: { type: Number, required: true },
    settingsHash: { type: String, required: true, index: true },
    settings: { type: Schema.Types.Mixed, required: true },
    seeds: { type: Schema.Types.Mixed, required: true },
    best: { type: Schema.Types.Mixed, required: true },
    comparison: { type: Schema.Types.Mixed, required: true },
    perTeam: { type: Schema.Types.Mixed, required: true },
    lowerBoundKg: { type: Number, required: true },
    gapPct: { type: Number, required: true },
    seedStats: { type: Schema.Types.Mixed, required: true },
    cpuSeconds: { type: Number, required: true },
    computeCo2G: { type: Number, required: true },
    createdAt: { type: Date, default: Date.now, expires: TTL_SECONDS },
  },
  { versionKey: false },
);

export const VenueModel = mongoose.model('Venue', venueSchema, 'venues');
export const MatchModel = mongoose.model('Match', matchSchema, 'matches');
export const TeamSeasonModel = mongoose.model('TeamSeason', teamSeasonSchema, 'teamSeasons');
export const SeasonSummaryModel = mongoose.model('SeasonSummary', seasonSummarySchema, 'seasonSummaries');
export const JobModel = mongoose.model('Job', jobSchema, 'jobs');
export const OptimisationRunModel = mongoose.model(
  'OptimisationRun',
  optimisationRunSchema,
  'optimisationRuns',
);
