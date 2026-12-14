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
  echo "Scheduling conflict tests passed.\n";
} finally {
  $db->exec("DROP SCHEMA $schema CASCADE");
}
