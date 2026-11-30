import type { DriverMessage } from './pickup-activity';

export function DriverMessageCard({ message }: { message: DriverMessage }) {
  return (
    <section aria-labelledby="driver-message-title" className="inline-note grid min-w-0 gap-2">
      <h3 id="driver-message-title" className="font-bold">Driver message</h3>
      <blockquote className="break-words">“{message.message}”</blockquote>
      <p className="text-sm font-semibold">{message.label}</p>
      <p className="break-words text-sm">{message.reader}</p>
      <p className="text-xs">Advisory only — RIDE &amp; SEEK decides with telemetry and your limits.</p>
    </section>
  );
}
