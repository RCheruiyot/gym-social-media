CREATE TABLE IF NOT EXISTS trainer_profiles (
  trainer_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bio TEXT NOT NULL DEFAULT '',
  specialties TEXT NOT NULL DEFAULT '',
  certifications TEXT NOT NULL DEFAULT '',
  experience INTEGER CHECK (experience >= 0),
  format TEXT NOT NULL DEFAULT '',
  price NUMERIC(8,2) CHECK (price >= 0),
  photo TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS trainer_reviews (
  booking_id INTEGER PRIMARY KEY REFERENCES client_sessions(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5)
);
