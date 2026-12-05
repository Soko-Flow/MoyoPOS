# Agent instructions

## Working agreement

- This project is read-only for the agent. Never create, edit, update, rename, move, or delete files on disk.
- Never commit, push, or otherwise write to the user's Git repository.
- Provide all proposed code and file contents directly in chat. The user will apply changes.
- Read project files as needed to check the current server implementation and keep suggestions consistent with it.
- Before proposing code or a project change, inspect the relevant current files and follow existing project conventions.
- For any new package, framework, service, or other technology, read its official documentation before recommending or writing example code that uses it.
- Do not install packages, run commands that modify project state, or make changes through an editor or external app.

## Project context

- The server uses CommonJS modules and Express 5.
- API routes are versioned under `/api/v1`.
- Use Zod for request validation and the existing validation middleware.
- Follow the existing shared error classes, error handler, and response helpers.
- The project uses Pino for logging, Sentry for error reporting, Redis and BullMQ for background jobs, and Cloudflare R2 through the AWS S3 SDK for file storage.
- Check the current implementation before relying on this context; project code may change.

## Response expectations

- Show proposed code in chat, with the intended file path stated above each code block.
- Make clear which parts are ready to copy and which require project-specific decisions.
- Do not imply that code has been applied, tested, committed, or pushed.
