<?php

declare(strict_types=1);

final class ScheduleConflict extends RuntimeException
{
  public readonly array $conflict;

  public function __construct(string $message, array $session)
  {
    parent::__construct($message);
    $this->conflict = ['startTime' => (int)$session['start_time'], 'endTime' => (int)$session['end_time']];
  }
}

final class SchedulingClass
{
  // Docker only runs init.sql on new volumes. Upgrade older booking tables on first use.
  private function ensureCancellationColumns(PDO $pdo): void
  {
    $columns = $pdo->query("SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = current_schema() AND (
        (table_name = 'client_sessions' AND column_name IN ('cancelled_at', 'cancellation_reason')) OR
        (table_name = 'trainer_sessions' AND column_name = 'cancellation_reason')
      )");
    if ((int)$columns->fetchColumn() !== 3) {
      $pdo->exec('ALTER TABLE client_sessions
                    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
                    ADD COLUMN IF NOT EXISTS cancellation_reason VARCHAR(500);
                  ALTER TABLE trainer_sessions ADD COLUMN IF NOT EXISTS cancellation_reason VARCHAR(500)');
    }
  }

  private function cancellationReason(mixed $value): ?string
  {
    if (!is_string($value) || !preg_match('/^.{0,500}$/usD', $value) || str_contains($value, "\0")) {
      throw new InvalidArgumentException('Enter a cancellation reason of up to 500 characters.');
    }
    $reason = trim($value);
    return $reason === '' ? null : $reason;
  }

  public function getAvailableTrainerSessions(PDO $pdo, ?int $trainerId = null): array
  {
    $this->ensureCancellationColumns($pdo);
    $sql = 'SELECT ts.id AS "sessionId", ts.start_time AS "startTime", ts.end_time AS "endTime",
                   ts.trainer_id AS "trainerId", trainer.username AS "trainerName", ts.title, ts.description, ts.location, ts.status,
                   ts.created_at AS "createdAt"
            FROM trainer_sessions ts
            LEFT JOIN users trainer ON trainer.id = ts.trainer_id
            LEFT JOIN client_sessions cs ON cs.session_id = ts.id AND cs.cancelled_at IS NULL
            WHERE cs.id IS NULL
              AND ts.status = \'active\'';

    if ($trainerId !== null) {
      $sql .= ' AND ts.trainer_id = :trainer_id';
      $sql .= ' ORDER BY ts.start_time ASC';
      $stmt = $pdo->prepare($sql);
      $stmt->execute([':trainer_id' => $trainerId]);
      return $stmt->fetchAll();
    }

    $sql .= ' ORDER BY ts.start_time ASC';
    $stmt = $pdo->query($sql);
    return $stmt->fetchAll();
  }

  public function getTrainerSessions(PDO $pdo, ?int $trainerId = null, bool $includeReasons = false): array
  {
    $private = $includeReasons && $trainerId !== null;
    if ($private) {
      $this->ensureCancellationColumns($pdo);
    }
    $reasonField = $private ? ', cancellation_reason AS "cancellationReason"' : '';
    $sql = 'SELECT id, start_time AS "startTime", end_time AS "endTime", trainer_id AS "trainerId",
                   title, description, location, status, created_at AS "createdAt"' . $reasonField . '
            FROM trainer_sessions';
    if ($trainerId !== null) {
      $sql .= ' WHERE trainer_id = :trainer_id';
    }
    $stmt = $pdo->prepare($sql . ' ORDER BY created_at DESC');
    $stmt->execute($trainerId === null ? [] : [':trainer_id' => $trainerId]);
    $sessions = $stmt->fetchAll();
    if (!$private) {
      return $sessions;
    }

    $notes = $pdo->prepare(
      'SELECT cs.session_id, u.username AS client, cs.cancellation_reason AS reason
       FROM client_sessions cs
       JOIN trainer_sessions ts ON ts.id = cs.session_id
       LEFT JOIN users u ON u.id = cs.client_id
       WHERE ts.trainer_id = :trainer_id AND cs.cancelled_at IS NOT NULL
         AND cs.cancellation_reason IS NOT NULL
       ORDER BY cs.cancelled_at DESC'
    );
    $notes->execute([':trainer_id' => $trainerId]);
    $bySession = $notes->fetchAll(PDO::FETCH_GROUP | PDO::FETCH_ASSOC);
    foreach ($sessions as $index => $session) {
      $sessions[$index]['clientCancellations'] = $bySession[$session['id']] ?? [];
    }
    return $sessions;
  }

  // Lock order for writes: target slot (when present), trainer, then client.
  // The transaction locks also cover empty schedules and concurrent writes to different slots.
  private function checkTrainerTime(PDO $pdo, int $trainerId, int $start, int $end, int $excludeId = 0, bool $booking = false): void
  {
    $pdo->prepare('SELECT pg_advisory_xact_lock(1, :id)')->execute([':id' => $trainerId]);
    // Older data may contain overlapping openings. Only an actual booking blocks another booking.
    $booked = $booking ? ' AND EXISTS (
      SELECT 1 FROM client_sessions cs WHERE cs.session_id = ts.id AND cs.cancelled_at IS NULL
    )' : '';
    $stmt = $pdo->prepare(
      "SELECT start_time, end_time FROM trainer_sessions ts
       WHERE trainer_id = :trainer AND status = 'active' AND id <> :exclude
         AND start_time < :end AND end_time > :start $booked
       ORDER BY start_time LIMIT 1"
    );
    $stmt->execute([':trainer' => $trainerId, ':exclude' => $excludeId, ':start' => $start, ':end' => $end]);
    if ($row = $stmt->fetch()) {
      throw new ScheduleConflict(
        $booking ? 'This trainer already has a booking.' : 'You already have a session at this time.',
        $row
      );
    }
  }

  private function checkClientTime(PDO $pdo, int $clientId, int $start, int $end, int $excludeId = 0): void
  {
    $pdo->prepare('SELECT pg_advisory_xact_lock(2, :id)')->execute([':id' => $clientId]);
    $stmt = $pdo->prepare(
      "SELECT ts.start_time, ts.end_time FROM client_sessions cs
       JOIN trainer_sessions ts ON ts.id = cs.session_id
       WHERE cs.client_id = :client AND cs.cancelled_at IS NULL AND ts.status = 'active'
         AND ts.id <> :exclude AND ts.start_time < :end AND ts.end_time > :start
       ORDER BY ts.start_time LIMIT 1"
    );
    $stmt->execute([':client' => $clientId, ':exclude' => $excludeId, ':start' => $start, ':end' => $end]);
    if ($row = $stmt->fetch()) {
      throw new ScheduleConflict(
        $excludeId ? 'The booked client has another session at this time.' : 'You already have a booking at this time.',
        $row
      );
    }
  }

  public function createTrainerSession(PDO $pdo, array $body): array
  {
    return $this->saveTrainerSession($pdo, null, $body);
  }

  public function updateTrainerSession(PDO $pdo, int $sessionId, array $body): array
  {
    return $this->saveTrainerSession($pdo, $sessionId, $body);
  }

  private function saveTrainerSession(PDO $pdo, ?int $sessionId, array $body): array
  {
    $start = (int)($body['startTime'] ?? 0);
    $end = (int)($body['endTime'] ?? 0);
    $trainerId = (int)($body['trainerId'] ?? 0);
    $title = trim((string)($body['title'] ?? ($sessionId === null ? 'Availability Hold' : '')));
    if ($sessionId === 0 || !$start || !$end || !$trainerId) {
      throw new InvalidArgumentException('A valid time range and trainer are required.');
    }
    if ($title === '') {
      throw new InvalidArgumentException('title is required');
    }
    if ($end <= $start) {
      throw new InvalidArgumentException('endTime must be greater than startTime');
    }
    if ($sessionId !== null) {
      $this->ensureCancellationColumns($pdo);
    }

    $pdo->beginTransaction();
    try {
      $params = [
        ':start' => $start, ':end' => $end, ':trainer' => $trainerId, ':title' => $title,
        ':description' => trim((string)($body['description'] ?? '')),
        ':location' => trim((string)($body['location'] ?? '')),
      ];
      if ($sessionId === null) {
        $params[':status'] = ($body['status'] ?? '') === 'cancelled' ? 'cancelled' : 'active';
        if ($params[':status'] === 'active') {
          $this->checkTrainerTime($pdo, $trainerId, $start, $end);
        }
        $sql = 'INSERT INTO trainer_sessions (start_time, end_time, trainer_id, title, description, location, status)
                VALUES (:start, :end, :trainer, :title, :description, :location, :status)';
      } else {
        $target = $pdo->prepare(
          "SELECT start_time, end_time FROM trainer_sessions
           WHERE id = :id AND trainer_id = :trainer AND status = 'active' FOR UPDATE"
        );
        $target->execute([':id' => $sessionId, ':trainer' => $trainerId]);
        $current = $target->fetch();
        if (!$current) {
          throw new InvalidArgumentException('This session is no longer available to edit.');
        }
        if ($start !== (int)$current['start_time'] || $end !== (int)$current['end_time']) {
          $this->checkTrainerTime($pdo, $trainerId, $start, $end, $sessionId);
          $booking = $pdo->prepare('SELECT client_id FROM client_sessions WHERE session_id = :id AND cancelled_at IS NULL');
          $booking->execute([':id' => $sessionId]);
          $clientId = $booking->fetchColumn();
          if ($clientId !== false) {
            $this->checkClientTime($pdo, (int)$clientId, $start, $end, $sessionId);
          }
        }
        $params[':id'] = $sessionId;
        $sql = 'UPDATE trainer_sessions SET start_time = :start, end_time = :end,
                  title = :title, description = :description, location = :location
                WHERE id = :id AND trainer_id = :trainer';
      }
      $stmt = $pdo->prepare($sql . ' RETURNING id, start_time AS "startTime", end_time AS "endTime",
        trainer_id AS "trainerId", title, description, location, status, created_at AS "createdAt"');
      $stmt->execute($params);
      $row = $stmt->fetch();
      $pdo->commit();
      return $row;
    } catch (Throwable $err) {
      if ($pdo->inTransaction()) {
        $pdo->rollBack();
      }
      throw $err;
    }
  }

  public function cancelTrainerSession(PDO $pdo, int $sessionId, int $trainerId, mixed $reason = ''): array
  {
    if ($sessionId === 0) {
      throw new InvalidArgumentException('sessionId is required');
    }

    $this->ensureCancellationColumns($pdo);
    $stmt = $pdo->prepare(
      <<<'SQL'
      UPDATE trainer_sessions
      SET cancellation_reason = CASE WHEN status = 'cancelled' THEN cancellation_reason ELSE :reason END,
          status = 'cancelled'
      WHERE id = :session_id AND trainer_id = :trainer_id AND start_time > :now
      RETURNING id, start_time AS "startTime", end_time AS "endTime", trainer_id AS "trainerId",
                title, description, location, status, created_at AS "createdAt", cancellation_reason AS "cancellationReason"
      SQL
    );
    $stmt->execute([
      ':session_id' => $sessionId,
      ':trainer_id' => $trainerId,
      ':now' => time(),
      ':reason' => $this->cancellationReason($reason),
    ]);

    $row = $stmt->fetch();
    if (!is_array($row)) {
      throw new InvalidArgumentException('This session is unavailable or has already started.');
    }

    return $row;
  }

  public function cancelClientBooking(PDO $pdo, int $bookingId, int $clientId, mixed $reason = ''): array
  {
    $this->ensureCancellationColumns($pdo);
    // Lock the slot before updating its booking, matching the order used when reserving it.
    $stmt = $pdo->prepare(
      <<<'SQL'
       WITH slot AS (
         SELECT cs.id FROM trainer_sessions ts
         JOIN client_sessions cs ON cs.session_id = ts.id
         WHERE cs.id = :booking_id AND cs.client_id = :client_id
           AND ts.status = 'active' AND ts.start_time > :now
         FOR UPDATE OF ts
       )
       UPDATE client_sessions
       SET cancellation_reason = CASE WHEN cancelled_at IS NULL THEN :reason ELSE cancellation_reason END,
           cancelled_at = COALESCE(cancelled_at, CURRENT_TIMESTAMP)
       WHERE id IN (SELECT id FROM slot)
       RETURNING id AS "bookingId", session_id AS "sessionId"
       SQL
    );
    $stmt->execute([
      ':booking_id' => $bookingId,
      ':reason' => $this->cancellationReason($reason),
      ':client_id' => $clientId,
      ':now' => time(),
    ]);
    $row = $stmt->fetch();
    if (!$row) {
      throw new InvalidArgumentException('This booking is unavailable or has already started. Refresh My Sessions to check its status.');
    }
    return $row;
  }

  public function getClientSessions(PDO $pdo, int $clientId, bool $includeReasons = false): array
  {
    $this->ensureCancellationColumns($pdo);
    $reasonField = $includeReasons ? ', ts.cancellation_reason AS "cancellationReason"' : '';
    $stmt = $pdo->prepare(
      'SELECT cs.id AS "bookingId", cs.session_id AS "sessionId", cs.client_id AS "clientId",
              ts.start_time AS "startTime", ts.end_time AS "endTime", ts.trainer_id AS "trainerId",
              trainer.username AS "trainerName", ts.title, ts.description, ts.location, ts.status,
              cs.created_at AS "createdAt"' . $reasonField . '
       FROM client_sessions cs
       INNER JOIN trainer_sessions ts ON ts.id = cs.session_id
       LEFT JOIN users trainer ON trainer.id = ts.trainer_id
       WHERE cs.client_id = :client_id AND cs.cancelled_at IS NULL
       ORDER BY ts.start_time ASC'
    );
    $stmt->execute([':client_id' => $clientId]);

    return $stmt->fetchAll();
  }

  public function createClientSessionBooking(PDO $pdo, array $body): array
  {
    $this->ensureCancellationColumns($pdo);
    $sessionId = isset($body['sessionId']) ? (int)$body['sessionId'] : 0;
    $clientId = isset($body['clientId']) ? (int)$body['clientId'] : 0;

    if ($sessionId === 0 || $clientId === 0) {
      throw new InvalidArgumentException('sessionId and clientId are required');
    }

    $pdo->beginTransaction();

    try {
      $sessionStmt = $pdo->prepare(
        'SELECT id, start_time AS "startTime", end_time AS "endTime", trainer_id AS "trainerId"
                , title, description, location, status
         FROM trainer_sessions
         WHERE id = :session_id
         FOR UPDATE'
      );
      $sessionStmt->execute([':session_id' => $sessionId]);
      $session = $sessionStmt->fetch();

      if (!is_array($session)) {
        throw new InvalidArgumentException('Trainer session not found');
      }
      if (($session['status'] ?? '') !== 'active' || (int)$session['startTime'] <= time()) {
        throw new InvalidArgumentException('This session is not available for booking');
      }

      foreach (['trainerId', 'startTime', 'endTime'] as $field) {
        if (isset($body[$field]) && (int)$body[$field] !== (int)$session[$field]) {
          throw new InvalidArgumentException('The session changed. Refresh the schedule and choose a time again.');
        }
      }

      $existingStmt = $pdo->prepare(
        'SELECT id FROM client_sessions WHERE session_id = :session_id AND cancelled_at IS NULL FOR UPDATE'
      );
      $existingStmt->execute([':session_id' => $sessionId]);

      if ($existingStmt->fetch()) {
        throw new ScheduleConflict('This session has already been booked.', [
          'start_time' => $session['startTime'], 'end_time' => $session['endTime'],
        ]);
      }

      $start = (int)$session['startTime'];
      $end = (int)$session['endTime'];
      $this->checkTrainerTime($pdo, (int)$session['trainerId'], $start, $end, $sessionId, true);
      $this->checkClientTime($pdo, $clientId, $start, $end);

      $insertStmt = $pdo->prepare(
        'INSERT INTO client_sessions (session_id, client_id)
         VALUES (:session_id, :client_id)
         RETURNING id AS "bookingId", session_id AS "sessionId", client_id AS "clientId", created_at AS "createdAt"'
      );
      $insertStmt->execute([
        ':session_id' => $sessionId,
        ':client_id' => $clientId,
      ]);

      $booking = $insertStmt->fetch();
      $pdo->commit();

      return array_merge(is_array($booking) ? $booking : [], $session);
    } catch (Throwable $err) {
      if ($pdo->inTransaction()) {
        $pdo->rollBack();
      }
      throw $err;
    }
  }
}
