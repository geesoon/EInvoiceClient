# Gateway operations runbook

## Runtime checks

- Use `GET /health` for the container health check. It confirms the process can query SQLite and read the migration table; it does not test MyInvois credentials or submission readiness.
- Review `docker compose logs --since=1h gateway` for worker failures and API errors.
- Monitor free space on the persistent `/data` volume. SQLite WAL, uploaded batch work, and generated operational data need room to grow.
- The gateway currently has no metrics endpoint or external alert integration. Alert on an unhealthy container, persistent `FAILED` jobs, low disk space, and missing recent backups.
- Run one gateway process per SQLite database. Admin browser sessions are process-local.

## SQLite backup and restore

Stop the gateway before copying a volume. This lets SQLite close cleanly and checkpoint its WAL. Back up the complete data directory, not just the database file. Store the archive encrypted and keep it outside the host that runs the gateway.

Find the Compose volume name:

```bash
docker volume ls --filter label=com.docker.compose.volume=gateway-data
```

Create an archive after stopping the gateway. Replace `<volume-name>` and choose a protected backup directory:

```bash
docker compose stop gateway
mkdir -p ./backups
docker run --rm \
  -v <volume-name>:/data:ro \
  -v "$PWD/backups:/backup" \
  alpine sh -c 'tar -czf /backup/gateway-data.tar.gz -C /data .'
docker compose start gateway
```

Restore by stopping the gateway, extracting the verified archive into the same named volume with a temporary container, and starting the service. Preserve ownership for the image’s `node` user (UID 1000). Do not overwrite a running SQLite database. Verify `/health`, tenant presence, recent invoice/job records, and available disk space after restore. Perform restore drills in an isolated environment.

## Encryption key rotation

The command re-encrypts every non-null tenant vault field in a single SQLite transaction. It decrypts all old values before making changes; a wrong old key or corrupt secret leaves the database untouched. It prints only the number of fields rotated.

1. Create and verify a full database backup. Arrange a maintenance window and stop all gateway processes.
2. Supply the current key as `OLD_ENCRYPTION_KEY` and a newly generated 64-character hexadecimal key as `NEW_ENCRYPTION_KEY` through the deployment’s secret manager. Do not put key literals in shell history or command-line arguments.
3. Run `npm run rotate-encryption-key --workspace=@geesoon/einvoice-gateway` against the stopped database. For Compose, pass the key variables only to the one-off process:

   ```bash
   docker compose run --rm --no-deps \
     -e DATABASE_URL -e OLD_ENCRYPTION_KEY -e NEW_ENCRYPTION_KEY \
     gateway npm run rotate-encryption-key --workspace=@geesoon/einvoice-gateway
   ```
4. Set the service’s `ENCRYPTION_KEY` to the new key and restart the gateway. Keep the encrypted backup and old key protected until restore verification is complete, then retire the old key according to the organization’s retention policy.
5. Check `/health`, read the redacted tenant view, review logs, and verify the configured downstream services separately. `/health` does not validate decrypted credentials against MyInvois.

If anything fails before the rotation command reports success, keep the gateway stopped and restore the backup with the original key. Do not start the gateway with a key that does not match the database.

## API key rotation

Create a replacement key through the authenticated admin API, deliver it to each integration through its approved secret channel, confirm those integrations have switched, then revoke the old key. The API returns a generated key once; store it immediately in the secret manager. Revoke a key if it was exposed or delivered to the wrong destination.

## Release gates

- Run `npm ci`, all workspace tests/builds, and `npm audit --audit-level=low` from the lockfile.
- Build and health-check the container in CI. Verify Compose config with deployment secrets present in the environment.
- Confirm backup freshness and perform a restore drill before upgrades that change the database or encryption format.
- Keep live MyInvois submission disabled until Stage 3 signing certification and the planned sandbox sequence have accepted evidence.
