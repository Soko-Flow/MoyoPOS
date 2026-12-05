const PENDING = Object.freeze([
  "CREATED",
  "ACCEPTED",
  "ENQUEUED",
  "PROCESSING",
  "IN_RECONCILIATION",
]);
const FINAL = Object.freeze(["COMPLETED", "FAILED", "REJECTED"]);
const ALL = Object.freeze([...PENDING, ...FINAL]);
const KINDS = Object.freeze(["DEPOSIT", "PAYOUT", "REFUND"]);

const RANK = Object.freeze({
  CREATED: 0,
  ACCEPTED: 1,
  ENQUEUED: 2,
  PROCESSING: 3,
  IN_RECONCILIATION: 4,
  COMPLETED: 9,
  FAILED: 9,
  REJECTED: 9,
});

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_DELAYS_SECONDS = Object.freeze([30, 60, 120, 300, 600, 1800, 3600]);
const NOT_RECEIVED_AFTER_MS = 10 * 60 * 1000;

const isFinal = (status) => FINAL.includes(status);

function transition(from, to) {
  if (!Object.hasOwn(RANK, to) || to === "CREATED") return "ignore";
  if (from === to) return "same";
  if (isFinal(from)) return isFinal(to) ? "conflict" : "ignore";
  return RANK[to] > RANK[from] ? "apply" : "ignore";
}

function nextCheckAt(checkCount, since, now = new Date()) {
  const age = now.getTime() - new Date(since).getTime();
  const seconds =
    age > 7 * DAY_MS
      ? 86_400
      : CHECK_DELAYS_SECONDS[
          Math.min(checkCount, CHECK_DELAYS_SECONDS.length - 1)
        ];
  return new Date(now.getTime() + seconds * 1000);
}

module.exports = {
  PENDING,
  FINAL,
  ALL,
  KINDS,
  NOT_RECEIVED_AFTER_MS,
  isFinal,
  transition,
  nextCheckAt,
};
