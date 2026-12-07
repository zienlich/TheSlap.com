import { Link } from "wouter";

const mentionPattern = /(?<![a-zA-Z0-9._%+-])@([a-zA-Z0-9_]{3,30})(?![a-zA-Z0-9_])/g;

export default function MentionText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let previousIndex = 0;
  let match: RegExpExecArray | null;
  mentionPattern.lastIndex = 0;

  while ((match = mentionPattern.exec(text)) !== null) {
    if (match.index > previousIndex) parts.push(text.slice(previousIndex, match.index));
    const username = match[1];
    parts.push(<Link className="mention-link" href={`/u/${username.toLowerCase()}`} key={`${match.index}-${username}`}>@{username}</Link>);
    previousIndex = match.index + match[0].length;
  }

  if (previousIndex < text.length) parts.push(text.slice(previousIndex));
  return <>{parts}</>;
}
