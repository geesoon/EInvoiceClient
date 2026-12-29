# EInvoiceClient and Open-Source MyInvois Gateway

This repository contains the existing TypeScript MyInvois SDK and an npm-workspace gateway implementation.

All application source, workspace manifests, and build configuration now live under the root `src/` directory: the SDK is in `src/core` and `src/tests`, the Angular admin workspace is in `src/admin`, and the gateway workspace is in `src/gateway`.

## Gateway quickstart

Requirements:

- Node.js 22+
- npm
- SQLite

Generate a 32-byte encryption key and choose a bootstrap API key:

```bash
openssl rand -hex 32
```

Start:

```bash
ENCRYPTION_KEY=<64 hexadecimal characters> \
BOOTSTRAP_API_KEY=<at least 16 characters> \
npm start --workspace=@geesoon/einvoice-gateway
```

Docker Compose:

```bash
ENCRYPTION_KEY=<64 hexadecimal characters> \
BOOTSTRAP_API_KEY=<at least 16 characters> \
docker compose up --build
```

For an HTTPS reverse proxy, set `ADMIN_COOKIE_SECURE=true` so browser sessions use Secure cookies. The Compose quickstart defaults this to `false` for local HTTP development. Admin sessions are stored in process memory; use one gateway process or sticky sessions.

### Inspect the local SQLite database

On macOS, install DB Browser for SQLite on the host:

```bash
brew install --cask db-browser-for-sqlite
```

Start Compose with the local database bind mount so the file is available at `./data/gateway.sqlite`:

```bash
ENCRYPTION_KEY=<64 hexadecimal characters> \
BOOTSTRAP_API_KEY=<at least 16 characters> \
docker compose -f docker-compose.yml -f docker-compose.db-browser.yml up --build
```

Open the database in DB Browser with **File → Open Database**, then choose `data/gateway.sqlite`. Use read-only mode while the gateway is running. Stop the gateway and make a backup before editing database contents.

Routes:

- `/health`
- `/docs` — Swagger UI
- `/admin/` — Angular admin foundation
- `/api/v1/*` — gateway API
- `/r/:receiptToken` — buyer receipt portal

The gateway stores data in SQLite by default. Set `DATABASE_URL` to a SQLite path or `file:` URL.

## SDK

Use the existing SDK package exports as documented in prior SDK examples.

```bash
npm test
npm run build --workspace=admin
npm test --workspace=admin
npm run build --workspace=@geesoon/einvoice-gateway
npm test --workspace=@geesoon/einvoice-gateway
npm audit --audit-level=low
```

GitHub Actions runs these checks and builds and smoke tests the container. The local container image build still requires a running Docker daemon.

## Angular admin

```bash
npm run build --workspace=admin
npm start --workspace=admin
```

The gateway serves built Angular assets from `/admin/`.

## Stage caveats

Operations procedures, backup/restore, and key rotation are in [OPERATIONS.md](docs/OPERATIONS.md). The dependency/license inventory is in [DEPENDENCY_REVIEW.md](docs/DEPENDENCY_REVIEW.md), and implementation caveats are tracked in [gateway_caveats.md](docs/gateway_caveats.md). Stage 3 is draft-only and must not be used for live submission until official LHDN UBL/signing documentation and sandbox fixtures are supplied and validated.
