// Where a bill's WhatsApp points message stands: a small icon in the bill list,
// with words in the WhatsApp tab. "Sent" means WhatsApp accepted it.
import { AlertTriangle, Ban, Check, Clock } from 'lucide-react';

const MARKS = {
  waiting: [Clock, '#b45309', 'Waiting to go'],
  sending: [Clock, '#b45309', 'Sending'],
  sent: [Check, '#16a34a', 'Sent'],
  failed: [AlertTriangle, '#dc2626', 'Not sent'],
  skipped: [Ban, '#64748b', 'Not sent: customer asked for none'],
};

export default function PointsMessageMark({ message, label = false }) {
  const mark = MARKS[message?.status];
  if (!mark) return null;
  const [Icon, color, words] = mark;
  const text = message.test ? `${words} (test mode: nothing really went)` : words;
  const title = `WhatsApp points message: ${text}${message.error ? `. ${message.error}` : ''}`;
  return (
    <span title={title} role="img" aria-label={title} data-points-message={message.status} style={{ color, marginLeft: label ? 0 : 6, whiteSpace: 'nowrap' }}>
      <Icon size={13} style={{ verticalAlign: -2 }} aria-hidden="true" />{label && <span style={{ marginLeft: 5 }}>{text}</span>}
    </span>
  );
}
