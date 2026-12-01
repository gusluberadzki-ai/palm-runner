# Palm Runner

An original browser-based open-world driving game set in Solana County.

**[Play solo on GitHub Pages](https://gusluberadzki-ai.github.io/palm-runner/)**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gusluberadzki-ai/palm-runner)

On a deployed Cloudflare copy, choose **Online free roam** to find the public lobbies. Solana Free Roam and the County Race Club disable player-versus-player combat. Breakwater Arena allows players to opt in. Each lobby holds up to eight active players. You can also create an unlisted room and share its invite.

## Controls

- W/A/S/D to move or drive, F to enter or exit a vehicle, E to interact
- P opens the phone in solo play and the room menu online
- L activates or cancels plane landing assist

## Source

Open `dist/index.html` in a browser for offline solo play. For the online build, run `node worker/build.mjs` and serve the generated `dist/server/index.js` as a Cloudflare Worker with a D1 database bound as `DB`. Apply the migrations in `drizzle/` in numerical order. This standalone build supports guest multiplayer. Account-based garages require an independent identity provider and are disabled here.
