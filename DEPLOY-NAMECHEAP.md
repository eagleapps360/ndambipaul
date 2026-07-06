# Namecheap Shared Hosting Deployment

This package is prepared for manual upload to the Namecheap Node.js application root:

`/home/eagleappsweb/ndambi-app`

Use these Node.js App settings in cPanel:

- Application root: `ndambi-app`
- Application startup file: `server.js`
- Application mode: `Production`

## First deployment

1. Extract the complete archive directly into `/home/eagleappsweb/ndambi-app`.
2. Copy `.env.production.example` to `.env` in the application root and fill in the real production values.
3. Confirm these persistent paths remain inside the application root:
   - `media-storage/`
   - `public/media/`
4. Start or restart the Node.js application from cPanel.
5. Verify `GET /api/health` returns JSON after restart.

## Later deployments

On first deployment, extract the complete archive.

On later deployments, preserve:
- `media-storage/`
- `public/media/`

Never delete or overwrite existing uploaded media when replacing application files.

If you replace files through cPanel File Manager, upload the new archive, extract it into the same app root, and keep the existing uploaded contents under `media-storage/` and `public/media/`.

## Media directory notes

The package includes only safe placeholders in:

- `media-storage/private/`
- `media-storage/tmp/uploads/`
- `media-storage/quarantine/`
- `public/media/`

Do not remove those folders. Uploaded memorial images, videos, posters, and documents will be written there at runtime.

## Environment notes

Set the following carefully in production:

- `APP_BIND_HOST=0.0.0.0`
- `NEXT_PUBLIC_SITE_URL=https://ndambi.org`
- `ALLOW_DEMO_MODE=false`
- `MEDIA_STORAGE_ROOT=/home/eagleappsweb/ndambi-app/media-storage`
- `MEDIA_PRIVATE_ROOT=/home/eagleappsweb/ndambi-app/media-storage/private`
- `MEDIA_PUBLIC_ROOT=/home/eagleappsweb/ndambi-app/public/media`
- `MEDIA_TEMP_ROOT=/home/eagleappsweb/ndambi-app/media-storage/tmp`
- `NEXT_PUBLIC_MEDIA_BASE_URL=https://ndambi.org/media`
- `MEDIA_UPLOAD_SIGNING_SECRET=<strong random secret>`
- `MEDIA_PREVIEW_SIGNING_SECRET=<strong random secret>`

Also provide the real Supabase, CAPTCHA, payment, email, and admin values before going live.

`ADMIN_EMAIL_ALLOWLIST` is optional. If you leave it empty, administrator access is controlled by the active records in the memorial admin database tables. If you set it, both the database admin record and the allowlist must match.

## Startup behavior

`server.js` starts the compiled production Next.js application from the application root, listens on the port provided by Namecheap, and binds to `APP_BIND_HOST` or `0.0.0.0` by default. It does not use the operating-system `HOSTNAME` value for network binding.

The build still includes Next.js standalone output for traced runtime completeness, but the root startup file intentionally serves from the real app root so files uploaded later into `public/media/` remain publicly reachable at `https://ndambi.org/media/...`.

## Node version

This package was built with Node `22.22.3` and should be run with Node `22.x` in Namecheap cPanel.

Next.js `16.2.9` itself supports Node `>=20.9.0`, but this packaged deployment includes native modules built locally, so matching the build runtime is the safest production choice.

No build command is required on the hosting server for this package.
