# Tailsync

A pet health diary that looks like your pet's collar. Log how each day went in one tap, keep reminders and vet records, check whether a food is safe, and when something's off, describe it (with a photo) to find out how soon a vet should see them.

Records stay in the browser on that phone (IndexedDB). Pets → Save a backup exports them.

## Files

- `index.html`, `style.css`, `app.js`: the app. No build step.
- `foods.js`: the safe/unsafe food list for dogs and cats.
- `sw.js`: lets the app open without a signal.
- `worker/worker.js`: the Cloudflare Worker that answers symptom checks and food questions with Google Gemini. Its API key is a Worker secret, not in this repo.

## Editing

Edit a file on GitHub and commit. GitHub Pages updates in about a minute. When you change `style.css`, `app.js` or `foods.js`, bump the `?v=` number in `index.html` and `sw.js` so phones pick up the new copy.

To change the Worker, paste `worker/worker.js` into its editor in the Cloudflare dashboard and click Deploy.

The symptom checker is an AI. It can be wrong and doesn't replace a vet.
