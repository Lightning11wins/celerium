# Cinny (personal fork)

## Checking changes by hand

`node dev/serve.mjs` runs this checkout's dev server with its own seeded Matrix homeserver. Run it outside the Claude sandbox (podman and the preview browser need that), in the foreground: it starts the server detached and returns once it is ready, printing the URL and test logins (`alice`, `bob` and `carol`, password `cinny-dev`). Its output goes to `dev/state/serve.log`.

- It serves a bundled development build, not Vite's dev server, so there is no hot reload. After a source change, wait for Vite to log `built in` to `dev/state/serve.log` (about 20s), then reload the page.
- The port is fixed per checkout (11100-11999, from its path) and `strictPort`, so a busy port fails loudly. Use the printed URL; never `npm start`.
- The homeserver runs in a podman container with no network, so nothing reaches a real Matrix server. Its data lives in `dev/state/`; stop the server and delete that folder to reseed.
- Seed data: a space with General (several days of history, an edit, a reply, two threads with alternating replies, unread messages, read receipts in the room and thread) and Encrypted, plus an Alice-Bob DM. Carol is only in the space and General. Extend `dev/seed.mjs` when a change needs more.
- Open it in the T3 preview browser with `target: {kind: "environment-port", port}`. Close the tab when done.
- Stop it with `node dev/serve.mjs stop`. It also stops itself after 30 minutes without requests; that is expected, so only restart it if you need it or the user requests it.

## New worktrees

`dev/worktree-setup.sh` reflinks `node_modules` from the main checkout. T3 runs it on worktree create.

`dev/worktree-settle.sh` stops the worktree's dev server. T3 runs it when a thread settles.

## Live deployment

`cinny.service` serves the main checkout's `dist/` on 127.0.0.1:11000 via `serve.py` (gitignored). Only the main checkout deploys.
