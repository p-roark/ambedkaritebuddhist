import { and, eq, isNotNull, ne, or } from 'drizzle-orm';
import { users } from '@/db/schema';

/**
 * Who counts as a member in admin lists: people who joined with an invite,
 * plus admins and leaders. Accounts that only signed in (no invite) are not
 * members and are blocked from the site, so they don't appear in Members,
 * the voters' list or the Commissioner picker.
 */
export function isListedMember() {
  return and(
    ne(users.role, 'STUDENT'),
    or(isNotNull(users.referredBy), eq(users.role, 'ADMIN'), eq(users.role, 'LEADER')),
  );
}
