CREATE TABLE `message_group_members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`groupId` int NOT NULL,
	`userId` int NOT NULL,
	`role` enum('owner','member') NOT NULL DEFAULT 'member',
	`lastReadAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `message_group_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_group_members_group_user_uq` UNIQUE(`groupId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `message_group_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`groupId` int NOT NULL,
	`senderId` int NOT NULL,
	`content` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `message_group_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `message_groups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(80) NOT NULL,
	`createdById` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `message_groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `message_group_members_user_group_idx` ON `message_group_members` (`userId`,`groupId`);--> statement-breakpoint
CREATE INDEX `message_group_messages_group_created_idx` ON `message_group_messages` (`groupId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `message_group_messages_sender_created_idx` ON `message_group_messages` (`senderId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `message_groups_creator_created_idx` ON `message_groups` (`createdById`,`createdAt`);