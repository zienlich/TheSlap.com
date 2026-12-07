import {
  boolean,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  uniqueIndex,
  index,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }).unique(),
  username: varchar("username", { length: 30 }).unique(),
  bio: varchar("bio", { length: 240 }),
  avatarUrl: varchar("avatarUrl", { length: 512 }),
  isVerified: boolean("isVerified").default(false).notNull(),
  followerCountTestValue: int("followerCountTestValue"),
  followingCountTestValue: int("followingCountTestValue"),
  passwordHash: varchar("passwordHash", { length: 255 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  status: mysqlEnum("status", ["active", "suspended", "deactivated"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const sessions = mysqlTable("sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  csrfHash: varchar("csrfHash", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  revokedAt: timestamp("revokedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("sessions_user_idx").on(table.userId)]);

export const userPresence = mysqlTable("user_presence", {
  userId: int("userId").primaryKey(),
  lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
}, table => [index("user_presence_last_seen_idx").on(table.lastSeenAt)]);

export const deletedConversations = mysqlTable("deleted_conversations", {
  userId: int("userId").notNull(),
  peerId: int("peerId").notNull(),
  lastMessageId: int("lastMessageId").notNull(),
  deletedAt: timestamp("deletedAt").defaultNow().notNull(),
}, table => [uniqueIndex("deleted_conversations_user_peer_uq").on(table.userId, table.peerId)]);

export const passwordResetTokens = mysqlTable("password_reset_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  consumedAt: timestamp("consumedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("password_reset_user_idx").on(table.userId)]);

export const creatorApplications = mysqlTable("creator_applications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  fullName: varchar("fullName", { length: 120 }).notNull(),
  username: varchar("username", { length: 30 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  instagramUrl: varchar("instagramUrl", { length: 512 }).notNull(),
  youtubeUrl: varchar("youtubeUrl", { length: 512 }).notNull(),
  tiktokUrl: varchar("tiktokUrl", { length: 512 }).notNull(),
  age: int("age"),
  contentDescription: text("contentDescription").notNull(),
  status: mysqlEnum("status", ["pending", "in_review", "approved", "rejected"]).default("pending").notNull(),
  adminNote: varchar("adminNote", { length: 1000 }),
  reviewedBy: int("reviewedBy"),
  submittedAt: timestamp("submittedAt").defaultNow().notNull(),
  reviewedAt: timestamp("reviewedAt"),
}, table => [index("creator_applications_status_submitted_idx").on(table.status, table.submittedAt), index("creator_applications_user_idx").on(table.userId)]);

export const posts = mysqlTable("posts", {
  id: int("id").autoincrement().primaryKey(),
  authorId: int("authorId").notNull(),
  content: text("content").notNull(),
  status: mysqlEnum("status", ["visible", "hidden", "removed"]).default("visible").notNull(),
  likeCountTestValue: int("likeCountTestValue"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("posts_feed_idx").on(table.status, table.createdAt), index("posts_author_idx").on(table.authorId, table.createdAt)]);

export const postCollaborators = mysqlTable("post_collaborators", {
  id: int("id").autoincrement().primaryKey(),
  postId: int("postId").notNull(),
  userId: int("userId").notNull(),
  invitedById: int("invitedById").notNull(),
  status: mysqlEnum("status", ["pending", "accepted", "rejected"]).default("pending").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  respondedAt: timestamp("respondedAt"),
}, table => [uniqueIndex("post_collaborator_unique").on(table.postId, table.userId), index("post_collaborator_user_status_idx").on(table.userId, table.status)]);

export const postMedia = mysqlTable("post_media", {
  id: int("id").autoincrement().primaryKey(),
  postId: int("postId").notNull(),
  ownerId: int("ownerId").notNull(),
  objectKey: varchar("objectKey", { length: 512 }).notNull(),
  mediaType: mysqlEnum("mediaType", ["image", "video"]).notNull(),
  mimeType: varchar("mimeType", { length: 120 }).notNull(),
  byteSize: int("byteSize").notNull(),
  position: int("position").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("post_media_post_idx").on(table.postId)]);

export const mediaUploads = mysqlTable("media_uploads", {
  id: int("id").autoincrement().primaryKey(),
  ownerId: int("ownerId").notNull(),
  objectKey: varchar("objectKey", { length: 512 }).notNull().unique(),
  purpose: mysqlEnum("purpose", ["avatar", "post", "message"]).notNull(),
  mediaType: mysqlEnum("mediaType", ["image", "video", "audio"]).notNull(),
  mimeType: varchar("mimeType", { length: 120 }).notNull(),
  byteSize: int("byteSize").notNull(),
  attachedAt: timestamp("attachedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("media_upload_owner_idx").on(table.ownerId, table.createdAt)]);

export const likes = mysqlTable("likes", {
  id: int("id").autoincrement().primaryKey(),
  postId: int("postId").notNull(),
  userId: int("userId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("likes_user_post_unique").on(table.userId, table.postId), index("likes_post_idx").on(table.postId)]);

export const botAutomationJobs = mysqlTable("bot_automation_jobs", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  taskUid: varchar("taskUid", { length: 128 }).notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("bot_automation_name_unique").on(table.name), uniqueIndex("bot_automation_task_uid_unique").on(table.taskUid)]);

export const botScheduledPosts = mysqlTable("bot_scheduled_posts", {
  id: int("id").autoincrement().primaryKey(),
  botId: int("botId").notNull(),
  slotKey: varchar("slotKey", { length: 32 }).notNull(),
  postId: int("postId").notNull(),
  likeCount: int("likeCount").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("bot_scheduled_posts_bot_slot_unique").on(table.botId, table.slotKey), uniqueIndex("bot_scheduled_posts_post_unique").on(table.postId)]);

export const comments = mysqlTable("comments", {
  id: int("id").autoincrement().primaryKey(),
  postId: int("postId").notNull(),
  authorId: int("authorId").notNull(),
  content: varchar("content", { length: 1000 }).notNull(),
  status: mysqlEnum("status", ["visible", "hidden", "removed"]).default("visible").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("comments_post_idx").on(table.postId, table.createdAt)]);

export const follows = mysqlTable("follows", {
  id: int("id").autoincrement().primaryKey(),
  followerId: int("followerId").notNull(),
  followedId: int("followedId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("follows_pair_unique").on(table.followerId, table.followedId), index("follows_followed_idx").on(table.followedId)]);

export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  recipientId: int("recipientId").notNull(),
  actorId: int("actorId").notNull(),
  type: mysqlEnum("type", ["like", "comment", "follow", "share", "creator_approved", "creator_rejected", "collab_invite"]).notNull(),
  postId: int("postId"),
  message: varchar("message", { length: 1000 }),
  dedupeKey: varchar("dedupeKey", { length: 160 }).unique(),
  readAt: timestamp("readAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("notifications_recipient_idx").on(table.recipientId, table.createdAt)]);

export const shares = mysqlTable("shares", {
  id: int("id").autoincrement().primaryKey(),
  postId: int("postId").notNull(),
  userId: int("userId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("shares_post_idx").on(table.postId)]);

export const directMessages = mysqlTable("direct_messages", {
  id: int("id").autoincrement().primaryKey(),
  senderId: int("senderId").notNull(),
  recipientId: int("recipientId").notNull(),
  content: text("content").notNull(),
  mediaUrl: varchar("mediaUrl", { length: 512 }),
  mediaType: varchar("mediaType", { length: 16 }),
  replyToId: int("replyToId"),
  readAt: timestamp("readAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("direct_messages_sender_created_idx").on(table.senderId, table.createdAt),
  index("direct_messages_recipient_created_idx").on(table.recipientId, table.createdAt),
  index("direct_messages_pair_created_idx").on(table.senderId, table.recipientId, table.createdAt),
]);

export const messageGroups = mysqlTable("message_groups", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  createdById: int("createdById").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("message_groups_creator_created_idx").on(table.createdById, table.createdAt)]);

export const messageGroupMembers = mysqlTable("message_group_members", {
  id: int("id").autoincrement().primaryKey(),
  groupId: int("groupId").notNull(),
  userId: int("userId").notNull(),
  role: mysqlEnum("role", ["owner", "member"]).default("member").notNull(),
  lastReadAt: timestamp("lastReadAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  uniqueIndex("message_group_members_group_user_uq").on(table.groupId, table.userId),
  index("message_group_members_user_group_idx").on(table.userId, table.groupId),
]);

export const messageGroupMessages = mysqlTable("message_group_messages", {
  id: int("id").autoincrement().primaryKey(),
  groupId: int("groupId").notNull(),
  senderId: int("senderId").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("message_group_messages_group_created_idx").on(table.groupId, table.createdAt),
  index("message_group_messages_sender_created_idx").on(table.senderId, table.createdAt),
]);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
