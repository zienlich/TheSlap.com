CREATE TABLE `user_presence` (
	`userId` int NOT NULL,
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_presence_userId` PRIMARY KEY(`userId`)
);
--> statement-breakpoint
CREATE INDEX `user_presence_last_seen_idx` ON `user_presence` (`lastSeenAt`);