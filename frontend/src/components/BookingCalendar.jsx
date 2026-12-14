import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { conflictTime } from '../api/scheduleConflicts';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { Badge, Button, Flex, Heading, IconButton, SegmentedControl, Select, Text } from '@radix-ui/themes';

const views = { dayGridMonth: 'month', timeGridWeek: 'week', timeGridDay: 'day' };
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

function getDisplayHours(sessions) {
  let firstHour = 6;
  let lastHour = 22;
  for (const session of sessions) {
    const start = new Date(session.start);
    const end = new Date(session.end);
    if (start.toDateString() !== end.toDateString()) {
      return { slotMinTime: '00:00', slotMaxTime: '24:00' };
    }
    firstHour = Math.min(firstHour, start.getHours());
    lastHour = Math.max(lastHour, end.getHours() + (end.getMinutes() || end.getSeconds() ? 1 : 0));
  }
  return { slotMinTime: `${firstHour}:00`, slotMaxTime: `${lastHour}:00` };
}

const BookingCalendar = ({ events, now, loading, loadError, onRetry, onSelect }) => {
  const calendar = useRef(null);
  const [range, setRange] = useState(null);
  const [trainer, setTrainer] = useState('all');
  const available = events.filter((event) => Date.parse(event.start) > now);
  const trainers = new Map(available.map((event) => [String(event.trainerId), event.coachName]));
  const selected = trainers.has(trainer) ? trainer : 'all';
  const visible = available.filter((event) =>
    range && Date.parse(event.start) < range.end && Date.parse(event.end) > range.start &&
    (selected === 'all' || String(event.trainerId) === selected)
  );
  const conflicts = visible.filter((event) => event.conflict).length;
  const period = views[range?.type] || 'month';
  const ready = range && !loading && !loadError;
  const periodLabel = period === 'day' ? 'on this day' : `this ${period}`;
  const nextPeriod = () => calendar.current.getApi().next();

  return (
    <div className="booking-calendar">
      <Flex align="center" justify="between" wrap="wrap" gap="3" mb="4">
        <div>
          <Flex align="center" gap="2" wrap="wrap">
            <Heading size="5">Booking calendar</Heading>
            {ready && visible.length > 0 && (
              <Badge size="2">Available sessions · {visible.length - conflicts}</Badge>
            )}
            {ready && conflicts > 0 && <Badge color="amber">Time conflicts · {conflicts}</Badge>}
          </Flex>
          <Text as="p" color="gray" size="2" mt="1">Times shown in {timeZone.replaceAll('_', ' ')}</Text>
        </div>
        {trainers.size > 1 && (
          <Select.Root value={selected} onValueChange={setTrainer}>
            <Select.Trigger aria-label="Filter by trainer" />
            <Select.Content>
              <Select.Item value="all">All trainers</Select.Item>
              {Array.from(trainers, ([id, name]) => (
                <Select.Item value={id} key={id}>{name}</Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        )}
      </Flex>

      <div className="booking-toolbar">
        <Flex gap="2" align="center">
          <IconButton variant="soft" color="gray" aria-label={`Previous ${period}`} onClick={() => calendar.current.getApi().prev()}>
            <ChevronLeftIcon />
          </IconButton>
          <IconButton variant="soft" color="gray" aria-label={`Next ${period}`} onClick={nextPeriod}>
            <ChevronRightIcon />
          </IconButton>
          <Button variant="soft" onClick={() => calendar.current.getApi().today()}>Today</Button>
        </Flex>
        <Heading as="h3" size="4" align="center" aria-live="polite">{range?.title}</Heading>
        <SegmentedControl.Root
          aria-label="Calendar view"
          value={range?.type || 'dayGridMonth'}
          onValueChange={(view) => calendar.current.getApi().changeView(view)}
        >
          <SegmentedControl.Item value="dayGridMonth">Month</SegmentedControl.Item>
          <SegmentedControl.Item value="timeGridWeek">Week</SegmentedControl.Item>
          <SegmentedControl.Item value="timeGridDay">Day</SegmentedControl.Item>
        </SegmentedControl.Root>
      </div>

      {loading && <Text as="p" role="status" color="gray">Loading available sessions…</Text>}
      {loadError && (
        <Flex align="center" gap="3" role="alert">
          <Text color="red">Couldn’t load available sessions.</Text>
          <Button variant="soft" onClick={onRetry}>Retry</Button>
        </Flex>
      )}
      {ready && visible.length === 0 && (
        <Flex direction="column" align="center" gap="3" className="booking-empty">
          <CalendarIcon width="26" height="26" color="var(--accent-11)" aria-hidden="true" />
          <Text weight="medium" align="center" role="status">
            No available sessions {selected !== 'all' && `with ${trainers.get(selected)} `}{periodLabel}
          </Text>
          <Flex align="center" justify="center" gap="2" wrap="wrap">
            {selected !== 'all' ? (
              <Button variant="soft" onClick={() => setTrainer('all')}>Show all trainers</Button>
            ) : (
              <Button asChild variant="soft"><Link to="/client/find-trainer">Find a trainer</Link></Button>
            )}
            <Button onClick={nextPeriod}>View next {period} <ChevronRightIcon /></Button>
          </Flex>
        </Flex>
      )}

      <div className="booking-grid" aria-hidden={!ready || !visible.length}>
        <FullCalendar
          ref={calendar}
          plugins={[dayGridPlugin, timeGridPlugin]}
          initialView="dayGridMonth"
          headerToolbar={false}
          datesSet={({ view }) => setRange({
            type: view.type, title: view.title,
            start: view.currentStart.getTime(), end: view.currentEnd.getTime(),
          })}
          showNonCurrentDates={false}
          allDaySlot={false}
          {...getDisplayHours(visible)}
          height="auto"
          nowIndicator
          events={visible}
          displayEventEnd={false}
          eventTimeFormat={{ hour: 'numeric', minute: '2-digit', omitZeroMinute: true, meridiem: 'short' }}
          eventInteractive
          eventClick={({ event }) => onSelect(event)}
          eventContent={({ event, timeText }) => {
            const { coachName, conflict } = event.extendedProps;
            const warning = conflict ? `Conflicts with your booking · ${conflictTime(conflict)}` : '';
            return (
              <div className="booking-event" title={warning || `${event.title} with ${coachName}`}>
                <strong>{conflict && <ExclamationTriangleIcon aria-hidden="true" />} {timeText} · {event.title}</strong>
                <div>{conflict ? 'Time conflict' : coachName}</div>
              </div>
            );
          }}
        />
      </div>
    </div>
  );
};

export default BookingCalendar;
