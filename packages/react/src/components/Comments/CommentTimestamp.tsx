export function CommentTimestamp({ timestamp }: { timestamp: Date }) {
  return (
    <time dateTime={timestamp.toISOString()} title={timestamp.toLocaleString()}>
      {timestamp.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}
    </time>
  );
}
