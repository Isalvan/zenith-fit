# Strava Integration Task

## Progress
- [x] Create `.github/scripts/package.json` with `firebase-admin` dependency.
- [x] Create `.github/scripts/sync_strava.js` to fetch new Strava access token and activities, and write to Firestore.
- [x] Ensure idempotency with document ID `strava_${activity.id}` and `sessionType: 'cardio'`.
- [x] Create `.github/workflows/strava-sync.yml` to run the script on schedule (0 23 * * *) and `workflow_dispatch`.
- [x] Update `src/components/ProfileView.jsx` to show "Strava Sync: Activo (vía GitHub Actions)" label integrated visually.

All requested steps have been successfully completed.
