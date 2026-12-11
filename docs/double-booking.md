# How Bookr prevents double bookings

## The problem
Two customers open the same slot and click "Book" at the same moment. A naive server checks "is it free?" for both requests, sees "yes" twice, and inserts two bookings.

## The approach
`POST /api/bookings` runs the overlap check and the insert inside one database transaction with `Serializable` isolation. The database treats concurrent attempts as if they ran one after the other, so only one can succeed. The losing request gets `409 Conflict`.

Two time ranges overlap when each starts before the other ends: `existing.start < new.end AND existing.end > new.start`. Bookings that only touch (one ends at 10:30, the next starts at 10:30) are allowed.

Cancelled bookings keep their row for history but are ignored by the check, so the slot becomes free again.

## How it is tested
`server/tests/booking.test.ts` covers overlaps, back-to-back bookings, opening hours, the 30-minute grid, cancellation, and a concurrency test that fires eight simultaneous requests for one slot and expects exactly one `201` and seven `409` responses, with one confirmed booking in the database.

## Known limits and next steps
- A conflict is returned as `409` immediately. A retry could be added for transient serialization failures.
- On PostgreSQL, an exclusion constraint on `(business, time range)` would enforce the rule inside the database itself.
- Each business is treated as having one provider. Staff members with their own calendars would need the check to be per staff member.
