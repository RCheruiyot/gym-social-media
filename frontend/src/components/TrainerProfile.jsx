import React, { useState } from 'react';
import { CalendarIcon, CheckCircledIcon, Cross1Icon, StarFilledIcon } from '@radix-ui/react-icons';
import { Avatar, Badge, Button, Dialog, Flex, Heading, IconButton, RadioGroup, Text } from '@radix-ui/themes';
import { Link } from 'react-router-dom';
import { conflictTime } from '../api/scheduleConflicts';
import { useRole } from '../auth/RoleContext';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 });

export const sessionDate = (slot) => dateFormat.format(new Date(slot.start));

export const TrainerIdentity = ({ trainer, inDialog = false }) => {
  const initials = trainer.name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  return (
    <Flex gap="3" align="center" className="trainer-identity">
      <Avatar src={trainer.photo || undefined} fallback={initials} radius="full" size={inDialog ? '7' : '6'} />
      <div>
        {inDialog ? <Dialog.Title mb="1">{trainer.name}</Dialog.Title> : <Heading as="h2" size="4">{trainer.name}</Heading>}
        <Flex align="center" gap="1" mt="1">
          {trainer.reviewCount > 0 ? (
            <>
              <StarFilledIcon color="var(--amber-10)" aria-hidden="true" />
              <Text size="2" weight="medium">{trainer.rating.toFixed(1)}</Text>
              <Text size="2" color="gray">({trainer.reviewCount} {trainer.reviewCount === 1 ? 'review' : 'reviews'})</Text>
            </>
          ) : <Text size="2" color="gray">No reviews yet</Text>}
        </Flex>
      </div>
    </Flex>
  );
};

export const TrainerTags = ({ trainer, compact = false }) => {
  const specialties = compact ? trainer.specialties.slice(0, 2) : trainer.specialties;
  return (
    <Flex gap="2" wrap="wrap" className="trainer-tags">
      {specialties.map((item) => <Badge key={item}>{item}</Badge>)}
      {compact && trainer.specialties.length > 2 && <Badge>+{trainer.specialties.length - 2}</Badge>}
      {trainer.format && <Badge color="gray">{trainer.format}</Badge>}
    </Flex>
  );
};

export const TrainerPrice = ({ price }) => price == null ? (
  <Text color="gray" size="2">Price unavailable</Text>
) : (
  <Text size="2" color="gray"><Text size="5" highContrast weight="bold">{dollars.format(price)}</Text> / session</Text>
);

const TrainerProfile = ({ trainer, onClose, onAvailabilityChange, onBooked }) => {
  const { userId, api } = useRole();
  const [selectedId, setSelectedId] = useState('');
  const [saving, setSaving] = useState(false);
  const [booked, setBooked] = useState(null);
  const [error, setError] = useState('');
  const selected = trainer.slots.find((slot) => slot.id === selectedId);

  const bookSession = async () => {
    if (!selected || selected.conflict || saving) return;
    setSaving(true);
    setError('');
    try {
      const booking = await api.createClientSessionBooking({ sessionId: selected.sessionId, clientId: userId, slot: selected });
      setBooked(booking);
      onBooked(booking);
      onAvailabilityChange(trainer.id, trainer.slots.filter((slot) => slot.id !== selected.id));
    } catch (err) {
      if (err.conflict) {
        setError(err.message);
        setSelectedId('');
        onAvailabilityChange(trainer.id, trainer.slots.filter((slot) => slot.id !== selected.id));
        return;
      }
      try {
        const fresh = await api.fetchAvailableTrainerSessions(trainer.id);
        onAvailabilityChange(trainer.id, fresh);
        if (fresh.some((slot) => slot.id === selected.id && slot.start === selected.start && slot.end === selected.end)) {
          setError('Couldn’t book this session. Please try again.');
        } else {
          setSelectedId('');
          setError('That time is no longer available. Check My Sessions or choose another time.');
        }
      } catch {
        setError('Couldn’t confirm the booking. Check My Sessions before trying again.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Dialog.Content maxWidth="540px" className="trainer-profile">
        <Flex direction="column" gap="4">
          <Flex justify="between" align="start" gap="3">
            <TrainerIdentity trainer={trainer} inDialog />
            <Dialog.Close>
              <IconButton variant="ghost" color="gray" aria-label="Close profile" disabled={saving}><Cross1Icon /></IconButton>
            </Dialog.Close>
          </Flex>
          <TrainerTags trainer={trainer} />
          <Dialog.Description color="gray" size="2">{trainer.bio || 'This trainer hasn’t added a biography yet.'}</Dialog.Description>
          <Flex direction="column" gap="2">
            {trainer.experience != null && (
              <Text size="2"><strong>Experience</strong> · {trainer.experience} {Number(trainer.experience) === 1 ? 'year' : 'years'}</Text>
            )}
            {trainer.certifications && <Text size="2"><strong>Certifications</strong> · {trainer.certifications}</Text>}
            <TrainerPrice price={trainer.price} />
          </Flex>

          {booked ? (
            <Flex direction="column" gap="3" role="status">
              <Flex align="center" gap="2"><CheckCircledIcon color="var(--green-11)" /> Session booked</Flex>
              <Text>{booked.title} · {sessionDate(booked)}</Text>
              <Button asChild><Link to="/client/sessions">View my sessions</Link></Button>
            </Flex>
          ) : (
            <>
              <div>
                <Heading size="3">Available sessions</Heading>
                {trainer.slots.length > 0 ? (
                  <Text size="2" color="gray">Times shown in {dateFormat.resolvedOptions().timeZone.replaceAll('_', ' ')}</Text>
                ) : <Text as="p" size="2" mt="2" color="gray">No upcoming openings. Check back later.</Text>}
              </div>
              {trainer.slots.length > 0 && (
                <RadioGroup.Root aria-label="Choose a session" className="trainer-slots" disabled={saving}
                  value={selected?.id || ''} onValueChange={(id) => { setSelectedId(id); setError(''); }}>
                  {trainer.slots.map((slot) => (
                    <RadioGroup.Item value={slot.id} key={slot.id} disabled={Boolean(slot.conflict)}>
                      <Text weight="medium">{sessionDate(slot)} · {Math.round((Date.parse(slot.end) - Date.parse(slot.start)) / 60000)} min</Text>
                      <Text as="span" className="slot-details" color="gray">{slot.title}{slot.location && ` · ${slot.location}`}</Text>
                      {slot.equipment && <Text as="span" className="slot-details" color="gray">Equipment · {slot.equipment}</Text>}
                      {slot.conflict && (
                        <Text as="span" className="slot-details" color="red">
                          Conflicts with your booking · {conflictTime(slot.conflict)}
                        </Text>
                      )}
                    </RadioGroup.Item>
                  ))}
                </RadioGroup.Root>
              )}
              {selected?.description && <Text size="2" color="gray">{selected.description}</Text>}
              {error && <Text size="2" role="alert" color="red">{error}</Text>}
              <Button size="3" disabled={!selected || selected.conflict || saving} loading={saving} onClick={bookSession}>
                <CalendarIcon /> Book session
              </Button>
            </>
          )}
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
};

export default TrainerProfile;
