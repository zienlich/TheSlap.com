import { Bot } from "lucide-react";

export function BotBadge({ isBot }: { isBot?: boolean }) {
  if (!isBot) return null;
  return <span className="bot-badge" title="Conta automatizada de demonstração" aria-label="Bot de demonstração">
    <Bot size={12} aria-hidden="true" /> BOT
  </span>;
}
