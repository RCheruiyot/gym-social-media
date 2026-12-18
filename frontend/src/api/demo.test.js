import { createDemo, restoreDemo } from './demo';

afterEach(() => sessionStorage.clear());

test('booking and cancelling updates availability across demo roles and refreshes', async () => {
  const client = createDemo();
  const [maya] = await client.api.fetchTrainers();
  const [slot] = await client.api.fetchAvailableTrainerSessions(maya.id);
  const { sessionId } = slot;
  const booking = await client.api.createClientSessionBooking({ sessionId });
  expect(await client.api.fetchAvailableTrainerSessions()).not.toContainEqual(slot);
  expect(await client.api.fetchClientSessions()).toContainEqual(booking);
  const trainer = client.selectRole('trainer');
  expect(await trainer.api.fetchTrainerSessions(trainer.user.id)).toContainEqual(
    expect.objectContaining({ sessionId, status: 'Confirmed' }),
  );

  const restored = restoreDemo();
  expect(restored.user).toEqual(trainer.user);
  const returningClient = restored.selectRole('client');
  await returningClient.api.cancelSession({ user: returningClient.user, sessionId, reason: 'Travel' });
  expect(await restored.api.fetchAvailableTrainerSessions()).toContainEqual(expect.objectContaining({ sessionId }));
  const schedule = await restored.selectRole('trainer').api.fetchTrainerSessions(trainer.user.id);
  expect(schedule).toContainEqual(expect.objectContaining({ sessionId, status: 'Available' }));
  expect(schedule.find((event) => event.sessionId === sessionId).clientCancellations[0].reason).toBe('Travel');
});

test('trainer changes appear to the demo client and exit clears the tab', async () => {
  const { api, user, exit } = createDemo().selectRole('trainer');
  const input = {
    trainerId: user.id, title: 'Test class',
    start: new Date(Date.now() + 30 * 86400000).toISOString(),
    end: new Date(Date.now() + 30 * 86400000 + 3600000).toISOString(),
  };
  const { sessionId } = await api.createTrainerSession(input);
  await expect(api.createTrainerSession(input)).rejects.toThrow(/overlaps/);
  await api.updateTrainerSession({ ...input, sessionId, title: 'Updated class' });
  expect(await api.fetchAvailableTrainerSessions()).toContainEqual(expect.objectContaining({ title: 'Updated class' }));
  await api.createClientSessionBooking({ sessionId });
  await api.cancelSession({ user, sessionId, reason: 'Closed' });
  expect(await api.fetchClientSessions()).toContainEqual(expect.objectContaining({
    sessionId, status: 'Cancelled', cancellationReason: 'Closed',
  }));
  api.saveFavorites(-4, [user.id]);
  exit();
  expect(restoreDemo()).toBeNull();
  expect(createDemo().api.readFavorites()).toEqual([]);
});
