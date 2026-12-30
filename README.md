# Monoparty

A Monopoly-style board game for a phone browser. Two to four people share a table: roll one die, buy cities and shops, pay rent, and race to a net-worth goal. Party Chest runs a short mini game for everyone at the table, including Kuiz Time!, a 30-second general knowledge round, and Spelling Bee, a 30-second spelling round. Fortune draws a card. Jail holds you until you pay or sit it out. Auction is a trade.

The name is `GAME_NAME` in `src/shared/party.ts`. If you rename it, also change the title in `index.html` and `public/manifest.webmanifest`.

You need Node.js 22 or newer.

## Run it locally

```bash
npm install
npm run build
npm start
```

Open http://localhost:3000. That is the same process Render runs: it serves `dist/` and answers `/api/rooms`, `/api/leaderboard`, and `/healthz`. Rooms and the leaderboard stay in memory for this process. A room lasts 4 hours. Restarting the process clears them.

`npm run dev` serves the pages on http://127.0.0.1:41719 only. It does not run the room API.

On a laptop, motion mini games use on-screen controls. On an iPhone, open the site in Safari and allow motion when a game asks.

## Deploy on Render

The live site is [pocket-party-zsgt.onrender.com](https://pocket-party-zsgt.onrender.com). Render builds and starts this repo from `main`:

- Build command: `npm run build`
- Start command: `npm start` (`node --experimental-strip-types server.mjs`)
- Health check path: `/healthz`

`server.mjs` listens on `PORT`. Rooms, chest scores, and the leaderboard live in the process (`server/store.ts`). On the free tier the process sleeps and restarts, and that memory is empty again afterwards. No database and no environment variables.

## Deploy on Netlify

Netlify serves the same built game and the same `/api/rooms` and `/api/leaderboard` behaviour. The handlers are `server/handlers/rooms.ts` and `server/handlers/leaderboard.ts`. Render plugs in the in-memory store. Netlify plugs in Netlify Blobs (`netlify/functions/util.ts`), so rooms survive a function restart. Blobs turn on with the site. You do not add a database or environment variables.

`netlify.toml` sets the build (`npm run build`, Node 22), publish directory (`dist`), functions directory (`netlify/functions`), and the redirects: `/api/*` to the functions, then every other path to `index.html`.

1. In Netlify, import this repository and use the `main` branch.
2. Leave the build settings as `netlify.toml` has them. Leave environment variables blank.
3. Deploy, then open the `*.netlify.app` link.

To run that setup on your machine:

```bash
npm run party
```

Open http://localhost:47921. That starts the site, the functions, and local blob storage.

## Parked pieces

Some mini games are hidden. Their code is still in the project. In `src/shared/party.ts`, set a game's `parked` field to `false` and it is included again (Party Chest list and the test list on the home screen).

God mode is a dev shortcut from the title on the home screen. The 3D dice stay off (`DICE_3D` in `src/dice/timing.ts`).
