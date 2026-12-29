# HelpGrid working rules

## Scope

HelpGrid is a location-based community assistance and resource-sharing platform. Help requests and resource sharing are separate activities. Anyone may request help or use resources regardless of contribution preferences. Multiple active requests are allowed.

## Current location model

HelpGrid supports two community creation methods. A recognized residential locality uses a geocoded, bounded **shared locality community**: users selecting the same canonical locality join the same community without duplicates. A GPS selection creates an **individual community** centred on that user's coordinates with a 2,000 m radius. Never assign a GPS user to a shared/pre-existing centre. Login must not create duplicate communities. Confirmed location updates associate with the selected shared locality or update/reuse the user's individual community; never mutate a shared locality for other members.

Locality requests are visible only to members of the same locality community. Individual GPS requests use the requester's centre and server-side Haversine checks within 2,000 m. Apply contribution eligibility in both cases. Resource visibility follows the same applicable community rule. Exact residential coordinates remain private; a geocoded locality centre is not an exact home location.

## Non-negotiable safety rules

- Exact residential coordinates are private. Public responses expose approximate area/locality only, never boundaries or coordinates for a home.
- Exact request location requires explicit requester consent and is available only to the accepted helper while the request is active and consent is valid.
- Only the accepted helper can submit the helper-only report for a request, including after completion/cancellation. Preserve acceptance records.
- AI classifies; deterministic backend code matches and authorizes. AI never assigns helpers, makes emergency decisions, or decides that a request is fake.
- Reports are allegations. Admin review and recorded decisions are required; no automatic punishment.
- Enforce authentication, ownership, participant, community-distance, and admin authorization on the server, not by hiding buttons.

## Engineering conventions

- React + Vite client; Node + Express server; MongoDB + Mongoose through `MONGODB_URI`.
- Locality search uses a configurable Nominatim-compatible geocoder through `GEOCODING_BASE_URL`; only locality text is sent externally, never GPS coordinates.
- Skilled assistance uses free-text skill tags, not predefined options. Normalize and match user-entered skills on the server.
- Use environment variables for secrets. Never commit `.env`, API keys, passwords, or real residential coordinates.
- Persistent MongoDB is required by default. Preview fallback is in-memory, non-persistent, clearly labelled, and only an explicit opt-in for unavailable MongoDB outside production.
- Use Lucide/SVG icons rather than emoji icons. Keep controls keyboard accessible, labelled, and at least 44 px touch targets.
- Follow `docs/DESIGN.md` and `design-system/helpgrid/MASTER.md`.
- Build in small phases, run tests/builds after each phase, and explain significant changes.

## Commands

- `npm install` — install workspace dependencies
- `npm run dev` — run client and server for development
- `npm run build` — build the client
- `npm start` — run the production server
- `npm test` — run server unit/API tests
- `npm run seed` — explicitly seed demo data when `SEED_DEMO_DATA=true`
