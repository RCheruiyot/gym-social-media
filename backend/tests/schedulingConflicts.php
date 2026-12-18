<?php
declare(strict_types=1);

// Run with docker compose exec backend php tests/schedulingConflicts.php
require_once __DIR__ . '/../src/schedulingClass.php';

function expectConflict(callable $action, int $start, int $end): void
{
  try {
    $action();
  } catch (ScheduleConflict $err) {
    if ($err->conflict !== ['startTime' => $start, 'endTime' => $end]) {
      throw new RuntimeException('Incorrect conflict time');
    }
    return;
  }
  throw new RuntimeException('Expected a scheduling conflict');
}

$config = parse_url(getenv('DATABASE_URL'));
$dsn = sprintf('pgsql:host=%s;port=%d;dbname=%s', $config['host'], $config['port'] ?? 5432, ltrim($config['path'], '/'));
$db = new PDO($dsn, $config['user'], $config['pass'], [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$schema = 'test_schedule_' . bin2hex(random_bytes(8));
$db->exec("CREATE SCHEMA $schema");
try {
  $db->exec("SET search_path TO $schema");
  $db->exec(file_get_contents(__DIR__ . '/../sql/init.sql'));
  $api = new SchedulingClass();
  $base = time() + 86400;
  $slot = fn(int $trainer, int $start, int $end) => [
    'trainerId' => $trainer, 'startTime' => $base + $start, 'endTime' => $base + $end, 'title' => 'Test',
  ];
  $create = fn(int $trainer, int $start, int $end) => $api->createTrainerSession($db, $slot($trainer, $start, $end))['id'];
  $book = fn(int $sessionId, int $clientId) => $api->createClientSessionBooking($db, compact('sessionId', 'clientId'))['bookingId'];
  $move = fn(int $id, int $start, int $end) => $api->updateTrainerSession($db, $id, $slot(1, $start, $end));

  $first = $create(1, 0, 3600);
  foreach ([[-60, 1], [0, 3600], [1, 3599], [-60, 3660], [3599, 4000]] as [$start, $end]) {
    expectConflict(fn() => $create(1, $start, $end), $base, $base + 3600);
  }
  $second = $create(1, 3600, 7200);
  $other = $create(2, 1800, 5400);
  $book($first, 3);
  expectConflict(fn() => $book($first, 4), $base, $base + 3600);
  expectConflict(fn() => $book($other, 3), $base, $base + 3600);
  expectConflict(fn() => $move($first, 0, 3601), $base + 3600, $base + 7200);
  expectConflict(fn() => $move($second, 3599, 7200), $base, $base + 3600);
  $move($first, 0, 3000);
  $later = $create(2, 7200, 10800);
  $clientBooking = $book($later, 3);
  expectConflict(fn() => $move($first, 7200, 9000), $base + 7200, $base + 10800);
  if ($api->getClientSessions($db, 3)[0]['startTime'] !== $base) {
    throw new RuntimeException('Rejected move changed the original booking');
  }
  $api->cancelClientBooking($db, $clientBooking, 3);
  $move($first, 7200, 9000);
  $book($later, 4);
  $api->cancelTrainerSession($db, $first, 1);
  $replacement = $create(1, 7200, 9000);
  $book($replacement, 3);
  $book($second, 3);

  // Simulate an existing installation and verify the automatic upgrade preserves slots.
  $db->exec('ALTER TABLE trainer_sessions DROP COLUMN equipment');
  $reserve = fn(int $trainer, int $start, string $room, string $items = '') =>
    $api->createTrainerSession($db, $slot($trainer, $start, $start + 3600) + [
      'location' => $room, 'equipment' => $items,
    ]);
  $start = $base + 14400;
  $end = $start + 3600;
  $a = $reserve(5, 14400, '  East   Studio ', 'Rack 1, Bike 2');
  $b = $reserve(6, 14400, 'West Studio', 'Rack 2');
  expectConflict(fn() => $reserve(7, 15000, 'east studio'), $start, $end);
  expectConflict(fn() => $reserve(7, 15000, 'South Studio', 'Bike 1, RACK   1'), $start, $end);
  // Metadata-only edits must check changed resources, and must never conflict with themselves.
  $edit = fn(array $fields) => $api->updateTrainerSession($db, $b['id'], $slot(6, 14400, 18000) + $fields);
  expectConflict(fn() => $edit(['location' => 'East Studio']), $start, $end);
  expectConflict(fn() => $edit(['equipment' => 'Bike 2']), $start, $end);
  $saved = $edit(['description' => 'New description']);
  if ($saved['location'] !== 'West Studio' || $saved['equipment'] !== 'Rack 2') {
    throw new RuntimeException('Editing details lost the resource assignments');
  }
  $edit(['location' => 'South Studio', 'equipment' => 'Bench 3']);
  $reserve(18, 14400, 'West Studio', 'Rack 2');
  expectConflict(fn() => $reserve(19, 14400, 'South Studio'), $start, $end);
  expectConflict(fn() => $reserve(19, 14400, 'North Studio', 'bench 3'), $start, $end);
  $laterSlot = $reserve(8, 18000, 'East Studio', 'Rack 1');
  expectConflict(fn() => $api->updateTrainerSession($db, $laterSlot['id'], $slot(8, 17999, 21600)), $start, $end);
  expectConflict(fn() => $api->updateTrainerSession($db, $a['id'], $slot(5, 14400, 18001)), $end, $end + 3600);
  $reserve(9, 14400, 'Video call');
  $reserve(10, 14400, ' video CALL ');
  $reserve(11, 14400, '');
  $reserve(12, 14400, '');
  $reservation = $book($a['id'], 13);
  if ($api->getClientSessions($db, 13)[0]['equipment'] !== 'Rack 1, Bike 2') {
    throw new RuntimeException('Missing equipment in the client schedule');
  }
  $api->cancelClientBooking($db, $reservation, 13);
  expectConflict(fn() => $reserve(7, 14400, 'East Studio'), $start, $end);
  $api->cancelTrainerSession($db, $a['id'], 5);
  $reserve(7, 14400, 'East Studio', 'Rack 1, Bike 2');

  // Legacy overlapping openings must not turn into two bookings for one room.
  $db->exec("INSERT INTO trainer_sessions (trainer_id, location, start_time, end_time)
             VALUES (14, 'Legacy', $start, $end), (15, 'legacy', $start, $end)");
  $legacyA = $api->getTrainerSessions($db, 14)[0];
  $legacyB = $api->getTrainerSessions($db, 15)[0];
  $book($legacyA['id'], 16);
  expectConflict(fn() => $book($legacyB['id'], 17), $start, $end);
  echo "Scheduling conflict tests passed.\n";
} finally {
  $db->exec("DROP SCHEMA $schema CASCADE");
}
