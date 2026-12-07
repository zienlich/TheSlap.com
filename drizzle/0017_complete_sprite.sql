CREATE TABLE `post_collaborators` (
	`id` int AUTO_INCREMENT NOT NULL,
	`postId` int NOT NULL,
	`userId` int NOT NULL,
	`invitedById` int NOT NULL,
	`status` enum('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`respondedAt` timestamp,
	CONSTRAINT `post_collaborators_id` PRIMARY KEY(`id`),
	CONSTRAINT `post_collaborator_unique` UNIQUE(`postId`,`userId`)
);
--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `type` enum('like','comment','follow','share','creator_approved','creator_rejected','collab_invite') NOT NULL;--> statement-breakpoint
CREATE INDEX `post_collaborator_user_status_idx` ON `post_collaborators` (`userId`,`status`);