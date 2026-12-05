const env = require("../config/env");

const DAY = 24 * 60 * 60;

const QUEUES = {
  email: {
    name: "email",
    concurrency: 5,
    jobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: { age: DAY, count: 1000 },
      removeOnFail: { age: 7 * DAY },
    },
  },
  reports: {
    name: "reports",
    concurrency: 2,
    jobOptions: {
      attempts: 2,
      backoff: { type: "fixed", delay: 5000 },
      removeOnComplete: { age: DAY, count: 500 },
      removeOnFail: { age: 7 * DAY },
    },
  },
  maintenance: {
    name: "maintenance",
    concurrency: 1,
    jobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 10_000 },
      removeOnComplete: { age: DAY, count: 100 },
      removeOnFail: { age: 7 * DAY },
    },
  },
  marketing: {
    name: "marketing",
    concurrency: 5,
    limiter: { max: env.MARKETING_SEND_RATE, duration: 1000 },
    jobOptions: {
      attempts: 6,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { age: DAY, count: 5000 },
      removeOnFail: { age: 7 * DAY },
    },
  },
  notifications: {
    name: "notifications",
    concurrency: 2,
    jobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { age: DAY, count: 500 },
      removeOnFail: { age: 7 * DAY },
    },
  },
  payments: {
    name: "payments",
    concurrency: 2,
    jobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 10_000 },
      removeOnComplete: { age: DAY, count: 1000 },
      removeOnFail: { age: 7 * DAY },
    },
  },
};

module.exports = { QUEUES };
