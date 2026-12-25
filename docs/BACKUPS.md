# Back up the record each night

D32 puts one encrypted PostgreSQL backup on a second machine each night.
The laptop encrypts the dump before it sends the file over SSH on the
tailnet. This job covers the database. It excludes bridge receipt files.

## Set up the second machine

1. Connect both machines to the tailnet. Note the second machine's
   [Tailscale IPv4 address](https://tailscale.com/docs/concepts/tailscale-ip-addresses).
   The examples use `100.100.20.30`.
2. Use a dedicated account with OpenSSH's SFTP subsystem. This setup
   uses ordinary OpenSSH over the tailnet, with SSH keys and host key
   verification. It requires no public SSH port or Tailscale SSH server.
3. Create a private directory named `rally` under that account's SFTP
   starting directory. It must support hard links and OpenSSH's
   [file sync extension](https://man.openbsd.org/sftp).
4. Authorize the laptop's dedicated SSH public key for this account.
   Keep independent copies or snapshots that the upload account cannot
   change. The job never prunes old archives.

   On Linux, `restrict,command="internal-sftp"` in front of the key and a
   `nologin` shell limit the account to file transfers. Let root own its
   home, `.ssh` and `authorized_keys`, and let nobody else write to them.
   Otherwise the account can replace its key line and drop the limits. A
   root cron job can copy each new archive to a folder the account cannot
   reach.
5. To restore there, install the PostgreSQL major version that the laptop
   runs. Another version can refuse the archive, as `pg_restore` 14 does
   with one from version 18.

## Set up the laptop

1. Use Bash, GnuPG with `--recipient-file`, and the PostgreSQL tools for
   the server's major version. Run as an ordinary account.
2. On the recovery machine, export the encryption key's **public** part.
   Keep the private key and its recovery copy off the laptop. Verify the
   fingerprint before you save the public key as
   `/home/rally/backup/public.gpg` on the laptop.
3. Give the backup account a private [PostgreSQL service file](https://www.postgresql.org/docs/current/libpq-pgservice.html).
   Save it outside the checkout. Use the same database as the app and
   a role that can read the entire record. If the role needs a password,
   keep it in the account's private [password file](https://www.postgresql.org/docs/current/libpq-pgpass.html).

   ```ini
   [rally]
   host=127.0.0.1
   port=5432
   dbname=rally
   user=rally_backup
   passfile=/home/rally/backup/pgpass
   ```

4. Configure the laptop's backup account for unattended SFTP. For example,
   its private SSH configuration can contain this entry.

   ```sshconfig
   Host 100.100.20.30
       User rally-backup
       IdentityFile ~/.ssh/rally_backup
       IdentitiesOnly yes
   ```

5. Connect once with `sftp 100.100.20.30`. Verify the host key fingerprint
   against the second machine before accepting it. Check that `cd rally`
   works. The job refuses an unknown or changed host key.
6. Adapt the paths and address below. Run the job once as the backup
   account with these variables and rehearse a restore before scheduling it.
   This crontab example runs at 02:15 in the laptop's time zone.

   ```cron
   PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
   PGSERVICEFILE=/home/rally/backup/service.conf
   RALLY_BACKUP_RECIPIENT=/home/rally/backup/public.gpg
   RALLY_BACKUP_HOST=100.100.20.30
   15 2 * * * /bin/bash /home/rally/app/scripts/backup.sh
   ```

On a Mac, a launchd job with `StartCalendarInterval` runs a missed backup
when the laptop wakes. Put the PostgreSQL tools of the server's version
first in its `PATH`. A failed job is silent, so let it show a notification.

Check for a new `rally-YYYYMMDDTHHMMSSZ.dump.gpg` on the other machine
each morning. The timestamp is UTC. Cron can miss a night while the laptop
sleeps. Run the same command after a missed night or a failure.

The script pipes a custom PostgreSQL dump into GnuPG. Only ciphertext
reaches disk. Allow space for one encrypted archive in `/tmp`. SFTP uploads
to a fresh hidden directory, then publishes the archive with a hard link.
A name collision fails the job. An interrupted transfer can leave a
`.rally-backup.*` directory. Only a file under its final name counts as a
backup. If the connection dropped after publication, check that file first.

## Rehearse a restore

On an isolated recovery machine, use only a trusted archive. A PostgreSQL
dump can run code. Unlock the private key in the account's GnuPG agent.
Use private, encrypted scratch storage for `/tmp`. The restored database
contains health data.

```sh
bash scripts/restore-drill.sh ~/rally/rally-20261212T021500Z.dump.gpg
```

The drill accepts one file and no database address. It checks decryption
before restoring into a fresh cluster on a private Unix socket. It skips
ownership and grants. Encryption alone does not establish who made the dump.
Use a checkout with the same migrations as the backup. The drill compares
their names and order and reports row counts for the five record tables.
Compare those counts with the record at backup time. An empty table can be
valid. The drill stops the cluster and removes its own temporary directory
on exit. A failure exits nonzero.
After a crash, check the recovery machine for leftover `/tmp/rally-drill.*`
directories.

To exercise both scripts without a network or real data, run
`bash scripts/test-backup.sh` after `pnpm install`. The test uses a local
`sftp-server`, an invented record, a temporary key, and a fixed clock.
It does not check the tailnet, SSH authentication, or the scheduler.
