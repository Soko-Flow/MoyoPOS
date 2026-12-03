# Contributing to MarketFlow

## Branch flow

```
feature/* , fix/* , chore/*  ->  PR  ->  dev  ->  PR  ->  main
```

- `main` is production. It only accepts pull requests **from `dev`**.
- `dev` is integration. All work lands here through pull requests.
- No direct pushes to `main` or `dev`.
- Hotfixes follow the same path: branch from `dev`, merge into `dev`, then release `dev` -> `main`.

## Merge requirements (main and dev)

1. Pull request required, conversations resolved.
2. `CI Success` is green.
3. `CodeRabbit` review has completed.
4. For `main` only: `Only dev can merge to main` is green.

## Working on a change

```bash
git checkout dev && git pull
git checkout -b feature/short-description
# ...work, commit...
git push -u origin feature/short-description
# open a PR against dev
```

Use clear commit messages, preferably Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).

## Releasing

Open a PR from `dev` into `main` using the release template:
`https://github.com/Soko-Flow/SokoFlows/compare/main...dev?template=release.md`
Merge it with a **merge commit** (not squash) so `dev` and `main` do not diverge.

## Security

Never commit secrets, tokens or customer data. Sensitive actions (refunds, price or stock changes, role changes) must write to the audit log.
