CREATE TABLE `bot_automation_jobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`taskUid` varchar(128) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bot_automation_jobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `bot_automation_name_unique` UNIQUE(`name`),
	CONSTRAINT `bot_automation_task_uid_unique` UNIQUE(`taskUid`)
);
--> statement-breakpoint
CREATE TABLE `bot_scheduled_posts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`botId` int NOT NULL,
	`slotKey` varchar(32) NOT NULL,
	`postId` int NOT NULL,
	`likeCount` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `bot_scheduled_posts_id` PRIMARY KEY(`id`),
	CONSTRAINT `bot_scheduled_posts_bot_slot_unique` UNIQUE(`botId`,`slotKey`),
	CONSTRAINT `bot_scheduled_posts_post_unique` UNIQUE(`postId`)
);
