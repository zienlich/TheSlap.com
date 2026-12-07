CREATE TABLE `creator_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`fullName` varchar(120) NOT NULL,
	`username` varchar(30) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`instagramUrl` varchar(512) NOT NULL,
	`youtubeUrl` varchar(512) NOT NULL,
	`tiktokUrl` varchar(512) NOT NULL,
	`contentDescription` text NOT NULL,
	`status` enum('pending','in_review','approved','rejected') NOT NULL DEFAULT 'pending',
	`adminNote` varchar(1000),
	`reviewedBy` int,
	`submittedAt` timestamp NOT NULL DEFAULT (now()),
	`reviewedAt` timestamp,
	CONSTRAINT `creator_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `creator_applications_status_submitted_idx` ON `creator_applications` (`status`,`submittedAt`);--> statement-breakpoint
CREATE INDEX `creator_applications_user_idx` ON `creator_applications` (`userId`);