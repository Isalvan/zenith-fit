# Design: Secure Firestore for ZenithFit

**Task Complexity**: Medium
**Design Depth**: Standard

## 1. Problem Statement
The Firestore database is currently in "Test Mode", allowing unrestricted access to anyone with the project ID. This access expires in 4 days. The goal is to implement robust security rules following the "Least Privilege" principle.

## 2. Approach
We will implement Firestore Security Rules (v2) that:
1. Deny all access by default.
2. Allow users to read/write their own data in `user_settings` and `weekly_plans` (where Doc ID = UID).
3. Allow users to read/write their own data in `workouts`, `routines`, and `custom_exercises` (where `userId` field = UID).
4. Use helper functions for cleaner rules.

## 3. Data Model Impact
- `user_settings/{uid}`: Protected by UID.
- `weekly_plans/{uid}`: Protected by UID.
- `workouts/{workoutId}`: Protected by `userId` field.
- `routines/{routineId}`: Protected by `userId` field.
- `custom_exercises/{exerciseId}`: Protected by `userId` field.
- `personalBests/{pbId}`: Protected by `userId` field.

## 4. Security Considerations
- **Authentication**: All requests must be authenticated (`request.auth != null`).
- **Authorization**: Users cannot read or modify other users' data (IDOR prevention).
- **Integrity**: Updates must not allow changing the `userId` of a document.

## 5. Verification Plan
- Validate rules syntax using `firebase_validate_security_rules`.
- Perform manual checks on the logic.
