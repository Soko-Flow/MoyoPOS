process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.SENTRY_DSN = "";
process.env.TRUST_PROXY = "0";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.DATABASE_URL = "";
process.env.RATE_LIMIT_MAX ??= "1000";
process.env.REDIS_URL = "";
process.env.R2_ACCOUNT_ID = "";
process.env.R2_ACCESS_KEY_ID = "";
process.env.R2_SECRET_ACCESS_KEY = "";
process.env.R2_BUCKET = "";
process.env.TURNSTILE_SECRET_KEY = "";
process.env.GEOCODER_URL = "";
process.env.PAWAPAY_API_TOKEN = "";
process.env.PAWAPAY_SIGNING_KEY_ID = "";
process.env.PAWAPAY_SIGNING_PRIVATE_KEY = "";
// Billing documents are off unless a test sets the seller.
process.env.BILLING_SELLER_NAME = "";
// Suites create several businesses per user; onboarding-db.test.js checks
// the real limit of one.
process.env.COMPANY_MAX_PER_USER = "100";
