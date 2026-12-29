# HelpGrid — product and engineering plan

## Product decision

HelpGrid connects people who need assistance with nearby people who choose to help, and separately supports borrowing, lending, and requesting resources. This is a functional MVP, not a static mockup.

### Dual-community rule (current decision)

HelpGrid supports recognized shared localities and individual GPS communities. A user has one current community membership, but the two creation methods have different visibility rules.

- **Known locality:** registration searches a geocoding service for a specific residential locality, neighbourhood, or village. The server verifies the selected place, stores its centre and GeoJSON/bounding-box boundary, and reuses one shared community for the same canonical locality. City-only selections are rejected.
- **GPS:** registration creates one individual community centred on the user's coordinates with a 2,000 m radius. This is the fallback for remote or unmapped places.
- Login retrieves the existing community; it never creates another.
- A confirmed location update associates with the selected shared locality or updates/reuses the user's individual community. It never changes a shared locality for other members.
- A locality request is visible only to users with the same shared `communityId` and matching contribution preferences.
- An individual GPS request is visible only to users with GPS coordinates within 2,000 m of the requester's centre and matching contribution preferences.
- The requester is always excluded from helper matching and notifications.
- Resource discovery follows the same applicable community rule, but does not use contribution preferences.
- All distance, membership, and authorization checks run on the server. Frontend filtering is presentation only.
- A geocoded locality centre is stored as `locality_center`, never treated as an exact home coordinate. Exact sharing requires a GPS-precision private location.

## Architecture

- **Client:** React + Vite, React Router, Lucide icons, custom CSS design system.
- **Server:** Node.js + Express, REST API under `/api`, cookie-based JWT authentication, bcrypt password hashing, Zod-compatible explicit validation helpers.
- **Database:** MongoDB + Mongoose through `MONGODB_URI`. Local database name: `helpgrid`.
- **Database default:** persistent MongoDB is required by default. An explicitly labelled in-memory repository exists only as an opt-in development escape hatch (`ALLOW_PREVIEW_FALLBACK=true`); it is never selected silently and production requires MongoDB.
- **Authentication:** login/register return a JWT session token stored in `localStorage` and attached as a Bearer token on subsequent API requests. Secure HttpOnly cookies remain enabled as a second mechanism.
- **AI:** configurable OpenAI-compatible Chat Completions endpoint. The server requests structured JSON, validates category/type/urgency/confidence and free-text skill tags, and falls back to deterministic keyword classification when the provider is absent, unavailable, times out, or returns invalid output.
- **Geocoding:** configurable Nominatim-compatible service through `GEOCODING_BASE_URL`; locality text only is sent externally. Recognized localities store boundaries; GPS coordinates are never sent to the geocoder.
- **Development:** Vite proxies `/api` to Express. Production Express serves the built client.

## Privacy and authorization invariants

1. Private coordinates live in `PrivateLocations` and individual community centres, never in public request/resource responses. Shared locality boundaries are used for membership/visibility but are not exposed as home coordinates.
2. Public cards expose an area label and approximate distance language, not coordinates.
3. Exact request location is returned only to the accepted helper, only for an active accepted/in-progress request, and only with unrevoked, unexpired consent.
4. Every private-location access writes an audit event without coordinate values.
5. Only the requester can grant/revoke consent or confirm completion.
6. Only an eligible nearby helper can accept an open request; acceptance is atomic to prevent two helpers winning the race.
7. Acceptance records are retained after completion/cancellation. Only the accepted helper can report that request, including afterward.
8. Reports are allegations. Admin actions are explicit and recorded in moderation history; no automatic punishment from a report or AI flag.
9. Messages are restricted to the requester and accepted helper. Admin routes require the admin role.
10. Secrets and connection strings are environment-only; `.env` files are ignored.

## Main collections

Users, Communities, PrivateLocations, Requests, Acceptances, LocationConsents, LocationAccessAudits, Resources, ResourceInterests, Messages, Notifications, Reviews, Reports, ModerationHistory.

## API slices

- `/auth`: register, login, logout, me
- `/users/me`: profile, contributions, own location/community
- `/ai`: classify-request
- `/location`: pre-registration locality search and geocoding fallback guidance
- `/requests`: CRUD-like lifecycle, discovery, acceptance, consent, private location, messages, reviews, reports
- `/resources`: discovery, ownership, interest
- `/notifications`: list and mark read
- `/admin`: moderation queue, report decisions, overview
- `/health`: server/database mode and persistence truth

## Delivery phases

1. Repository, environment templates, health route, client shell, design tokens.
2. Auth, individual communities, private locations, contribution preferences.
3. Request creation, AI/fallback classification, server-side Haversine visibility, matching, acceptance.
4. Consent, private-location audit, lifecycle, messages, notifications, reviews.
5. Resources and interest workflow.
6. Helper-only reports, admin moderation, audit history.
7. Browser/API verification, security edge cases, responsive UI pass, build, documentation, and push.

## Verification targets

- Users may choose skilled, general, both, or neither and still request help/share resources.
- Skilled and required skills are free-text tags; normalized matching handles common forms without predefined options.
- Multiple active requests are allowed.
- Same-locality members can see eligible locality requests; non-members cannot, even if nearby.
- GPS requests require nearby GPS coordinates; locality-centre-only users cannot enter a GPS circle.
- City-only locality searches are rejected; repeated locality registration reuses one community.
- Login does not duplicate communities; location updates do not mutate other members' shared locality.
- Invalid AI output cannot create arbitrary categories or malformed skill tags.
- Two helpers cannot accept one request.
- Revoked, expired, completed, and cancelled requests deny exact-location access.
- A non-accepted user cannot report; an accepted helper still can after completion/cancellation.
- Preview UI clearly says that its data is non-persistent.
