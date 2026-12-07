ALTER TABLE `media_uploads` MODIFY COLUMN `purpose` enum('avatar','post','message') NOT NULL;--> statement-breakpoint
ALTER TABLE `media_uploads` MODIFY COLUMN `mediaType` enum('image','video','audio') NOT NULL;--> statement-breakpoint
ALTER TABLE `direct_messages` ADD `mediaUrl` varchar(512);--> statement-breakpoint
ALTER TABLE `direct_messages` ADD `mediaType` varchar(16);