# Lazer Song Manager (LSM)

Lazer Song Manager is an independent, unofficial desktop manager for osu!lazer beatmap libraries. It connects directly to your local `client.realm` database via the `realm` Node.js package to browse, filter, and delete beatmap sets, view live osu! player profile stats, and open beatmap downloads directly in osu!lazer.

Lazer Song Manager is not affiliated with or endorsed by ppy Pty Ltd or osu!.

## The desktop app

Windows installers (`.exe` NSIS setup and portable) are published in the repository's Releases tab.

## Reporting a bug

Open an issue in this repository with steps to reproduce and your OS / osu!lazer version.

## Building from source

Node.js 20+ (LTS recommended).

- `npm install --legacy-peer-deps`
- `npm run electron:dev`: start the Electron app in development mode
- `npm run build:desktop`: build the frontend and server bundles
- `npm run electron:dist:win`: package the Windows `.exe` installer and portable executable into `release/`

The app reads and edits your local osu!lazer `client.realm` database (typically in `%AppData%\osu\client.realm`), which is never committed. Close osu!lazer before deleting beatmap sets so `client.realm.lock` is not held.
