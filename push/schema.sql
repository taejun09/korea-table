CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  endpoint_hash TEXT NOT NULL UNIQUE,
  subscription TEXT NOT NULL,
  time TEXT NOT NULL,
  weekdays INTEGER NOT NULL,
  next_at INTEGER NOT NULL,
  revision TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_test_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS subscriptions_due ON subscriptions(next_at);
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL,
  revision TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  lease_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS deliveries_cleanup ON deliveries(created_at);
CREATE INDEX IF NOT EXISTS deliveries_subscription ON deliveries(subscription_id);
