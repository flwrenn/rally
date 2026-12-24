# The real app on the laptop

How the app that holds the owner's record runs until the container exists (D80, [#80](https://github.com/flwrenn/rally/issues/80)). Set up on 2026-12-23. Agents use `pnpm demo` for their own work and never this database.

| Piece | Where | Note |
|---|---|---|
| The app | `~/.local/share/rally/app` | Its own clone, on a commit of `main`. Never an agent worktree, which can be removed. |
| App job | `~/Library/LaunchAgents/dev.rally.app.plist` | Runs `next start` on `127.0.0.1:4310` at login and restarts it if it exits. |
| The database | `~/.local/share/rally/postgres` | PostgreSQL 18 on `127.0.0.1:5433`, by password only. |
| Database job | `~/Library/LaunchAgents/dev.rally.postgres.plist` | Runs that server at login. |
| Settings | `~/.config/rally`, mode 700 | `bridge.env` holds the token and the receipt folder. `database/app.env` holds `DATABASE_URL`. The other files in `database/` hold a password for each role. `backup/` holds the backup job's connection, its public encryption key and its SSH key. |
| Receipts | `~/.local/share/rally/bridge` | One file per bridge request. The nightly backup leaves them out. |
| Backup job | `~/Library/LaunchAgents/dev.rally.backup.plist` | Runs `scripts/backup.sh` at 02:15, writes `backup.log`, and shows a notification if it fails. See [the backup guide](BACKUPS.md). |
| Private access | `tailscale serve`, port 8445 | Unchanged from [the bridge trial](APPLE-HEALTH-BRIDGE.md#the-trial-setup). Every device on the tailnet can open the app, which has no sign-in until milestone 6. |

The database has three roles. `rally_app` owns the record, `rally_backup` can only read it, and `rally_admin` manages the server.

## Update the app

Do this after a merge into `main` that the record needs. Run each step in `~/.local/share/rally/app` with Node 24, and stop at the first failure.

1. Back up first with `launchctl kickstart gui/$(id -u)/dev.rally.backup`. Wait for a new `Saved` line in `~/.local/share/rally/backup.log`.
2. Run `git fetch origin` and `git checkout --detach origin/main`.
3. Run `pnpm install --frozen-lockfile` and `pnpm build`.
4. If the update holds a new migration, load `database/app.env` and run `node scripts/db-migrate.ts`.
5. Run `launchctl kickstart -k gui/$(id -u)/dev.rally.app`. Check that `/api/health` and `/api/sessions` for this week answer 200.

The files of the running app change during step 3, so avoid a moment when the phone sends data.

## Import receipts again

Since 2026-12-23 the phone runs the current shortcut, so each read reaches the record by itself. Import again only after a post got a 503 and left a receipt, before the next read of that type. Without a receipt, run the shortcut again. To import, follow steps 2 and 3 of [the receipt import](APPLE-HEALTH-BRIDGE.md#importing-receipts), and load `database/app.env` for `DATABASE_URL`.
