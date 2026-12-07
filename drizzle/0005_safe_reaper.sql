CREATE TABLE `direct_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`senderId` int NOT NULL,
	`recipientId` int NOT NULL,
	`content` text NOT NULL,
	`readAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `direct_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `direct_messages_sender_created_idx` ON `direct_messages` (`senderId`,`createdAt`);
--> statement-breakpoint
CREATE INDEX `direct_messages_recipient_created_idx` ON `direct_messages` (`recipientId`,`createdAt`);
--> statement-breakpoint
CREATE INDEX `direct_messages_pair_created_idx` ON `direct_messages` (`senderId`,`recipientId`,`createdAt`);
