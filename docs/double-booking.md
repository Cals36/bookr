# How Bookr prevents double bookings

## The problem
Two customers open the same slot and click "Book" at the same moment. A naive server checks "is it free?" for both requests, sees "yes" twice, and inserts two bookings.

## Two layers of protection

**1. A serializable transaction.** `POST /api/bookings` runs the overlap check and the insert inside one database transaction with `Serializable` isolation. The database treats concurrent attempts as if they ran one after the other, so only one can succeed. The losing request gets `409 Conflict`.

Two time ranges overlap when each starts before the other ends: `existing.start < new.end AND existing.end > new.start`. Bookings that only touch (one ends at 10:30, the next starts at 10:30) are allowed. Cancelled bookings keep their row for history but are ignored, so the slot becomes free again.

**2. A PostgreSQL exclusion constraint.** The database itself refuses two confirmed bookings for the same business with overlapping time ranges:

```sql
ALTER TABLE "Booking"
  ADD CONSTRAINT "booking_no_overlap"
  EXCLUDE USING gist (
    "businessId" WITH =,
    tsrange("startsAt", "endsAt") WITH &&
  ) WHERE ("status" = 'CONFIRMED');
```

Even if a bug or a race slipped past the application check, the database would reject the second booking, and the API turns that rejection into the same `409`.

## Busy-database retries
When many requests collide, PostgreSQL aborts some transactions with a serialization error. Those say nothing about the slot, so they are retried (up to 8 times with a short random pause). The retry then sees the winner's booking and answers `409`. If the database stays busy, the answer is `503`.

## How it is tested
`server/tests/booking.test.ts` covers overlaps, back-to-back bookings, opening hours, the 30-minute grid, cancellation, and a concurrency test that fires eight simultaneous requests for one slot. It expects exactly one `201`, no `500` errors, and one confirmed booking in the database.

## Known limits
- Each business is treated as having one provider. Staff members with their own calendars would need the check and the constraint to be per staff member.
