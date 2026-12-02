process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.SENTRY_DSN = "";
process.env.TRUST_PROXY = "0";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.RATE_LIMIT_MAX ??= "1000";
process.env.REDIS_URL = "";
