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
| Import job | `~/Library/LaunchAgents/dev.rally.import.plist` | Runs `~/.local/share/rally/import-receipts.sh` every 15 minutes. It imports the receipts when a new one has arrived, writes `import.log`, and shows one notification when imports start to fail. |
| Private access | `tailscale serve`, port 8445 | Unchanged from [the bridge trial](APPLE-HEALTH-BRIDGE.md#the-trial-setup). Every device on the tailnet can open the app, which has no sign-in until milestone 6. |

The database has three roles. `rally_app` owns the record, `rally_backup` can only read it, and `rally_admin` manages the server.

## Update the app

Do this after a merge into `main` that the record needs. Work in `~/.local/share/rally/app` with Node 24, at a moment when the phone sends no data. If a step fails, stop and follow [the way back](#if-an-update-fails).

1. Back up first with `launchctl kickstart gui/$(id -u)/dev.rally.backup`. Wait for a new `Saved` line in `~/.local/share/rally/backup.log`.
2. Note the current commit from `git rev-parse HEAD`. Then run `git fetch origin` and `git checkout --detach origin/main`.
3. Run `pnpm install --frozen-lockfile` and `NEXT_TELEMETRY_DISABLED=1 pnpm build`.
4. Load the settings with `set -a; . ~/.config/rally/database/app.env; set +a`. The `set -a` matters, because the file does not export its value. Run `node scripts/db-migrate.ts`, also when no migration is new.
5. Run `node scripts/daily-totals-rebuild.ts` with the same settings. A new migration or a changed source rule needs it, and otherwise it changes nothing. It comes before the restart, so that the new app never shows old totals.
6. Run `launchctl kickstart -k gui/$(id -u)/dev.rally.app`. Check that these three print 200, with the dates of this week. Without dates, the last two print 400. The first one never asks the database.

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:4310/api/health'
   curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:4310/api/sessions?from=2026-12-21&to=2026-12-27'
   curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:4310/api/daily-totals?from=2026-12-21&to=2026-12-27'
   ```

### If an update fails

A failed build deletes the previous one. The running app can still answer, but it cannot start again.

- **Step 3 failed.** Go back: check out the commit that you noted, repeat step 3, and restart the app as in step 6.
- **Step 4 failed.** Run it again, because an interrupted command can stop after the database has already applied the migrations. If it works now, go on with step 5. If it names an SQLSTATE again, the tables are as before, because the migrations apply all together or not at all. Then go back as after step 3. If it names a connection error, fix the connection first.
- **A later step failed.** The migrations are applied, and older code may not work with the new tables. Fix the cause and repeat the step. If that does not help, ask the owner about the backup from step 1.

## Import receipts

A read from the current shortcut reaches the record at once. The import job brings in the reads that only left a receipt, in these cases.

- A post got a 503 and left a receipt. Fix the cause. Without a receipt, fix the bridge settings or the folder's permissions, and run the shortcut again.
- The phone still ran one of the two trial shortcuts. The app answers 200 but only keeps their posts as files. This happened on 2026-12-23 and 2026-12-24, when an automation still ran the old shortcut although the current one worked by hand.
- The record comes from an older backup. The receipts hold the reads since then. The job only looks for new files, so import by hand here.

To import by hand, follow steps 1 to 3 of [the receipt import](APPLE-HEALTH-BRIDGE.md#importing-receipts), with the settings from step 4 above. An older backup can lack the newest tables, and the import fails until step 1 adds them. Never open a receipt.

The import can also show that reads do not reach the record. A number above 0 in `Bridge data bodies applied` counts the reads that were missing until then, so look for an old shortcut or for failed posts. With 0, the import found nothing more to store, which does not prove that nothing is missing. It leaves out a post that the app refused with a 422, a trial post that the record cannot hold, and a read that a newer one of its type has already replaced.
