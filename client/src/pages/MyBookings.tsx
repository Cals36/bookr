import { useCallback, useEffect, useState } from "react";
import { api, Booking, formatDateTime, formatPrice } from "../api";

export default function MyBookings() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ bookings: Booking[] }>("/api/bookings/mine")
      .then((d) => setBookings(d.bookings))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function cancel(id: number) {
    if (!confirm("Cancel this booking?")) return;
    try {
      await api(`/api/bookings/${id}/cancel`, { method: "PATCH" });
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!bookings) return error ? <p className="msg error">{error}</p> : <p>Loading…</p>;

  return (
    <>
      <h1>My bookings</h1>
      {error && <p className="msg error" role="alert">{error}</p>}
      {!bookings.length && <p className="muted">You haven't booked anything yet.</p>}
      <div className="stack">
        {bookings.map((b) => {
          // Only upcoming, still-confirmed bookings can be cancelled.
          const upcoming = b.status === "CONFIRMED" && new Date(b.endsAt) > new Date();
          return (
            <div key={b.id} className="card row">
              <div>
                <strong>{b.service.name}</strong> at {b.business?.name}
                <div className="muted">{formatDateTime(b.startsAt)} · {formatPrice(b.service.priceCents)}</div>
              </div>
              <div>
                <span className={"badge " + b.status.toLowerCase()}>{b.status}</span>
                {upcoming && <button className="secondary" onClick={() => cancel(b.id)}>Cancel</button>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
