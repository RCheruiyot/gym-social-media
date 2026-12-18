import { scheduleError } from './scheduleConflicts';
import { API_BASE_URL } from './baseUrl';

const toIsoStringFromUnix = (value) => new Date(Number(value) * 1000).toISOString();

const toUnixSeconds = (value) => Math.floor(new Date(value).getTime() / 1000);

const requireId = (value, label) => {
  const normalized = Number(value);
  if (!normalized) {
    throw new Error(`${label} is required`);
  }
  return normalized;
};

export const normalizeTrainerSession = (session) => ({
  id: `trainer-${session.id}`,
  clientCancellations: session.clientCancellations,
  sessionId: session.id,
  title: session.title || 'Availability Hold',
  description: session.description || '',
  start: toIsoStringFromUnix(session.startTime),
  end: toIsoStringFromUnix(session.endTime),
  trainerId: session.trainerId,
  coachLabel: 'Trainer',
  coachName: session.trainerName || `Trainer #${session.trainerId}`,
  location: session.location || '',
  equipment: session.equipment || '',
  cancellationReason: session.cancellationReason,
  status: session.status === 'cancelled' ? 'Cancelled' : 'Confirmed',
});

export const normalizeAvailableTrainerSession = (session) => ({
  id: `available-${session.sessionId}`,
  sessionId: session.sessionId,
  title: session.title || 'Open Training Slot',
  description: session.description || '',
  start: toIsoStringFromUnix(session.startTime),
  end: toIsoStringFromUnix(session.endTime),
  trainerId: session.trainerId,
  coachLabel: 'Trainer',
  coachName: session.trainerName || `Trainer #${session.trainerId}`,
  location: session.location || '',
  equipment: session.equipment || '',
  status: 'Available',
});

export const normalizeClientSession = (session) => ({
  id: `booking-${session.bookingId}`,
  sessionId: session.sessionId,
  bookingId: session.bookingId,
  title: session.title || 'Booked Session',
  description: session.description || '',
  start: toIsoStringFromUnix(session.startTime),
  end: toIsoStringFromUnix(session.endTime),
  trainerId: session.trainerId,
  coachLabel: 'Trainer',
  coachName: session.trainerName || `Trainer #${session.trainerId}`,
  location: session.location || '',
  equipment: session.equipment || '',
  cancellationReason: session.cancellationReason,
  status: session.status === 'cancelled' ? 'Cancelled' : 'Confirmed',
});

const calendarHeaders = (key) => key ? { 'X-Cancellation-Key': key } : {};

export const fetchTrainerSessions = async (trainerId, cancellationKey) => {
  const normalizedTrainerId = requireId(trainerId, 'trainerId');
  const response = await fetch(`${API_BASE_URL}/api/trainer-sessions?trainerId=${normalizedTrainerId}`, {
    headers: calendarHeaders(cancellationKey),
  });
  if (!response.ok) {
    throw new Error('Unable to load trainer sessions');
  }

  const rows = await response.json();
  return Array.isArray(rows) ? rows.map(normalizeTrainerSession) : [];
};

export const fetchAvailableTrainerSessions = async (trainerId) => {
  const query = trainerId ? `?trainerId=${trainerId}` : '';
  const response = await fetch(`${API_BASE_URL}/api/trainer-sessions/available${query}`);
  if (!response.ok) {
    throw new Error('Unable to load trainer availability');
  }

  const rows = await response.json();
  return Array.isArray(rows) ? rows.map(normalizeAvailableTrainerSession) : [];
};

export const fetchClientSessions = async (clientId, cancellationKey) => {
  const normalizedClientId = requireId(clientId, 'clientId');
  const response = await fetch(`${API_BASE_URL}/api/client-sessions?clientId=${normalizedClientId}`, {
    headers: calendarHeaders(cancellationKey),
  });
  if (!response.ok) {
    throw new Error('Unable to load booked sessions');
  }

  const rows = await response.json();
  return Array.isArray(rows) ? rows.map(normalizeClientSession) : [];
};

export const createTrainerSession = async ({
  start,
  end,
  trainerId,
  title = 'Availability Hold',
  description = '',
  location = '',
  equipment = '',
}) => {
  const response = await fetch(`${API_BASE_URL}/api/trainer-sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startTime: toUnixSeconds(start),
      endTime: toUnixSeconds(end),
      trainerId: requireId(trainerId, 'trainerId'),
      title,
      description,
      location,
      equipment,
      status: 'active',
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    throw scheduleError(body, 'Unable to create trainer session');
  }

  return normalizeTrainerSession(body);
};

export const updateTrainerSession = async ({
  sessionId,
  start,
  end,
  trainerId,
  title = 'Availability Hold',
  description = '',
  location = '',
  equipment = '',
  status = 'active',
}) => {
  const response = await fetch(`${API_BASE_URL}/api/trainer-sessions/${sessionId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startTime: toUnixSeconds(start),
      endTime: toUnixSeconds(end),
      trainerId: requireId(trainerId, 'trainerId'),
      title,
      description,
      location,
      equipment,
      status,
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    throw scheduleError(body, 'Unable to update trainer session');
  }

  return normalizeTrainerSession(body);
};

export const cancelSession = async ({ user, sessionId, bookingId, password, reason }) => {
  const isClient = user.role === 'client';
  const resource = isClient ? 'client-sessions' : 'trainer-sessions';
  const id = requireId(isClient ? bookingId : sessionId, 'Session ID');
  const response = await fetch(`${API_BASE_URL}/api/${resource}/${id}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: user.id, cancellationKey: user.cancellationKey, password, reason }),
  });

  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.message || 'Unable to cancel. Please try again.');
  }
  return body;
};

export const createClientSessionBooking = async ({ sessionId, clientId, slot }) => {
  const response = await fetch(`${API_BASE_URL}/api/client-sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sessionId,
      clientId: requireId(clientId, 'clientId'),
      ...(slot && {
        trainerId: slot.trainerId,
        location: slot.location,
        equipment: slot.equipment,
        startTime: toUnixSeconds(slot.start),
        endTime: toUnixSeconds(slot.end),
      }),
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    throw scheduleError(body, 'Unable to book trainer session');
  }

  return normalizeClientSession(body);
};
