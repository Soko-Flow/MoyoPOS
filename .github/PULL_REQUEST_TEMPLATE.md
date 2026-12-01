## Summary

<!-- What does this PR do and why? Link the issue. -->

Closes #

## Type of change

- [ ] Feature
- [ ] Bug fix
- [ ] Refactor / chore
- [ ] Docs
- [ ] CI / tooling

## Area

- [ ] Auth, users and roles
- [ ] Sales and cash sessions
- [ ] Payments
- [ ] Catalog / stock / suppliers
- [ ] Orders and kitchen
- [ ] Customers and loyalty
- [ ] Reports
- [ ] Hotel / reservations
- [ ] Offline sync
- [ ] Subscription / billing
- [ ] Platform admin

## How was it tested?

<!-- Commands run, screenshots, manual steps. -->

## Checklist

- [ ] PR targets `dev` (only the release PR `dev` -> `main` targets `main`)
- [ ] CI is green and CodeRabbit comments are resolved
- [ ] Tests added or updated
- [ ] Permissions checked: each role only sees and does what it should
- [ ] Sensitive actions (refunds, price or stock changes, role changes) write to the audit log
- [ ] Money values handled safely (no floating-point math, currency explicit)
- [ ] No secrets, tokens or personal data committed
- [ ] Docs updated if behavior changed
