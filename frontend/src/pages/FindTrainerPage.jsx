import React, { useEffect, useState } from 'react';
import { CalendarIcon, HeartFilledIcon, HeartIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons';
import { Badge, Button, Card, Flex, Heading, IconButton, Select, Skeleton, Text, TextField } from '@radix-ui/themes';
import { fetchTrainers } from '../api/trainers';
import { findConflict } from '../api/scheduleConflicts';
import { fetchAvailableTrainerSessions, fetchClientSessions } from '../api/trainerSessions';
import { useRole } from '../auth/RoleContext';
import { trainingFormats } from '../components/TrainerProfileFields';
import TrainerProfile, { sessionDate, TrainerIdentity, TrainerPrice, TrainerTags } from '../components/TrainerProfile';

const defaults = {
  query: '', specialty: '', format: '', price: '', rating: '', availability: '', sort: 'name', saved: false,
};

const filters = {
  format: { label: 'Format', options: trainingFormats.map((format) => [format, format]) },
  price: { label: 'Price', options: [['50', 'Up to $50'], ['75', 'Up to $75'], ['100', 'Up to $100'], ['150', 'Up to $150']] },
  rating: { label: 'Rating', options: [['4', '4 stars & up'], ['4.5', '4.5 stars & up'], ['4.8', '4.8 stars & up']] },
  availability: { label: 'Availability', options: [['1', 'Next 24 hours'], ['7', 'Next 7 days'], ['30', 'Next 30 days'], ['any', 'Any opening']] },
  sort: { label: 'Sort by', options: [['name', 'Name A–Z'], ['price', 'Lowest price'], ['rating', 'Highest rated'], ['next', 'Earliest opening']] },
};

function readFavorites(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function matches(trainer, criteria, favorites, now) {
  const search = [trainer.name, trainer.bio, trainer.certifications, ...trainer.specialties].join(' ').toLowerCase();
  if (!search.includes(criteria.query.trim().toLowerCase())) return false;
  if (criteria.saved && !favorites.includes(trainer.id)) return false;
  if (criteria.specialty && !trainer.specialties.some((item) => item.toLowerCase() === criteria.specialty)) return false;
  if (criteria.format && trainer.format !== criteria.format) return false;
  if (criteria.price && (trainer.price == null || trainer.price > Number(criteria.price))) return false;
  if (criteria.rating && trainer.rating < Number(criteria.rating)) return false;
  if (criteria.availability) {
    if (!trainer.next) return false;
    if (criteria.availability !== 'any' && Date.parse(trainer.next.start) > now + Number(criteria.availability) * 86400000) return false;
  }
  return true;
}

const compare = {
  name: (a, b) => a.name.localeCompare(b.name),
  price: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  next: (a, b) => (Date.parse(a.next?.start) || Infinity) - (Date.parse(b.next?.start) || Infinity),
};

const FindTrainerPage = () => {
  const { userId } = useRole();
  const storageKey = `fitmarket_favorites_${userId}`;
  const [favorites, setFavorites] = useState(() => readFavorites(storageKey));
  const [storageError, setStorageError] = useState(false);
  const [criteria, setCriteria] = useState(defaults);
  const [profiles, setProfiles] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [slots, setSlots] = useState([]);
  const [status, setStatus] = useState('loading');
  const [reload, setReload] = useState(0);
  const [activeId, setActiveId] = useState(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    Promise.all([fetchTrainers(), fetchAvailableTrainerSessions(), fetchClientSessions(userId).catch(() => [])])
      .then(([trainers, sessions, currentBookings]) => {
        if (!active) return;
        setProfiles(trainers);
        setSlots(sessions);
        setBookings(currentBookings);
        setNow(Date.now());
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => { active = false; };
  }, [reload, userId]);

  const toggleFavorite = (id) => {
    const updated = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
    setFavorites(updated);
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  };

  const openings = new Map();
  for (const slot of slots) {
    if (Date.parse(slot.start) <= now) continue;
    if (!openings.has(slot.trainerId)) openings.set(slot.trainerId, []);
    openings.get(slot.trainerId).push({ ...slot, conflict: findConflict(bookings, slot) });
  }

  const trainers = profiles.map((profile) => {
    const slots = (openings.get(profile.id) || []).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    return { ...profile, slots, next: slots.find((slot) => !slot.conflict) };
  });
  const selected = trainers.find((trainer) => trainer.id === activeId);
  const results = trainers.filter((trainer) => matches(trainer, criteria, favorites, now)).sort(compare[criteria.sort]);
  const specialties = new Map();
  for (const trainer of trainers) {
    for (const item of trainer.specialties) specialties.set(item.toLowerCase(), item);
  }

  const change = (key, value) => setCriteria((previous) => ({ ...previous, [key]: value }));
  const renderSelect = (key, { label, options }) => (
    <Select.Root key={key} value={criteria[key] || 'all'} onValueChange={(value) => change(key, value === 'all' ? '' : value)}>
      <Select.Trigger aria-label={label} />
      <Select.Content>
        {key !== 'sort' && <Select.Item value="all">{label}</Select.Item>}
        {options.map(([value, text]) => <Select.Item key={value} value={value}>{text}</Select.Item>)}
      </Select.Content>
    </Select.Root>
  );

  return (
    <section className="find-trainer-page">
      <Flex align="center" wrap="wrap" justify="between" gap="3">
        <Flex align="center" gap="3" wrap="wrap">
          <Heading as="h1" size={{ initial: '6', sm: '7' }}>Find a trainer</Heading>
          {status === 'ready' && <Badge size="2" role="status">{results.length} {results.length === 1 ? 'match' : 'matches'}</Badge>}
        </Flex>
        <Button variant={criteria.saved ? 'solid' : 'soft'} aria-pressed={criteria.saved} onClick={() => change('saved', !criteria.saved)}>
          <HeartIcon /> Saved ({trainers.filter((trainer) => favorites.includes(trainer.id)).length})
        </Button>
      </Flex>

      <Card size="2" className="trainer-filter-card">
        <div className="directory-search">
          <TextField.Root type="search" aria-label="Search trainers" placeholder="Search by name or specialty"
            value={criteria.query} onChange={(event) => change('query', event.target.value)}>
            <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
          </TextField.Root>
          <Flex align="center" gap="2">
            <Text size="2" color="gray">Sort by</Text>
            {renderSelect('sort', filters.sort)}
          </Flex>
        </div>
        <div className="directory-filters">
          {renderSelect('specialty', { label: 'Specialty', options: [...specialties].sort() })}
          {['format', 'price', 'rating', 'availability'].map((key) => renderSelect(key, filters[key]))}
          <Button variant="ghost" onClick={() => setCriteria(defaults)}>Clear filters</Button>
        </div>
      </Card>
      {storageError && <Text role="alert" color="red">Your browser couldn’t save these favorites for your next visit.</Text>}

      {status === 'loading' && (
        <div className="trainer-grid" role="status" aria-label="Loading trainers">
          {[1, 2, 3].map((key) => <Skeleton key={key} height="300px" />)}
        </div>
      )}
      {status === 'error' && (
        <Flex direction="column" align="center" gap="3" py="6" role="alert">
          <Text>Couldn’t load trainers and availability.</Text>
          <Button variant="soft" onClick={() => setReload((count) => count + 1)}>Retry</Button>
        </Flex>
      )}
      {status === 'ready' && !results.length && (
        <Flex direction="column" align="center" gap="3" py="6">
          <Heading size="4">{trainers.length ? 'No matching trainers' : 'No trainers have joined yet'}</Heading>
          <Text color="gray" align="center">
            {!trainers.length ? 'Check back later for new profiles.' : criteria.saved
              ? 'Use the heart on a trainer’s card to save them, or clear your filters.'
              : 'Try a different search or broaden your filters.'}
          </Text>
          {trainers.length > 0 && <Button variant="soft" onClick={() => setCriteria(defaults)}>Show all trainers</Button>}
        </Flex>
      )}

      {status === 'ready' && (
        <div className="trainer-grid">
          {results.map((trainer) => {
            const saved = favorites.includes(trainer.id);
            return (
              <Card asChild key={trainer.id} size="3">
                <article className="trainer-card">
                  <Flex justify="between" align="start" gap="2">
                    <TrainerIdentity trainer={trainer} />
                    <IconButton variant="ghost" color={saved ? 'red' : 'gray'} aria-pressed={saved}
                      aria-label={`Save ${trainer.name}`} onClick={() => toggleFavorite(trainer.id)}>
                      {saved ? <HeartFilledIcon width="20" height="20" /> : <HeartIcon width="20" height="20" />}
                    </IconButton>
                  </Flex>
                  <TrainerTags trainer={trainer} compact />
                  {trainer.bio && <Text as="p" size="2" color="gray" className="trainer-bio">{trainer.bio}</Text>}
                  <Flex direction="column" gap="3" mt="auto">
                    <TrainerPrice price={trainer.price} />
                    <Flex align="center" gap="2">
                      <CalendarIcon color="var(--accent-11)" aria-hidden="true" />
                      <Text size="2">{trainer.next ? `Next · ${sessionDate(trainer.next)}` : trainer.slots.length ? 'All openings conflict with your bookings' : 'No upcoming openings'}</Text>
                    </Flex>
                    <Button onClick={() => setActiveId(trainer.id)}>View profile</Button>
                  </Flex>
                </article>
              </Card>
            );
          })}
        </div>
      )}
      {selected && (
        <TrainerProfile trainer={selected} onClose={() => setActiveId(null)}
          onBooked={(booking) => setBookings((current) => [...current, booking])}
          onAvailabilityChange={(id, fresh) => setSlots((current) => [
            ...current.filter((slot) => slot.trainerId !== id), ...fresh,
          ])}
        />
      )}
    </section>
  );
};

export default FindTrainerPage;
