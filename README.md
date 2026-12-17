# Tailsync

A calm place for your pet's health: daily check-ins, reminders that go to your phone's calendar, and a virtual vet that reads a photo and symptoms and says how urgent it is.

- **App:** `index.html` (one file, no build step). Data stays in the browser on each device.
- **Virtual vet:** `worker/worker.js`, a Cloudflare Worker that calls Google Gemini. The API key is a Worker secret, not in this repo.

## Editing

Edit `index.html` on GitHub (pencil icon) and commit. GitHub Pages republishes in about a minute.

To change the Worker, paste `worker/worker.js` into the Worker's code editor in the Cloudflare dashboard and click Deploy.

The virtual vet is an AI. It can be wrong and doesn't replace a vet.
