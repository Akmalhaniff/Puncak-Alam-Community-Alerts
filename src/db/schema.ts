import { relations } from 'drizzle-orm';
import { integer, pgTable, primaryKey, serial, text, timestamp, doublePrecision, boolean, customType, uniqueIndex } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  type: text('type').notNull(), // flood, road, weather, utilities, safety, community
  status: text('status').notNull(), // 'danger', 'uncertain', 'clear'
  area: text('area').notNull(),
  details: text('details').notNull(),
  who: text('who'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  approximate: boolean('approximate').default(true),
  waterLevel: text('water_level'), // 'ankle' | 'knee' | 'waist' | 'car' (flood reports only)
  eventStartsAt: timestamp('event_starts_at', { withTimezone: true }),
  eventEndsAt: timestamp('event_ends_at', { withTimezone: true }),
  reviewed: boolean('reviewed').default(false), // admin checked it after flags; never auto-hidden again
  time: timestamp('time').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

// One optional photo per report, stored compressed (JPEG, metadata stripped). Deleted with its report.
export const reportPhotos = pgTable('report_photos', {
  reportId: integer('report_id').primaryKey().references(() => reports.id, { onDelete: 'cascade' }),
  mime: text('mime').notNull(),
  thumb: bytea('thumb').notNull(),
  fullImage: bytea('full_image').notNull(),
  bytes: integer('bytes').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// "I see it too" votes: one per voter per report. voter_key is a Google uid or a salted hash, never a raw IP.
export const reportConfirmations = pgTable('report_confirmations', {
  reportId: integer('report_id').notNull().references(() => reports.id, { onDelete: 'cascade' }),
  voterKey: text('voter_key').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [primaryKey({ columns: [t.reportId, t.voterKey] })]);

// Resolution votes: one per voter per report. An incident is marked clear after enough confirmations.
export const reportClearVotes = pgTable('report_clear_votes', {
  reportId: integer('report_id').notNull().references(() => reports.id, { onDelete: 'cascade' }),
  voterKey: text('voter_key').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [primaryKey({ columns: [t.reportId, t.voterKey] })]);

// "Report a problem" flags: one per voter per report. Enough flags hide the report until the admin reviews it.
export const reportFlags = pgTable('report_flags', {
  reportId: integer('report_id').notNull().references(() => reports.id, { onDelete: 'cascade' }),
  voterKey: text('voter_key').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [primaryKey({ columns: [t.reportId, t.voterKey] })]);

// Flood-prone spots shown on the map; edited by the admin.
export const hotspots = pgTable('hotspots', {
  id: serial('id').primaryKey(),
  nameMs: text('name_ms').notNull(),
  nameEn: text('name_en').notNull(),
  noteMs: text('note_ms').notNull().default(''),
  noteEn: text('note_en').notNull().default(''),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  days: integer('days').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Private conversations let residents coordinate help without posting contact details publicly.
export const communityThreads = pgTable('community_threads', {
  id: serial('id').primaryKey(),
  reportId: integer('report_id').notNull().references(() => reports.id, { onDelete: 'cascade' }),
  ownerUserId: integer('owner_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  memberUserId: integer('member_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
}, (t) => [uniqueIndex('community_threads_pair_idx').on(t.reportId, t.ownerUserId, t.memberUserId)]);

export const communityMessages = pgTable('community_messages', {
  id: serial('id').primaryKey(),
  threadId: integer('thread_id').notNull().references(() => communityThreads.id, { onDelete: 'cascade' }),
  senderUserId: integer('sender_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  readAt: timestamp('read_at'),
});


// Phones that asked to be told about floods within radius_km of a point.
export const pushSubscriptions = pgTable('push_subscriptions', {
  endpoint: text('endpoint').primaryKey(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  radiusKm: integer('radius_km').notNull(),
  lang: text('lang').notNull().default('ms'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  reports: many(reports),
}));

export const reportsRelations = relations(reports, ({ one }) => ({
  author: one(users, {
    fields: [reports.userId],
    references: [users.id],
  }),
}));
