import { findConflict } from './scheduleConflicts';

const storageKey = 'fitmarket_demo_v1';

function sampleData() {
  const trainers = [
    {
      id: -1, name: 'Maya Chen', specialties: ['Strength', 'Mobility'], format: 'In person',
      bio: 'New to lifting? We’ll build confidence with free weights, one movement at a time.',
      certifications: 'NASM-CPT', experience: 6, price: 65, rating: 4.9, reviewCount: 38,
    },
    {
      id: -2, name: 'Leo Rivera', specialties: ['Running', 'Endurance'], format: 'Hybrid',
      bio: 'I help runners build a routine that fits around work, from a first 5K to a marathon.',
      certifications: 'RRCA Level 1', experience: 8, price: 80, rating: 4.8, reviewCount: 25,
    },
    {
      id: -3, name: 'Sam Patel', specialties: ['Yoga', 'Mobility'], format: 'Virtual',
      bio: 'Join me for a guided flow from home. All you need is a mat and space to stretch.',
      certifications: 'RYT 200', experience: 4, price: 45, rating: 4.7, reviewCount: 19,
    },
  ];
  const sessions = [];
  function addSlot(trainer, day, hour, title, location, booked = false) {
    const start = new Date();
    start.setDate(start.getDate() + day);
    start.setHours(hour, 0, 0, 0);
    const sessionId = sessions.length + 1;
    sessions.push({
      sessionId, trainerId: trainer.id, coachName: trainer.name, coachLabel: 'Trainer',
      title, location, start: start.toISOString(), end: new Date(start.getTime() + 3600000).toISOString(),
      bookingId: booked ? sessionId : null,
    });
  }
  addSlot(trainers[0], -3, 10, 'Strength basics', 'West Gym', true);
  addSlot(trainers[0], 2, 10, 'Full-body strength', 'West Gym', true);
  for (const day of [0, 1, 3, 5, 8, 10]) {
    addSlot(trainers[0], day, 17, 'Strength training', 'West Gym');
    addSlot(trainers[1], day, 8, 'Running drills', 'Park track');
    addSlot(trainers[2], day, 12, 'Yoga flow', 'Video call');
  }
  return { trainers, sessions, favorites: [], role: 'client' };
}

export function restoreDemo() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (!['client', 'trainer'].includes(saved?.role) || !saved.trainers?.length ||
        !Array.isArray(saved.sessions) || !Array.isArray(saved.favorites)) return null;
    return demoSession(saved);
  } catch {
    return null;
  }
}

export function createDemo() {
  return demoSession(sampleData(), true);
}

function demoSession(data, initialize = false) {
  const { trainers, sessions } = data;
  let active = true;

  function save() {
    if (!active) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      // Visitors with storage disabled can still use the demo until they reload.
    }
  }

  function eventFor(slot, view) {
    return {
      ...slot,
      id: `${view}-${slot.sessionId}`,
      status: slot.cancelled ? 'Cancelled' : slot.bookingId ? 'Confirmed' : 'Available',
    };
  }

  function saveSlot({ sessionId, trainerId, start, end, title, description, location, equipment }) {
    const slot = sessionId ? sessions.find((item) => item.sessionId === sessionId) : {
      sessionId: sessions.length + 1, coachLabel: 'Trainer', coachName: trainers[0].name, trainerId,
    };
    const updated = { ...slot, start, end, title: title || 'Availability Hold', description, location, equipment };
    const others = sessions.filter((item) => item !== slot && !item.cancelled &&
      (item.trainerId === trainerId || (item.bookingId && slot.bookingId)));
    if (findConflict(others.map((item) => eventFor(item, 'trainer')), updated)) {
      throw new Error('This time overlaps another session. Choose another time.');
    }
    if (sessionId) Object.assign(slot, updated);
    else sessions.push(updated);
    save();
    return eventFor(updated, 'trainer');
  }

  // The demo implements the same operations as the live calendar and directory, entirely in this tab.
  const api = {
    fetchTrainers: async (id) => trainers.filter((trainer) => !id || trainer.id === id),
    saveTrainerProfile: async (id, profile) => {
      const trainer = trainers.find((item) => item.id === id);
      Object.assign(trainer, profile, {
        price: profile.price === '' ? null : Number(profile.price),
        specialties: profile.specialties.split(',').map((item) => item.trim()).filter(Boolean),
      });
      save();
    },
    readFavorites: () => data.favorites,
    saveFavorites: (id, favorites) => {
      data.favorites = favorites;
      save();
    },
    fetchAvailableTrainerSessions: async (id) => sessions
      .filter((slot) => (!id || slot.trainerId === id) && !slot.cancelled && !slot.bookingId && Date.parse(slot.start) > Date.now())
      .map((slot) => eventFor(slot, 'available')),
    fetchClientSessions: async () => sessions.filter((slot) => slot.bookingId).map((slot) => eventFor(slot, 'booking')),
    fetchTrainerSessions: async (id) => sessions.filter((slot) => slot.trainerId === id).map((slot) => eventFor(slot, 'trainer')),
    createTrainerSession: async (input) => saveSlot(input),
    updateTrainerSession: async (input) => saveSlot(input),
    createClientSessionBooking: async ({ sessionId }) => {
      const slot = sessions.find((item) => item.sessionId === sessionId);
      if (!slot || slot.cancelled || slot.bookingId || Date.parse(slot.start) <= Date.now()) {
        throw new Error('That time is no longer available.');
      }
      const conflict = findConflict(await api.fetchClientSessions(), slot);
      if (conflict) throw new Error('This time overlaps another booking.');
      slot.bookingId = sessionId;
      save();
      return eventFor(slot, 'booking');
    },
    cancelSession: async ({ user, sessionId, reason }) => {
      const slot = sessions.find((item) => item.sessionId === sessionId);
      if (user.role === 'client') {
        slot.bookingId = null;
        if (reason) slot.clientCancellations = [...(slot.clientCancellations || []), { client: user.username, reason }];
      } else {
        slot.cancelled = true;
        slot.cancellationReason = reason;
      }
      save();
      return eventFor(slot, 'trainer');
    },
  };

  function currentView() {
    const { role } = data;
    const user = role === 'client' ? { id: -4, username: 'Alex Morgan' } : { id: trainers[0].id, username: trainers[0].name };
    return { user: { ...user, role }, api, selectRole, exit };
  }

  function selectRole(role) {
    data.role = role;
    save();
    return currentView();
  }

  function exit() {
    active = false;
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // No tab storage is available.
    }
  }

  if (initialize) save();
  return currentView();
}
