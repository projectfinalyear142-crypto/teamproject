# HelpGrid verification record

## Automated checks

- `npm test`: 14 domain/unit/provider/location/auth tests passing, including HTTPS preview cookie behavior., including valid and invalid OpenAI-compatible responses, shared-locality reuse, GPS visibility, city-only rejection, and free-text skill matching.
- `npm run test:mongo`: actual MongoDB engine smoke test passing; health reports `database=mongodb`, `persistent=true`; registration/login community stability, shared-locality reuse, city-only rejection, consent, acceptance, reporting, and admin guards verified.
- `npm run build`: Vite production build passing.
- Playwright browser smoke: landing, login, dashboard, request creation/classification, resources, profile, registration/location update, and mobile viewport passing without application errors. Responsive overflow checks passed at 375, 768, 1024, and 1440 px.
- `npm run test:location-browser`: city-only rejection, shared-locality registration/reuse, GPS individual-community creation, and free-text skill tags passing.
- `npm run test:auth-flow`: registration/token retrieval, localStorage token storage, wrong-password errors, cookie-blocked login, and full-reload session restoration passing.
- `node scripts/browser-workflows.mjs`: helper acceptance/start, requester consent, gated exact-location view, participant messaging, and admin queue passing without application errors.

## Manual security probes

- Public request responses contain no latitude, longitude, or centre fields.
- General-only helpers cannot accept skilled requests.
- Out-of-radius users cannot discover the seeded central requests.
- Exact location is denied before consent, after revocation, and after cancellation.
- A non-accepted user receives 403 from the report endpoint.
- The accepted helper can report after cancellation because the acceptance record is retained.
- A non-requester cannot cancel a request.

## Environment note

The hosted preview is configured with a real local MongoDB process and should report `database=mongodb`, `persistent=true`. The in-memory repository is disabled by default and remains only an explicit development fallback. The separate MongoDB smoke test verifies the real Mongoose path against an actual MongoDB engine.
