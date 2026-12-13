// Security Rule Verification Harness for SHRUTI Dirty Dozen Payloads
// Designed for @firebase/rules-unit-testing when running against Firestore Emulator.
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Self-Admin Escalation', path: '/admin_users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Free-to-Premium Plan Spoof on Signup', path: '/users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Plan Upgrade Tampering', path: '/users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow Field Injection on Profile', path: '/users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-User PII Read', path: '/users/{otherUid}', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Customer User Directory Scrape', path: '/users', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Unverified Admin Email Spoof', path: '/books/{bookId}', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Draft Book Leak', path: '/books', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Unauthorized Book Creation', path: '/books/{bookId}', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'ID Poisoning Attack', path: '/users/{uid}/bookmarks/{badId}', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Payment Forgery', path: '/payments/{paymentId}', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Cross-User Progress Overwrite', path: '/users/{otherUid}/listening_progress/{bookId}', expected: 'PERMISSION_DENIED' },
] as const;
