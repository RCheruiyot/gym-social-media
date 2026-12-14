import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChartIcon, CalendarIcon, ChevronRightIcon, ClipboardIcon, ClockIcon } from '@radix-ui/react-icons';
import { Button, Card, Flex, Heading, Tabs, Text } from '@radix-ui/themes';
import { fetchClientSessions } from '../api/trainerSessions';
import { useRole } from '../auth/RoleContext';
import DashboardCalendarPanel from '../components/DashboardCalendarPanel';

const sessionDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

const SessionList = ({ sessions, emptyMessage }) => (
  sessions.length ? (
    <ul className="dashboard-session-list">
      {sessions.map((session) => (
        <li key={session.id}>
          <Text as="p" weight="medium">{session.title} · {session.coachName}</Text>
          <Text as="p" color="gray" size="2">
            {sessionDate.format(new Date(session.start))}
            {session.location && ` · ${session.location}`}
          </Text>
          {session.description && <Text as="p" mt="2" size="2">{session.description}</Text>}
        </li>
      ))}
    </ul>
  ) : <Text as="p" mt="3" color="gray">{emptyMessage}</Text>
);

const ClientDashboardPage = () => {
  const { userId } = useRole();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    fetchClientSessions(userId)
      .then((rows) => {
        if (active) setBookings(rows.filter((row) => row.status !== 'Cancelled'));
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [userId, revision]);

  const refreshBookings = () => setRevision((current) => current + 1);
  const upcoming = bookings.filter((session) => Date.parse(session.end) > now)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const recent = bookings.filter((session) => Date.parse(session.end) <= now)
    .sort((a, b) => Date.parse(b.end) - Date.parse(a.end));
  const next = upcoming[0];
  const last30DaysCount = recent.filter((session) => Date.parse(session.end) >= now - 30 * 86400000).length;

  let bookingStatus;
  if (loading) {
    bookingStatus = <Text size="2" color="gray">Loading bookings…</Text>;
  } else if (failed) {
    bookingStatus = (
      <Flex align="center" gap="3" wrap="wrap">
        <Text size="2" color="red">Couldn’t load your bookings.</Text>
        <Button size="1" variant="soft" onClick={refreshBookings}>Retry</Button>
      </Flex>
    );
  }

  return (
    <section className="client-dashboard" aria-label="Client dashboard">
      <Flex align="center" justify="between" gap="3" wrap="wrap" mb="4" className="booking-summary">
        <Flex align="center" gap="3" aria-live="polite">
          <ClockIcon width="20" height="20" color="var(--accent-11)" aria-hidden="true" />
          <div>
            <Heading as="h1" size="3">
              {next && !bookingStatus && Date.parse(next.start) <= now ? 'In progress' : 'Next session'}
            </Heading>
            {bookingStatus || (
              <Text as="p" size="2" color="gray">
                {next
                  ? `${sessionDate.format(new Date(next.start))} · ${next.title} with ${next.coachName}`
                  : 'No upcoming bookings.'}
              </Text>
            )}
          </div>
        </Flex>
        <Button asChild variant="ghost" size="2">
          <Link to="/client/sessions">My sessions <ChevronRightIcon aria-hidden="true" /></Link>
        </Button>
      </Flex>

      <Tabs.Root defaultValue="sessions">
        <Tabs.List aria-label="Dashboard sections" className="client-tabs" mb="4">
          <Tabs.Trigger value="sessions"><CalendarIcon aria-hidden="true" /> Book sessions</Tabs.Trigger>
          <Tabs.Trigger value="plans"><ClipboardIcon aria-hidden="true" /> My plans</Tabs.Trigger>
          <Tabs.Trigger value="progress"><BarChartIcon aria-hidden="true" /> Progress</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="sessions">
          <DashboardCalendarPanel role="client" bookings={upcoming} now={now} onBooked={refreshBookings} />
        </Tabs.Content>
        <Tabs.Content value="plans">
          <Card size="3">
            <Heading size="5">Planned workouts</Heading>
            {bookingStatus || (
              <SessionList sessions={upcoming} emptyMessage="Your scheduled workouts and trainer notes will appear here when you book a session." />
            )}
          </Card>
        </Tabs.Content>
        <Tabs.Content value="progress">
          <Card size="3">
            <Heading size="5">Booking history</Heading>
            {bookingStatus || (
              <>
                <Text as="p" mt="2" color="gray">
                  {last30DaysCount} past {last30DaysCount === 1 ? 'session' : 'sessions'} in the last 30 days
                </Text>
                <SessionList sessions={recent.slice(0, 5)} emptyMessage="Your recent bookings will appear here after their scheduled end time." />
              </>
            )}
          </Card>
        </Tabs.Content>
      </Tabs.Root>
    </section>
  );
};

export default ClientDashboardPage;
