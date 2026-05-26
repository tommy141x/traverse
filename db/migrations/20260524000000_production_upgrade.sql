-- Better Auth organization plugin tables
CREATE TABLE IF NOT EXISTS `organization` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `name` TEXT NOT NULL,
  `slug` TEXT UNIQUE,
  `logo` TEXT,
  `metadata` TEXT,
  `createdAt` INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS `member` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `organizationId` TEXT NOT NULL REFERENCES `organization`(`id`) ON DELETE CASCADE,
  `userId` TEXT NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `role` TEXT NOT NULL DEFAULT 'member',
  `createdAt` INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS `member_organizationId_idx` ON `member`(`organizationId`);
CREATE INDEX IF NOT EXISTS `member_userId_idx` ON `member`(`userId`);

CREATE TABLE IF NOT EXISTS `invitation` (
  `id` TEXT PRIMARY KEY NOT NULL,
  `organizationId` TEXT NOT NULL REFERENCES `organization`(`id`) ON DELETE CASCADE,
  `email` TEXT NOT NULL,
  `role` TEXT,
  `status` TEXT NOT NULL DEFAULT 'pending',
  `expiresAt` INTEGER NOT NULL,
  `inviterId` TEXT NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `createdAt` INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS `invitation_organizationId_idx` ON `invitation`(`organizationId`);
CREATE INDEX IF NOT EXISTS `invitation_email_idx` ON `invitation`(`email`);

ALTER TABLE `session` ADD COLUMN `activeOrganizationId` TEXT;

--> statement-breakpoint

-- Projects table
CREATE TABLE IF NOT EXISTS `projects` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `slug` TEXT NOT NULL UNIQUE,
  `name` TEXT NOT NULL,
  `description` TEXT,
  `icon` TEXT DEFAULT 'layers',
  `color` TEXT DEFAULT 'blue',
  `is_private` INTEGER NOT NULL DEFAULT 0,
  `created_at` TEXT NOT NULL DEFAULT (datetime('now')),
  `updated_at` TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Per-project kanban columns
CREATE TABLE IF NOT EXISTS `project_kanban_columns` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `project_id` INTEGER NOT NULL REFERENCES `projects`(`id`) ON DELETE CASCADE,
  `value` TEXT NOT NULL,
  `label` TEXT NOT NULL,
  `color` TEXT NOT NULL DEFAULT 'default',
  `is_done` INTEGER NOT NULL DEFAULT 0,
  `position` INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS `project_kanban_columns_project_id_idx` ON `project_kanban_columns`(`project_id`);

-- Labels
CREATE TABLE IF NOT EXISTS `labels` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `name` TEXT NOT NULL,
  `color` TEXT NOT NULL DEFAULT '#6366f1',
  `project_id` INTEGER REFERENCES `projects`(`id`) ON DELETE CASCADE
);

-- Request-label junction
CREATE TABLE IF NOT EXISTS `request_labels` (
  `request_id` INTEGER NOT NULL REFERENCES `requests`(`id`) ON DELETE CASCADE,
  `label_id` INTEGER NOT NULL REFERENCES `labels`(`id`) ON DELETE CASCADE,
  PRIMARY KEY (`request_id`, `label_id`)
);

-- Activity log
CREATE TABLE IF NOT EXISTS `activity` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `request_id` INTEGER NOT NULL REFERENCES `requests`(`id`) ON DELETE CASCADE,
  `user_id` TEXT NOT NULL,
  `type` TEXT NOT NULL,
  `metadata` TEXT,
  `created_at` TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS `activity_request_id_idx` ON `activity`(`request_id`);

-- Add columns to existing tables
ALTER TABLE `comments` ADD COLUMN `is_internal` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `requests` ADD COLUMN `assignee_id` TEXT;
ALTER TABLE `requests` ADD COLUMN `project_id` INTEGER;
