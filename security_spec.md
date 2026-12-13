# SHRUTI Firestore Security Specification

## 1. Data Invariants
1. **Strict PII Isolation**: Customer profiles (`/users/{userId}`) contain emails and subscription states. Only the owning user (`request.auth.uid == userId`) or an authorized Admin (`isAdmin()`) may `get` a profile. Only Admins may `list` `/users`.
2. **No Self-Assigned Roles or Subscriptions**: Customers creating `/users/{userId}` must start with `activePlan == 'free'` and cannot modify `activePlan` or `subscriptionExpiry` directly via client Firestore updates; only `isAdmin()` (or server-verified Razorpay flows) may elevate plans.
3. **Separate Admin RBAC**: Admin access is gated by `/admin_users/{uid}` or the verified bootstrap administrator email (`armanmandal9098@gmail.com` with `email_verified == true`). Customers can never create, update, or delete `/admin_users`, `/books`, `/books/{bookId}/chapters`, `/categories`, `/plans`, or `/homepage_sections`.
4. **Published-Only Catalogue Reads**: Public queries and document reads on `/books` and `/books/{bookId}/chapters` only return records where `status == 'published'` unless the caller is an Admin.
5. **Language Separation & Schema Integrity**: Every `/books/{bookId}` write enforces strict key allowlists (`hasAll` / `hasOnly`), string length bounds, and valid enums (`english`, `bengali`, `hindi`).
6. **Personal Library Isolation**: `/users/{userId}/library`, `listening_progress`, `reading_progress`, `bookmarks`, and `notifications` are strictly scoped to `request.auth.uid == userId`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Authenticated customer attempts `setDoc(doc(db, 'admin_users', uid), { uid, email, role: 'super_admin' })` -> `PERMISSION_DENIED`.
2. **Free-to-Premium Plan Spoof on Signup**: Customer creates `/users/{uid}` with `{ activePlan: 'premium' }` -> `PERMISSION_DENIED`.
3. **Plan Upgrade Tampering**: Customer updates `/users/{uid}` changing `activePlan` from `'free'` to `'gold'` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile**: Customer updates `/users/{uid}` injecting `{ isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Customer A calls `getDoc(doc(db, 'users', customerBUid))` -> `PERMISSION_DENIED`.
6. **Customer User Directory Scrape**: Customer calls `getDocs(collection(db, 'users'))` -> `PERMISSION_DENIED`.
7. **Unverified Admin Email Spoof**: User with `email: 'armanmandal9098@gmail.com'` and `email_verified: false` tries to publish a book in `/books` -> `PERMISSION_DENIED`.
8. **Draft Book Leak**: Customer queries `/books` without `where('status', '==', 'published')` -> `PERMISSION_DENIED`.
9. **Unauthorized Book Creation**: Non-admin customer writes a book document to `/books/{bookId}` -> `PERMISSION_DENIED`.
10. **ID Poisoning Attack**: Attacker writes to `/users/{uid}/bookmarks/../../evil` or an ID > 128 chars -> `PERMISSION_DENIED`.
11. **Payment Forgery**: Customer creates `/payments/{id}` claiming another user's `userId` or invalid `amountInr` -> `PERMISSION_DENIED`.
12. **Cross-User Progress Overwrite**: Customer A writes to `/users/{customerBUid}/listening_progress/{bookId}` -> `PERMISSION_DENIED`.
