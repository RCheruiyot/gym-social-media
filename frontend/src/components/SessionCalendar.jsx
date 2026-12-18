import React, { useEffect, useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { AlertDialog, Badge, Button, Callout, Flex, Heading, IconButton, Text, TextArea, TextField, Dialog } from '@radix-ui/themes';
import { Cross1Icon, ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { useRole } from '../auth/RoleContext';
import { conflictTime, findConflict } from '../api/scheduleConflicts';
import BookingCalendar from './BookingCalendar';

const toApiStatus = (status) => (status === 'Cancelled' ? 'cancelled' : 'active');

const buildSelectedEvent = (event) => ({
  id: event.id,
  sessionId: event.extendedProps.sessionId ?? event.id.replace(/^trainer-/, ''),
  trainerId: event.extendedProps.trainerId,
  bookingId: event.extendedProps.bookingId,
  cancellationReason: event.extendedProps.cancellationReason,
  clientCancellations: event.extendedProps.clientCancellations,
  title: event.title,
  description: event.extendedProps.description || '',
  start: event.startStr,
  end: event.endStr || '',
  coachLabel: event.extendedProps.coachLabel,
  coachName: event.extendedProps.coachName,
  trainer: event.extendedProps.trainer || event.extendedProps.coachName,
  location: event.extendedProps.location,
  equipment: event.extendedProps.equipment,
  status: event.extendedProps.status,
});

const SessionCalendar = ({
  role,
  variant = 'dashboard',
  now,
  bookings,
  onBooked,
  headerTitle,
  headerDescription,
  showHeader = false,
  showItemCount = false,
}) => {
  const { user, userId, api, isDemo } = useRole();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [notice, setNotice] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formEquipment, setFormEquipment] = useState('');
  const [isEditingExisting, setIsEditingExisting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const loadEvents = () => {
      if (role === 'trainer') {
        return api.fetchTrainerSessions(userId, user.cancellationKey);
      }

      return variant === 'sessions' ? api.fetchClientSessions(userId, user.cancellationKey) : api.fetchAvailableTrainerSessions();
    };

    setLoading(true);
    setLoadError(false);
    loadEvents()
      .then((rows) => {
        if (!isMounted) return;
        const normalizedRows = variant === 'sessions' ? rows.map((event) => ({ ...event, trainer: event.coachName })) : rows;
        setEvents(normalizedRows);
        setStatusMessage('');
      })
      .catch((error) => {
        if (!isMounted) return;
        setEvents([]);
        setLoadError(true);
        setStatusMessage(error.message);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [api, role, userId, user.cancellationKey, variant, retry]);

  useEffect(() => {
    setFormTitle(selectedEvent?.title || '');
    setFormDescription(selectedEvent?.description || '');
    setFormLocation(selectedEvent?.location || '');
    setFormEquipment(selectedEvent?.equipment || '');
    setIsEditingExisting(Boolean(selectedEvent?.id?.startsWith('draft-')));
  }, [selectedEvent]);

  const isDraftSession = Boolean(selectedEvent?.id?.startsWith('draft-'));
  const canEditTrainerFields = role === 'trainer' && (isDraftSession || isEditingExisting);
  const showsClientBookingAction = role === 'client' && variant === 'dashboard';

  const canCancel = selectedEvent && !isDraftSession && !isEditingExisting &&
    selectedEvent.status !== 'Cancelled' && Date.parse(selectedEvent.start) > Date.now() &&
    (role === 'trainer' || (variant === 'sessions' && selectedEvent.bookingId));
  const cancelLabel = role === 'trainer' ? 'Cancel session' : 'Cancel booking';

  const resetFormState = () => {
    setFormTitle(selectedEvent?.title || '');
    setFormDescription(selectedEvent?.description || '');
    setFormLocation(selectedEvent?.location || '');
    setFormEquipment(selectedEvent?.equipment || '');
  };

  const bookingConflict = showsClientBookingAction && selectedEvent && findConflict(bookings, selectedEvent);
  const calendarEvents = useMemo(
    () =>
      events.map((event) => {
        const conflict = showsClientBookingAction && findConflict(bookings, event);
        return {
          ...event,
          conflict,
          ...(event.status === 'Cancelled' && { editable: false, title: `Cancelled · ${event.title}` }),
          classNames: [conflict ? 'fc-time-conflict' : `fc-status-${event.status.toLowerCase()}`],
        };
      }),
    [events, bookings, showsClientBookingAction],
  );

  const addDraftSession = (selection) => {
    if (role !== 'trainer') return;
    if (selection.view.type === 'dayGridMonth' && selection.allDay) {
      selection.view.calendar.changeView('timeGridDay', selection.start);
      return;
    }

    setNotice('');
    setStatusMessage('');
    const conflict = findConflict(events, { start: selection.startStr, end: selection.endStr });
    if (conflict) {
      selection.view.calendar.unselect();
      setStatusMessage(`You already have a session · ${conflictTime(conflict)}. Choose another time.`);
      return;
    }

    const draftEvent = {
      id: `draft-${selection.startStr}`,
      title: 'Availability Hold',
      description: '',
      start: selection.startStr,
      end: selection.endStr || selection.startStr,
      trainerId: userId,
      coachLabel: 'Client',
      coachName: 'Open Slot',
      trainer: `Trainer #${userId}`,
      location: '',
      status: 'Pending',
    };

    setEvents((currentEvents) => [
      ...currentEvents.filter((event) => !event.id.startsWith('draft-')),
      draftEvent,
    ]);
    setSelectedEvent(draftEvent);
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!selectedEvent) {
      setIsDialogOpen(false);
      return;
    }

    if (showsClientBookingAction) {
      if (bookingConflict || bookingError) return;
      setIsSaving(true);
      setStatusMessage('');

      try {
        await api.createClientSessionBooking({
          sessionId: selectedEvent.sessionId,
          clientId: userId,
          slot: selectedEvent,
        });
        setEvents((currentEvents) => currentEvents.filter((event) => event.id !== selectedEvent.id));
        onBooked();
        setIsDialogOpen(false);
      } catch (error) {
        if (error.conflict) {
          // Refresh both lists after another tab or client changed the schedule.
          setBookingError(error.message);
          onBooked();
          setRetry((current) => current + 1);
        }
        setStatusMessage(error.message);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (role !== 'trainer') {
      setIsDialogOpen(false);
      return;
    }

    setIsSaving(true);
    setStatusMessage('');

    try {
      const savedEvent = isDraftSession
        ? await api.createTrainerSession({
            start: selectedEvent.start,
            end: selectedEvent.end,
            trainerId: selectedEvent.trainerId || userId,
            title: formTitle,
            description: formDescription,
            location: formLocation,
            equipment: formEquipment,
          })
        : await api.updateTrainerSession({
            sessionId: Number(selectedEvent.sessionId),
            start: selectedEvent.start,
            end: selectedEvent.end,
            trainerId: selectedEvent.trainerId || userId,
            title: formTitle,
            description: formDescription,
            location: formLocation,
            equipment: formEquipment,
            status: toApiStatus(selectedEvent.status),
          });

      const normalizedSavedEvent = variant === 'sessions' ? { ...savedEvent, trainer: savedEvent.coachName } : savedEvent;

      setEvents((currentEvents) =>
        isDraftSession
          ? [...currentEvents.filter((event) => event.id !== selectedEvent.id), normalizedSavedEvent]
          : currentEvents.map((event) => (event.id === selectedEvent.id ? { ...normalizedSavedEvent, clientCancellations: event.clientCancellations } : event)),
      );
      setSelectedEvent(normalizedSavedEvent);
      setIsEditingExisting(false);
      setIsDialogOpen(false);
    } catch (error) {
      setStatusMessage(error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelSession = async (event) => {
    event.preventDefault();
    if (!canCancel || isSaving) return;
    const password = event.currentTarget.elements.password?.value;
    const reason = event.currentTarget.elements.reason.value.trim();
    setIsSaving(true);
    setCancelError('');
    try {
      const result = await api.cancelSession({
        user,
        sessionId: selectedEvent.sessionId,
        bookingId: selectedEvent.bookingId,
        password,
        reason,
      });
      if (role === 'client') {
        setEvents((current) => current.filter((item) => item.id !== selectedEvent.id));
        setNotice('Booking cancelled. The time is available again.');
      } else {
        setEvents((current) => current.map((item) =>
          item.id === selectedEvent.id
            ? { ...item, status: 'Cancelled', cancellationReason: result.cancellationReason }
            : item
        ));
        setNotice('Session cancelled. Clients can no longer book this time.');
      }
      setConfirming(false);
      setIsDialogOpen(false);
    } catch (error) {
      setCancelError(error instanceof TypeError || error instanceof SyntaxError
        ? 'Couldn’t confirm cancellation. Check your connection and try again.'
        : error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEditing = () => {
    resetFormState();
    setIsEditingExisting(true);
  };

  const handleCancelEditing = () => {
    setStatusMessage('');
    resetFormState();
    setIsEditingExisting(false);
  };

  const persistCalendarUpdate = async (info) => {
    if (role !== 'trainer' || info.event.id.startsWith('draft-')) {
      if (variant === 'dashboard') {
        setSelectedEvent(buildSelectedEvent(info.event));
        setIsDialogOpen(true);
      }
      return;
    }

    setNotice('');
    const conflict = findConflict(events, buildSelectedEvent(info.event));
    if (conflict) {
      info.revert();
      setStatusMessage(`Change undone. You already have a session · ${conflictTime(conflict)}.`);
      return;
    }
    try {
      const updatedEvent = await api.updateTrainerSession({
        sessionId: Number(info.event.extendedProps.sessionId ?? info.event.id.replace(/^trainer-/, '')),
        start: info.event.startStr,
        end: info.event.endStr || info.event.startStr,
        trainerId: info.event.extendedProps.trainerId || userId,
        title: info.event.title,
        description: info.event.extendedProps.description || '',
        location: info.event.extendedProps.location || '',
        equipment: info.event.extendedProps.equipment || '',
        status: toApiStatus(info.event.extendedProps.status),
      });
      const normalizedUpdatedEvent = variant === 'sessions'
        ? { ...updatedEvent, trainer: updatedEvent.coachName }
        : updatedEvent;
      setEvents((currentEvents) =>
        currentEvents.map((event) => (event.id === info.event.id ? { ...normalizedUpdatedEvent, clientCancellations: event.clientCancellations } : event)),
      );
      setSelectedEvent(normalizedUpdatedEvent);
      setStatusMessage('');
    } catch (error) {
      info.revert();
      setStatusMessage(`Change undone. ${error.message}`);
    }
  };

  const closeDetails = () => {
    if (isSaving || confirming) return;
    if (isDraftSession) {
      setEvents((current) => current.filter((event) => event.id !== selectedEvent.id));
    }
    setStatusMessage('');
    setIsEditingExisting(false);
    setIsDialogOpen(false);
  };

  const openEvent = (event) => {
    setBookingError('');
    setNotice('');
    setStatusMessage('');
    setSelectedEvent(buildSelectedEvent(event));
    setIsDialogOpen(true);
  };

  const dialogTitle = role === 'trainer' ? 'Schedule Details' : 'Session Details';
  const dialogDescription = role === 'trainer'
    ? 'Manage this time slot, its location, and any shared equipment.'
    : variant === 'dashboard'
      ? 'Review the trainer session details before you book it.'
      : 'Review your booked session details.';

  return (
    <>
      {showHeader ? (
        <Flex justify="between" align="center" wrap="wrap" gap="3" className="calendar-panel-header">
          <div>
            <Heading size="5">{headerTitle}</Heading>
            <Text color="gray">{headerDescription}</Text>
          </div>
          {showItemCount ? <Badge color={role === 'trainer' ? 'violet' : 'blue'}>{events.length} items</Badge> : null}
        </Flex>
      ) : null}

      {showsClientBookingAction ? (
        <BookingCalendar
          events={calendarEvents}
          now={now}
          loading={loading}
          loadError={loadError}
          onRetry={() => setRetry((current) => current + 1)}
          onSelect={openEvent}
        />
      ) : (
        <>
          {notice && <Text as="p" role="status" color="green" mb="3">{notice}</Text>}
          {statusMessage && !isDialogOpen && (
            <Callout.Root role="alert" color="red" mb="3" className="schedule-warning">
              <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
              <Flex align="center" justify="between" gap="3">
                <Callout.Text>{statusMessage}</Callout.Text>
                <IconButton aria-label="Dismiss warning" variant="ghost" color="red" onClick={() => setStatusMessage('')}>
                  <Cross1Icon />
                </IconButton>
              </Flex>
            </Callout.Root>
          )}
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'dayGridMonth,timeGridWeek,timeGridDay',
            }}
            height="auto"
            events={calendarEvents}
            selectable={role === 'trainer'}
            editable={role === 'trainer'}
            selectMirror={variant === 'dashboard'}
            nowIndicator
            select={addDraftSession}
            eventClick={({ event }) => openEvent(event)}
            eventDrop={persistCalendarUpdate}
            eventResize={persistCalendarUpdate}
          />
        </>
      )}

      <Dialog.Root
        open={isDialogOpen}
        onOpenChange={(open) => { if (!open) closeDetails(); }}
      >
        <Dialog.Content className="dialog-content">
          <Flex direction="column" gap="4">
            <div>
              <Flex justify="between" align="center">
                <Dialog.Title mb="0">{dialogTitle}</Dialog.Title>
                <IconButton aria-label="Close" disabled={isSaving} variant="ghost" color="gray" onClick={closeDetails}>
                  <Cross1Icon />
                </IconButton>
              </Flex>
              <Dialog.Description color="gray">{dialogDescription}</Dialog.Description>
              {(bookingConflict || bookingError || statusMessage) && (
                <Callout.Root role="alert" color="red" mt="3">
                  <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
                  <Callout.Text>
                    {bookingConflict
                      ? `You already have a booking · ${conflictTime(bookingConflict)}. Choose another time.`
                      : bookingError || statusMessage}
                  </Callout.Text>
                </Callout.Root>
              )}
            </div>

            {selectedEvent ? (
              <Flex direction="column" gap="3" className="session-detail-stack">
                <Flex justify="between" align="start" gap="3">
                  <div style={{ flex: 1 }}>
                    {canEditTrainerFields ? (
                      <Flex direction="column">
                        <Text size="2" color="gray">
                          Title
                        </Text>
                        <TextField.Root value={formTitle} onChange={(event) => setFormTitle(event.target.value)} />
                      </Flex>
                    ) : (
                      <Text weight="bold">{selectedEvent.title}</Text>
                    )}
                  </div>
                  <Text color="gray">{new Date(selectedEvent.start).toLocaleString()}</Text>
                </Flex>

                {canEditTrainerFields ? (
                  <Flex direction="column" gap="3">
                    <div>
                      <Text size="2" color="gray">
                        Description
                      </Text>
                      <TextArea value={formDescription} onChange={(event) => setFormDescription(event.target.value)} />
                    </div>
                    <div>
                      <Text as="label" htmlFor="session-location" size="2" color="gray">Location or room</Text>
                      <TextField.Root id="session-location" value={formLocation} placeholder="West Gym · Studio A"
                        aria-describedby="location-help" onChange={(event) => {
                          setFormLocation(event.target.value);
                          setStatusMessage('');
                        }} />
                      <Text as="p" id="location-help" color="gray" size="1" mt="1">
                        Use the same gym and room name as other trainers. For online sessions, enter “Video call”.
                      </Text>
                    </div>
                    <div>
                      <Text as="label" htmlFor="session-equipment" size="2" color="gray">Equipment (optional)</Text>
                      <TextField.Root id="session-equipment" value={formEquipment} placeholder="West Gym rack 1, West Gym bike 2"
                        maxLength={500} aria-describedby="equipment-help" onChange={(event) => {
                          setFormEquipment(event.target.value);
                          setStatusMessage('');
                        }} />
                      <Text as="p" id="equipment-help" color="gray" size="1" mt="1">
                        Separate items with commas. The room and each named item are reserved for the full slot, even before a client books.
                      </Text>
                    </div>
                  </Flex>
                ) : (
                  selectedEvent.description ? <Text color="gray">{selectedEvent.description}</Text> : null
                )}

                {selectedEvent.cancellationReason && (
                  <div>
                    <Text as="p" size="2" weight="medium">
                      {role === 'trainer' ? 'Your cancellation reason' : 'Reason from your trainer'}
                    </Text>
                    <Text as="p" className="cancellation-reason">{selectedEvent.cancellationReason}</Text>
                  </div>
                )}
                {selectedEvent.clientCancellations?.map(({ client, reason }, index) => (
                  <div key={index}>
                    <Text as="p" size="2" weight="medium">Booking cancelled by {client || 'a client'}</Text>
                    <Text as="p" className="cancellation-reason">{reason}</Text>
                  </div>
                ))}
                <div className="session-meta-row">
                  <Text color="gray">{variant === 'sessions' ? 'Coach' : selectedEvent.coachLabel}</Text>
                  <Text>{variant === 'sessions' ? selectedEvent.trainer : selectedEvent.coachName}</Text>
                </div>
                {!canEditTrainerFields && selectedEvent.location ? (
                  <div className="session-meta-row">
                    <Text color="gray">Location</Text>
                    <Text>{selectedEvent.location}</Text>
                  </div>
                ) : null}
                {!canEditTrainerFields && selectedEvent.equipment && (
                  <div className="session-meta-row">
                    <Text color="gray">Equipment</Text>
                    <Text>{selectedEvent.equipment}</Text>
                  </div>
                )}
                {role !== 'trainer' || isDemo ? (
                  <div className="session-meta-row">
                    <Text color="gray">Status</Text>
                    <Badge
                      color={
                        selectedEvent.status === 'Confirmed'
                          ? 'green'
                          : selectedEvent.status === 'Pending' || selectedEvent.status === 'Available'
                            ? 'amber'
                            : 'gray'
                      }
                    >
                      {selectedEvent.status}
                    </Badge>
                  </div>
                ) : null}
                <Flex justify="between" gap="3" wrap="wrap">
                  {canCancel && (
                    <AlertDialog.Root open={confirming} onOpenChange={(open) => {
                      if (isSaving) return;
                      setCancelError('');
                      setConfirming(open);
                    }}>
                      <AlertDialog.Trigger>
                        <Button variant="soft" color="red" disabled={isSaving}>{cancelLabel}</Button>
                      </AlertDialog.Trigger>
                      <AlertDialog.Content maxWidth="430px">
                        <AlertDialog.Title>{cancelLabel}?</AlertDialog.Title>
                        <AlertDialog.Description>
                          {selectedEvent.title} · {new Date(selectedEvent.start).toLocaleString()}
                        </AlertDialog.Description>
                        <Text as="p" color="gray" size="2" mt="2">
                          {role === 'client'
                            ? 'This removes your booking and lets another client reserve this time.'
                            : 'This closes the time slot and cancels any client booking for it.'}
                        </Text>
                        <form onSubmit={handleCancelSession}>
                          <Text as="label" htmlFor="cancel-reason" size="2" weight="medium" display="block" mt="3">
                            Reason for cancellation (optional)
                          </Text>
                          <TextArea id="cancel-reason" name="reason" rows={3} maxLength={500} mt="1"
                            disabled={isSaving} aria-describedby="cancel-reason-help" />
                          <Text as="p" id="cancel-reason-help" color="gray" size="1" mt="1">
                            {role === 'client' ? 'Shared with your trainer.' : 'Shared with the booked client.'} Up to 500 characters.
                          </Text>
                          {!isDemo && !user.cancellationKey && (
                            <TextField.Root mt="3" name="password" type="password" required autoComplete="current-password"
                              aria-label="Current password" placeholder="Enter your password to confirm" />
                          )}
                          {cancelError && <Text as="p" size="2" mt="3" color="red" role="alert">{cancelError}</Text>}
                          <Flex justify="end" gap="3" mt="4" wrap="wrap">
                            <AlertDialog.Cancel>
                              <Button type="button" variant="soft" color="gray" disabled={isSaving}>
                                {role === 'client' ? 'Keep booking' : 'Keep session'}
                              </Button>
                            </AlertDialog.Cancel>
                            <Button type="submit" color="red" loading={isSaving}>Confirm cancellation</Button>
                          </Flex>
                        </form>
                      </AlertDialog.Content>
                    </AlertDialog.Root>
                  )}
                  <Flex gap="2" wrap="wrap">
                    {role === 'trainer' && !isDraftSession && !isEditingExisting && selectedEvent.status !== 'Cancelled' ? (
                      <Button size="1" variant="soft" onClick={handleStartEditing}>
                        Edit Details
                      </Button>
                    ) : null}
                    {role === 'trainer' && !isDraftSession && isEditingExisting ? (
                      <Button variant="soft" color="gray" disabled={isSaving} onClick={handleCancelEditing}>
                        Cancel Edit
                      </Button>
                    ) : null}
                    {showsClientBookingAction ? (
                      <Button variant="soft" disabled={isSaving || Boolean(bookingConflict || bookingError)} onClick={handleSave}>
                        {isSaving ? 'Booking...' : 'Book Session'}
                      </Button>
                    ) : null}
                    {role === 'trainer' && canEditTrainerFields ? (
                      <Button variant="soft" disabled={isSaving} onClick={handleSave}>
                        {isDraftSession
                          ? (isSaving ? 'Saving...' : 'Create Availability Slot')
                          : (isSaving ? 'Saving...' : 'Save Changes')}
                      </Button>
                    ) : null}
                  </Flex>
                </Flex>
              </Flex>
            ) : null}
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
    </>
  );
};

export default SessionCalendar;
