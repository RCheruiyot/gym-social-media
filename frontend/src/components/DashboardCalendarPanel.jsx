import React from 'react';
import { Card } from '@radix-ui/themes';
import SessionCalendar from './SessionCalendar';

const DashboardCalendarPanel = ({ role, now, onBooked, bookings }) => (
  <div className="dashboard-calendar-panel">
    <Card className="calendar-shell">
      <SessionCalendar
        role={role}
        now={now}
        bookings={bookings}
        onBooked={onBooked}
        variant="dashboard"
        showHeader={role === 'trainer'}
        showItemCount
        headerTitle="Schedule Manager"
        headerDescription="Create slots, edit titles and descriptions, and cancel sessions from one calendar."
      />
    </Card>
  </div>
);

export default DashboardCalendarPanel;
