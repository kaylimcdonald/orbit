# orbit

A shared-project tracker for groups.

## Deploy

Orbit runs as a Cloudflare Worker (`wrangler.jsonc`, name `orbit`).
`index.html` is served as a static asset; `src/worker.js` handles `POST /api/launch`,
which uses the Workers AI binding (`AI`) to suggest tasks. Files in `.assetsignore` are not served.
