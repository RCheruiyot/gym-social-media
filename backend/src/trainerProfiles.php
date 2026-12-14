<?php

declare(strict_types=1);

final class TrainerProfiles
{
  // Existing Docker volumes only run init.sql when the database is first created.
  public static function ensureSchema(PDO $pdo): void
  {
    if ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql') {
      $ready = $pdo->query("SELECT to_regclass('trainer_profiles'), to_regclass('trainer_reviews')")
        ->fetch(PDO::FETCH_NUM);
      if ($ready[0] && $ready[1]) {
        return;
      }
    }
    $pdo->exec(file_get_contents(__DIR__ . '/../sql/trainer_profiles.sql'));
  }

  public static function list(PDO $pdo, ?int $id = null): array
  {
    self::ensureSchema($pdo);
    $sql = 'SELECT u.id, u.username AS name, p.bio, p.specialties, p.certifications,
                   p.experience, p.format, p.price, p.photo, r.rating, r.review_count AS "reviewCount"
            FROM users u
            LEFT JOIN trainer_profiles p ON p.trainer_id = u.id
            LEFT JOIN (
              SELECT ts.trainer_id, AVG(tr.rating) AS rating, COUNT(*) AS review_count
              FROM trainer_reviews tr
              JOIN client_sessions cs ON cs.id = tr.booking_id
              JOIN trainer_sessions ts ON ts.id = cs.session_id
              GROUP BY ts.trainer_id
            ) r ON r.trainer_id = u.id
            WHERE u.role = \'trainer\'';
    if ($id !== null) {
      $sql .= ' AND u.id = :id';
    }
    $stmt = $pdo->prepare($sql . ' ORDER BY LOWER(u.username), u.id');
    $stmt->execute($id === null ? [] : [':id' => $id]);
    return $stmt->fetchAll();
  }

  public static function update(PDO $pdo, int $id, array $body): void
  {
    $stmt = $pdo->prepare("SELECT password_hash FROM users WHERE role = 'trainer' AND id = :id");
    $stmt->execute([':id' => $id]);
    $hash = $stmt->fetchColumn();
    if (!$hash || !password_verify((string)($body['password'] ?? ''), $hash)) {
      throw new InvalidArgumentException('Check your current password and try again.');
    }

    self::ensureSchema($pdo);
    self::save($pdo, $id, $body['profile'] ?? []);
  }

  public static function save(PDO $pdo, int $id, array $profile): void
  {
    $fields = ['trainer_id' => $id];
    foreach (['bio' => 1500, 'certifications' => 500, 'specialties' => 250] as $key => $limit) {
      $fields[$key] = trim((string)($profile[$key] ?? ''));
      if (strlen($fields[$key]) > 4 * $limit) {
        throw new InvalidArgumentException('Please shorten your profile details.');
      }
    }

    $fields['format'] = $profile['format'] ?? '';
    if (!in_array($fields['format'], ['', 'Virtual', 'In person', 'Hybrid'], true)) {
      throw new InvalidArgumentException('Choose a training format.');
    }
    $price = (string)($profile['price'] ?? '');
    $experience = (string)($profile['experience'] ?? '');
    if ($price !== '' && !preg_match('/^\d{1,6}(\.\d{1,2})?$/D', $price)) {
      throw new InvalidArgumentException('Enter a valid price per session.');
    }
    if ($experience !== '' && !preg_match('/^\d{1,2}$/D', $experience)) {
      throw new InvalidArgumentException('Enter your experience in whole years.');
    }
    $fields['price'] = $price === '' ? null : $price;
    $fields['experience'] = $experience === '' ? null : $experience;

    $photo = (string)($profile['photo'] ?? '');
    if ($photo !== '') {
      $prefix = 'data:image/jpeg;base64,';
      $valid = strlen($photo) <= 250000 && str_starts_with($photo, $prefix);
      $bytes = $valid ? base64_decode(substr($photo, strlen($prefix)), true) : false;
      $image = $bytes ? @getimagesizefromstring($bytes) : false;
      if (!$image || $image[2] !== IMAGETYPE_JPEG || max($image[0], $image[1]) > 512) {
        throw new InvalidArgumentException('Choose a different profile photo.');
      }
    }
    $fields['photo'] = $photo;

    $stmt = $pdo->prepare(
      'INSERT INTO trainer_profiles (trainer_id, bio, certifications, specialties, format, price, experience, photo)
       VALUES (:trainer_id, :bio, :certifications, :specialties, :format, :price, :experience, :photo)
       ON CONFLICT (trainer_id) DO UPDATE SET bio = excluded.bio, certifications = excluded.certifications,
         specialties = excluded.specialties, format = excluded.format, price = excluded.price,
         experience = excluded.experience, photo = excluded.photo'
    );
    $stmt->execute($fields);
  }
}
