# Dual-community migration notes

The first MVP revision stored every community as an individual community. The dual-community revision adds `communityType`, shared locality metadata/boundaries, and coordinate precision.

For a fresh local database no migration is needed. For an existing database from the first revision:

1. **Back up first** with `mongodump --db helpgrid`.
2. Set existing communities to `communityType: "individual"` and existing private locations to `precision: "gps"` after reviewing the data.
3. Remove `localityKey: null` from individual communities (`$unset`) so the unique partial locality index only contains real locality keys.
4. The first revision's single-field unique `ownerId_1` index must be replaced by the new partial individual-owner index. Do this deliberately in a maintenance window after the backup; do not drop indexes on a live production database without a plan.
5. Start the updated server and verify the new indexes, registration, login, and location updates in a staging database first.
6. Users who want a shared locality should select it through the updated profile location flow. Do not infer a shared locality from an old home coordinate without a verified geocoding result.

The application never creates a replacement community during login. Migration and location updates must preserve the existing individual community for each user and must not mutate a shared locality for other members.
