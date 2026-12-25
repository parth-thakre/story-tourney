# Self-Hosting

## Goal

- frontend exposed on `9965`
- backend private on `9966`
- safe default for a host using UFW
- easy Tailscale access for trusted devices
- persistent data stored in Docker-managed volumes

## Requirements

- Docker with `docker compose`
- Node 20.12 or newer to run the host scripts (Node 22 LTS recommended)
- optional: Tailscale

The supported scripts work on Windows and Linux, including Raspberry Pi systems that can run Docker and Node.

## OpenRouter Setup

Story Tourney no longer requires `.env` for API keys or model configuration.

Start the app, open the setup screen, then:

- paste your OpenRouter API key and save it
- search the OpenRouter catalog from `models.dev`
- add 2 to 4 models
- save the model list

The API key and selected model list are stored in encrypted local settings under the backend `data` directory. If no key is saved, the backend uses deterministic mock outputs.

## Model Catalog

The picker fetches the OpenRouter provider catalog from `models.dev` through the backend. Duplicate model IDs are filtered out before saving, and tournaments accept only unique selected models.

If no models have been saved yet, the backend exposes built-in defaults so the app can still run in mock mode.

## Easiest Host Flow

Start the stack:

```bash
npm run host
```

Stop it:

```bash
npm run host:down
```

This runs:

- frontend on `127.0.0.1:9965`
- backend internally on `9966`
- waits for both containers to become healthy before returning

The frontend proxies `/api/*` and `/health` to the backend.

## Tailscale

Recommended private setup:

```bash
npm run host:tailscale
```

That:

- starts Docker
- keeps the frontend bound to loopback by default
- publishes access through `tailscale serve`
- prints the current device's MagicDNS name and Tailscale IP

This is portable across machines because it does not hardcode any IP. The helper reads the current machine's Tailscale identity at runtime.

You can also run the steps separately:

```bash
node scripts/start-selfhost.mjs
node scripts/tailscale-serve.mjs
```

## UFW Note

The Docker setup binds the frontend to `127.0.0.1:9965` by default on purpose. That avoids exposing the app broadly through Docker's published port behavior.

If you want to bind directly to a different interface, set:

```bash
export FRONTEND_BIND_IP=<desired-ip>
npm run host
```

For strict private hosting, prefer loopback plus Tailscale Serve.

## Files

- `docker-compose.yml`
- `Dockerfile.backend`
- `frontend/Dockerfile`
- `scripts/start-selfhost.mjs`
- `scripts/tailscale-serve.mjs`

## Helpful Commands

```bash
npm run host
npm run host:tailscale
npm run host:down
docker compose logs -f
tailscale serve status
```

## Production Notes

- The frontend container uses Next.js standalone output for a smaller runtime surface.
- Both containers run with `restart: unless-stopped`, `no-new-privileges`, dropped Linux capabilities, read-only root filesystems, and healthchecks.
- Persistent app data lives in the Docker volumes `backend-data` and `backend-tourneys`.
- Keep the frontend bound to loopback unless you intentionally want LAN exposure.
