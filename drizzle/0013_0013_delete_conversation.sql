CREATE TABLE `deleted_conversations` (
	`userId` int NOT NULL,
	`peerId` int NOT NULL,
	`lastMessageId` int NOT NULL,
	`deletedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `deleted_conversations_user_peer_uq` UNIQUE(`userId`,`peerId`)
);
