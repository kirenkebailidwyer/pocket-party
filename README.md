# Monoparty

A phone board game for 2 to 4 players. Create a table, share the code, and move around the cities. Mini games are played only from Party Chest. Shake Off, Balance, Stack, Simon Says, and Frog Hop stay in the project, parked.

The name lives in `src/shared/party.ts` (`GAME_NAME`). If you rename it, also change the title in `index.html` and `public/manifest.webmanifest`.

## Play on your computer

You need Node.js 22 or newer.

```bash
npm install
npx netlify dev
```

Open http://localhost:47921

That one command runs the site, the score and room functions, and local blob storage. `npm run dev` alone serves the pages but not scores or rooms.

On a laptop, the motion games use on-screen controls and the arrow keys. On an iPhone, open the site in Safari, tap **Enable motion**, and allow the prompt.

## Parked games

Shake Off, Balance, Stack, Simon Says, and Frog Hop are hidden. The code is still in the project. To turn one back on, open `src/shared/party.ts` and set that game's `parked` field to `false`. It shows up again in Practice, the single-player tournament draw, and multiplayer host pick and vote.

## Put it on Netlify (one time)

The free plan is enough. You do not add a database, an API key, or environment variables. Scores and rooms use Netlify Blobs, which turns on with the site.

1. Go to [https://app.netlify.com](https://app.netlify.com) and create a free account, or log in.
2. Click **Add new site**, then **Import an existing project**.
3. Connect the Git host that has this project and pick this repository.
4. Set the branch to **main**.
5. Netlify reads `netlify.toml` for the build. Check that you see:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
   
   If any of those boxes are empty, type the values above. Leave environment variables blank.
6. Click **Deploy**. Wait until the site says Published.
7. Open the `*.netlify.app` link on an iPhone and share it.

After this, every update on `main` deploys by itself. A custom domain is optional and not required.

Rooms last 4 hours. The leaderboard "Today" list uses UTC dates.
