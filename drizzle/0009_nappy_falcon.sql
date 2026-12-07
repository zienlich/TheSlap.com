ALTER TABLE `notifications` ADD `dedupeKey` varchar(160);--> statement-breakpoint
ALTER TABLE `users` ADD `followingCountTestValue` int;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_dedupeKey_unique` UNIQUE(`dedupeKey`);