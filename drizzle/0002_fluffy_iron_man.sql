CREATE TABLE `media_uploads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerId` int NOT NULL,
	`objectKey` varchar(512) NOT NULL,
	`purpose` enum('avatar','post') NOT NULL,
	`mediaType` enum('image','video') NOT NULL,
	`mimeType` varchar(120) NOT NULL,
	`byteSize` int NOT NULL,
	`attachedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `media_uploads_id` PRIMARY KEY(`id`),
	CONSTRAINT `media_uploads_objectKey_unique` UNIQUE(`objectKey`)
);
--> statement-breakpoint
CREATE INDEX `media_upload_owner_idx` ON `media_uploads` (`ownerId`,`createdAt`);