<?php

declare(strict_types=1);

require_once __DIR__ . '/trainerProfiles.php';

final class SignupClass
{
  private function cancellationKey(int $userId, string $role, string $passwordHash): string
  {
    return hash_hmac('sha256', "cancel:{$role}:{$userId}", $passwordHash);
  }

  public function verifyCancellation(PDO $pdo, string $role, array $body): int
  {
    $userId = (int)($body['userId'] ?? 0);
    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id AND role = :role');
    $stmt->execute([':id' => $userId, ':role' => $role]);
    $hash = $stmt->fetchColumn();
    if (!$hash || !hash_equals($this->cancellationKey($userId, $role, $hash), (string)($body['cancellationKey'] ?? ''))) {
      // Accounts already signed in when this feature shipped have no cancellation key.
      if (!$hash || !password_verify((string)($body['password'] ?? ''), $hash)) {
        throw new InvalidArgumentException('Check your password or log in again to confirm cancellation.');
      }
    }
    return $userId;
  }

  public function signup(PDO $pdo, array $body): array
  {
    $username = isset($body['username']) ? trim((string)$body['username']) : '';
    $email = isset($body['email']) ? trim(strtolower((string)$body['email'])) : '';
    $password = isset($body['password']) ? (string)$body['password'] : '';
    $role = isset($body['role']) ? trim((string)$body['role']) : '';

    if ($username === '' || $email === '' || $password === '' || $role === '') {
      throw new InvalidArgumentException('username, email, password, and role are required');
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
      throw new InvalidArgumentException('email must be valid');
    }
    if ($role !== 'client' && $role !== 'trainer') {
      throw new InvalidArgumentException('role must be client or trainer');
    }
    if (strlen($password) < 8) {
      throw new InvalidArgumentException('password must be at least 8 characters');
    }

    $existingStmt = $pdo->prepare(
      'SELECT id FROM users WHERE email = :email OR username = :username LIMIT 1'
    );
    $existingStmt->execute([
      ':email' => $email,
      ':username' => $username,
    ]);

    if ($existingStmt->fetch()) {
      throw new InvalidArgumentException('An account with that email or username already exists');
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);

    if ($role === 'trainer') {
      TrainerProfiles::ensureSchema($pdo);
    }

    $pdo->beginTransaction();
    try {
      $stmt = $pdo->prepare(
        'INSERT INTO users (username, email, password_hash, role)
         VALUES (:username, :email, :password_hash, :role)
         RETURNING id, username, email, role, created_at AS "createdAt"'
      );
      $stmt->execute([
        ':username' => $username,
        ':email' => $email,
        ':password_hash' => $passwordHash,
        ':role' => $role,
      ]);

      $row = $stmt->fetch();
      $stmt->closeCursor();
      if ($role === 'trainer') {
        TrainerProfiles::save($pdo, (int)$row['id'], $body['profile'] ?? []);
      }
      $row['cancellationKey'] = $this->cancellationKey((int)$row['id'], $role, $passwordHash);
      $pdo->commit();
      return $row;
    } catch (Throwable $error) {
      $pdo->rollBack();
      throw $error;
    }
  }

  public function login(PDO $pdo, array $body): array
  {
    $email = isset($body['email']) ? trim(strtolower((string)$body['email'])) : '';
    $password = isset($body['password']) ? (string)$body['password'] : '';

    if ($email === '' || $password === '') {
      throw new InvalidArgumentException('email and password are required');
    }

    $stmt = $pdo->prepare(
      'SELECT id, username, email, password_hash, role, created_at AS "createdAt"
       FROM users
       WHERE email = :email
       LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $row = $stmt->fetch();

    if (!is_array($row) || !password_verify($password, (string)($row['password_hash'] ?? ''))) {
      throw new InvalidArgumentException('Invalid email or password');
    }

    return [
      'id' => $row['id'],
      'username' => $row['username'],
      'email' => $row['email'],
      'role' => $row['role'],
      'createdAt' => $row['createdAt'],
      'cancellationKey' => $this->cancellationKey((int)$row['id'], $row['role'], $row['password_hash']),
    ];
  }
}
