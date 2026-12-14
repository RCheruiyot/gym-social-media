const rangeFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

export const conflictTime = ({ start, end }) => rangeFormat.formatRange(new Date(start), new Date(end));

export function findConflict(sessions, slot) {
  const start = Date.parse(slot.start);
  const end = Date.parse(slot.end);
  return sessions.find((session) =>
    session.id !== slot.id && session.status !== 'Cancelled' && session.status !== 'Pending' &&
    Date.parse(session.start) < end && Date.parse(session.end) > start
  );
}

export function scheduleError(body, fallback) {
  if (!body.conflict) return new Error(body.message || fallback);
  const { startTime, endTime } = body.conflict;
  const conflict = { start: new Date(startTime * 1000).toISOString(), end: new Date(endTime * 1000).toISOString() };
  const error = new Error(`${body.message} Conflicting session · ${conflictTime(conflict)}. Choose another time.`);
  error.conflict = conflict;
  return error;
}
