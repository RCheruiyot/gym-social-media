import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRightIcon, CalendarIcon, ClockIcon, MagnifyingGlassIcon, Pencil2Icon, PersonIcon,
} from '@radix-ui/react-icons';
import { Button, Card, Flex, Grid, Heading, Tabs, Text } from '@radix-ui/themes';
import trainingPhoto from '../assets/fitmarket-training.webp';

const features = {
  clients: [
    { icon: MagnifyingGlassIcon, title: 'Find your trainer', detail: 'Filter by specialty and compare training styles, session formats, and prices.' },
    { icon: ClockIcon, title: 'Book a session', detail: 'Choose an open time on the booking calendar and reserve your spot.' },
    { icon: CalendarIcon, title: 'See your training week', detail: 'Open My Sessions to see when you’re training and check the details before you go.' },
  ],
  trainers: [
    { icon: CalendarIcon, title: 'Set your availability', detail: 'Select a time on your calendar, add a location, and publish a session for clients to book.' },
    { icon: PersonIcon, title: 'See who’s booked', detail: 'Review client bookings alongside your open sessions in the schedule manager.' },
    { icon: Pencil2Icon, title: 'Adjust your schedule', detail: 'Move a session, update its details, or cancel it when your availability changes.' },
  ],
};

const LandingPage = ({ startDemo }) => (
  <div className="landing-shell">
    <Flex asChild align="center" justify="between" gap="2" className="landing-topbar">
      <header>
        <Text asChild size={{ initial: '5', xs: '6' }} weight="bold">
          <Link className="brand-link" to="/">FitMarket</Link>
        </Text>
        <Flex align="center" gap="2">
          <Button asChild variant="soft">
            <Link to="/login">Log in</Link>
          </Button>
          <Button onClick={startDemo}>
            Try demo <ArrowRightIcon aria-hidden="true" />
          </Button>
        </Flex>
      </header>
    </Flex>

    <main>
      <section className="landing-hero" aria-labelledby="landing-title">
        <Flex direction="column" align="start" justify="center" gap="5" className="landing-hero-copy">
          <Heading as="h1" id="landing-title" className="landing-title">
            Personal training,<br /><span>on your schedule.</span>
          </Heading>
          <Text as="p" size="4" className="landing-intro">
            Find a coach and book your next workout. Here to coach? Set your hours and manage client sessions in one calendar.
          </Text>
          <Button asChild size="3">
            <Link to="/signup">Create an account <ArrowRightIcon aria-hidden="true" /></Link>
          </Button>
        </Flex>
        <img
          className="landing-hero-image"
          src={trainingPhoto}
          alt="A trainer coaches a client as he stretches a blue resistance band."
          width="1448"
          height="1086"
        />
      </section>

      <section className="landing-features" aria-labelledby="landing-features-title">
        <Tabs.Root defaultValue="clients">
          <Flex align="center" justify="between" wrap="wrap" gap="4" mb="5">
            <Heading as="h2" id="landing-features-title" size="7">How FitMarket works</Heading>
            <Tabs.List aria-label="Explore features by role">
              <Tabs.Trigger value="clients">For clients</Tabs.Trigger>
              <Tabs.Trigger value="trainers">For trainers</Tabs.Trigger>
            </Tabs.List>
          </Flex>
          {Object.entries(features).map(([audience, cards]) => (
            <Tabs.Content key={audience} value={audience}>
              <Grid columns={{ initial: '1', sm: '3' }} gap="4">
                {cards.map(({ icon: Icon, title, detail }) => (
                  <Card asChild size="3" key={title}>
                    <article>
                      <Flex direction="column" align="start" gap="3">
                        <Flex align="center" justify="center" className="landing-feature-icon">
                          <Icon width="20" height="20" aria-hidden="true" />
                        </Flex>
                        <Heading as="h3" size="4">{title}</Heading>
                        <Text as="p" size="3" color="gray">{detail}</Text>
                      </Flex>
                    </article>
                  </Card>
                ))}
              </Grid>
            </Tabs.Content>
          ))}
        </Tabs.Root>
      </section>
    </main>
  </div>
);

export default LandingPage;
