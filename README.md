# HelpGrid

**A little help, right where you live.**

HelpGrid is a functional MERN MVP for hyperlocal community assistance and resource sharing. It supports **two community creation methods**: recognized localities become shared, bounded communities, while GPS selection creates an individual private 2 km community. Users selecting the same recognized locality join the same community without duplicates; GPS users are never assigned to a shared centre.

## Included workflows

- Email/password registration and login with bcrypt-hashed passwords and HttpOnly JWT cookies.
- Known-locality search through a configurable Nominatim-compatible geocoder, with city-only rejection and stored locality boundaries.
- Browser Geolocation API registration for individual 2 km communities, plus confirmed location updates without duplicate communities or shared-community mutation.
- Optional skilled/general contribution preferences with free-text skill tags and normalized matching.
- Help-request creation with multiple active requests, controlled categories, urgency, and optional image URLs.
- OpenAI-compatible classification with strict server validation and an explainable rule-based fallback.
- Server-side Haversine visibility and skill/general matching. No auto-assignment and no requester self-notifications.
- Atomic one-helper acceptance, request status lifecycle, private participant messaging, notifications, and reviews.
- Explicit, expiring, revocable exact-location consent with access audit records and no coordinate logging.
- Separate resource offers/requests and interest workflow using the same 2 km visibility rule.
- Helper-only fake/misleading-request reports, including after completion/cancellation, plus admin moderation and audit history.
- Responsive React interface with an original minimal design system, keyboard focus states, reduced-motion support, and mobile navigation.

## Tech stack

| Layer | Technology |
| --- | --- |
| Client | React, Vite, React Router, Lucide icons, custom CSS |
| API | Node.js, Express, Zod, JWT, bcryptjs |
| Database | MongoDB, Mongoose |
| AI | Configurable OpenAI-compatible Chat Completions endpoint; deterministic fallback |
| Geocoding | Configurable Nominatim-compatible locality search; GeoJSON/bounding-box boundaries |
| Verification | Node test runner, Playwright browser smoke tests, actual-MongoDB smoke test |

## Run locally with MongoDB

### 1. Install dependencies

```bash
npm install
npm --prefix server install
npm --prefix client install
```

### 2. Start local MongoDB

Use your existing MongoDB installation, or Docker if you have it:

```bash
docker compose up -d mongo
```

The default connection is `mongodb://localhost:27017/helpgrid`.

### 3. Configure the server

```bash
cp server/.env.example server/.env
```

Edit `server/.env` and set a long random `JWT_SECRET`. Keep `MONGODB_URI` pointing to your local database. **Never commit this file.**

For a real MongoDB-only development run, set:

```dotenv
ALLOW_PREVIEW_FALLBACK=false
```

### 4. Start the app

```bash
npm run dev
```

- Client: `http://localhost:5173`
- API: `http://localhost:5000/api`
- Health: `http://localhost:5000/api/health`

Verify the database connection:

```bash
curl http://localhost:5000/api/health
```

Expected result: `database: "mongodb"` and `persistent: true`.

Vite proxies `/api` to Express. The client and API bind to `0.0.0.0` for preview compatibility.

### Optional demo data in MongoDB

Demo data is loaded automatically only when the explicit preview fallback is enabled. To intentionally seed a local MongoDB database:

```dotenv
SEED_DEMO_DATA=true
```

Then restart the server or run `npm run seed`. Seeding is skipped if users already exist. Do not enable demo seeding in production.

| Role | Email | Password |
| --- | --- | --- |
| Requester | `asha@helpgrid.demo` | `HelpGrid123!` |
| Skilled helper | `arjun@helpgrid.demo` | `HelpGrid123!` |
| General helper | `meera@helpgrid.demo` | `HelpGrid123!` |
| Moderator | `admin@helpgrid.demo` | `HelpGrid123!` |

All demo coordinates are synthetic points, not residential addresses.

## Optional preview fallback (disabled by default)

Persistent MongoDB is required by default. The in-memory repository is only an explicit development escape hatch when `ALLOW_PREVIEW_FALLBACK=true`; it is never selected silently and is not used by the normal local setup.

- The UI displays a preview banner if that fallback is explicitly enabled.
- `/api/health` then returns `database: "preview"` and `persistent: false`.
- This fallback is **not MongoDB persistence** and must not be represented as such.
- Production never uses the fallback: `NODE_ENV=production` requires MongoDB.

### Authentication tokens

Login and registration return a JWT `sessionToken` for normal and demo accounts. The client saves it in `localStorage` under `helpgrid_auth_token` and attaches it as `Authorization: Bearer <token>` on subsequent API requests. The token is cleared on logout and on an unauthorized response. Secure HttpOnly cookies remain enabled as a second session mechanism. Use HTTPS and keep the client free of XSS vulnerabilities because localStorage tokens are readable by JavaScript.

## Configure OpenAI-compatible classification

Set these values in `server/.env`; do not paste the key into chat or source control:

```dotenv
AI_API_KEY=your_local_key
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
AI_TIMEOUT_MS=12000
```

`AI_BASE_URL` can point to another OpenAI-compatible provider. The server calls `/chat/completions`, requests JSON, validates category/type/urgency/confidence and free-text skill tags, and falls back safely if the provider is missing, unavailable, times out, or returns invalid data. AI never assigns helpers or makes moderation decisions.

## Configure locality geocoding

The default provider is Nominatim/OpenStreetMap. Set a compliant User-Agent and, for a production deployment, follow the provider's usage policy and rate limits:

```dotenv
GEOCODING_BASE_URL=https://nominatim.openstreetmap.org
GEOCODING_USER_AGENT=HelpGrid/1.0 (locality-selection)
GEOCODING_TIMEOUT_MS=8000
```

Only locality text is sent to this service; GPS coordinates are never sent. The server verifies the selected place ID and stores its boundary. City-only searches are rejected. If no reliable locality is found, the UI offers **Use My Current Location**. Development/preview can use coarse built-in locality fixtures when the provider is unavailable; production should use a reliable geocoder or GPS fallback.

## Production build

```bash
npm run build
NODE_ENV=production npm start
```

Set a strong `JWT_SECRET`, a production `MONGODB_URI`, and an appropriate `CLIENT_ORIGIN`. Express serves `client/dist` when it exists. Use HTTPS in production so the secure session cookie is protected.

## Deploy the frontend and API

Netlify Drop is **static hosting**, so it can build the React client but cannot run the Express/MongoDB backend. The included `netlify.toml` sets the frontend build automatically:

- Build command: `npm --prefix client install && npm --prefix client run build`
- Publish directory: `client/dist`
- Node.js: 22

For a full deployment, host the API on a Node service such as Render, Railway, or a VPS:

1. Build command: `npm run setup && npm run build`
2. Start command: `npm start`
3. Set `NODE_ENV=production`, `MONGODB_URI` to an Atlas connection string, a strong `JWT_SECRET`, `ALLOW_PREVIEW_FALLBACK=false`, and `CLIENT_ORIGIN` to the Netlify site URL.
4. In Netlify, set `VITE_API_URL=https://<your-api-host>/api` and redeploy the client.
5. The API's `CLIENT_ORIGIN` must exactly match the Netlify origin for credentialed requests. Do not put database credentials in Netlify's public frontend environment.

Deploying only the ZIP to Netlify will display the UI, but API features will not work until the backend is hosted and `VITE_API_URL` is configured.

## Tests and verification

```bash
npm test                 # deterministic domain/unit/provider/location tests
npm run test:mongo       # actual MongoDB engine integration smoke test
npm run test:browser     # Playwright UI smoke test; start the app first
node scripts/browser-workflows.mjs  # acceptance, consent, location, messages, admin
npm run test:location-browser  # city-only rejection, shared locality, GPS, skill tags
npm run test:auth-flow       # registration, password errors, cookie-blocked login/reload
```

`test:mongo` uses `mongodb-memory-server` as a **test-only actual MongoDB engine**. It is not the application's preview fallback and does not claim to be a local persistent database. The first run may download the MongoDB binary.

For Playwright on a new machine:

```bash
npx playwright install chromium
```

Browser screenshots default to `/tmp/helpgrid-qa` and `/tmp/helpgrid-qa-workflows`; set `HELPGRID_QA_DIR` to change the location. Set `HELPGRID_URL` if the client is not on port 5173.

## Migrate local MongoDB to Atlas later

1. Back up the local `helpgrid` database with `mongodump`.
2. Create an Atlas cluster and a restricted database user. Configure network access carefully.
3. Restore the backup with `mongorestore` into the Atlas `helpgrid` database.
4. Set the deployment's `MONGODB_URI` to the Atlas connection string through the host's secret settings.
5. Keep local and production `.env` files separate, verify `/api/health`, and test authorization/location workflows before switching users over.

Atlas tier limits and region availability change; check current MongoDB documentation before deployment. No Atlas service is required for local development.

## Project map

```text
client/
  src/{api,components,context,pages,styles}
server/
  src/{config,middleware,models,routes,services,utils}
  tests/{core,classifier,location}.test.js
  scripts/mongo-smoke.js
  src/services/location.js
scripts/
  browser-smoke.mjs
  browser-workflows.mjs
  browser-location-registration.mjs
design-system/helpgrid/
docs/DESIGN.md
CLAUDE.md
```

The agreed product rules and security invariants are documented in [`docs/DESIGN.md`](docs/DESIGN.md) and [`CLAUDE.md`](CLAUDE.md). Existing first-revision databases should review [`docs/MIGRATION.md`](docs/MIGRATION.md) before upgrading.
