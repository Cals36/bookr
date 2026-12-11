import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, Booking, Business, DAY_NAMES, formatDateTime, formatPrice } from "../api";

export default function Dashboard() {
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ businesses: Business[] }>("/api/businesses/mine")
      .then((d) => setBusinesses(d.businesses))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function createBusiness(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    // Grab the form now: React clears e.currentTarget once the await below finishes.
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await api("/api/businesses", {
        method: "POST",
        body: {
          name: f.get("name"),
          description: f.get("description"),
          opensAt: f.get("opensAt"),
          closesAt: f.get("closesAt"),
          openDays: f.getAll("day").map(Number),
        },
      });
      form.reset();
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!businesses) return error ? <p className="msg error">{error}</p> : <p>Loading…</p>;

  return (
    <>
      <h1>Owner dashboard</h1>
      {error && <p className="msg error" role="alert">{error}</p>}
      {businesses.map((b) => <BusinessPanel key={b.id} business={b} onChange={load} />)}

      <h2>Add a business</h2>
      <form onSubmit={createBusiness} className="stack card">
        <input name="name" placeholder="Business name" required />
        <input name="description" placeholder="Short description" />
        <div className="row">
          <label>Opens <input name="opensAt" type="time" defaultValue="09:00" required /></label>
          <label>Closes <input name="closesAt" type="time" defaultValue="17:00" required /></label>
        </div>
        <div className="days">
          {DAY_NAMES.map((name, d) => (
            <label key={d}><input type="checkbox" name="day" value={d} defaultChecked={d >= 1 && d <= 5} /> {name}</label>
          ))}
        </div>
        <button type="submit">Create business</button>
      </form>
    </>
  );
}

// One business: its services, and the bookings customers have made.
function BusinessPanel({ business, onChange }: { business: Business; onChange: () => void }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState("");

  const loadBookings = useCallback(() => {
    api<{ bookings: Booking[] }>(`/api/businesses/${business.id}/bookings`)
      .then((d) => setBookings(d.bookings))
      .catch((e) => setError(e.message));
  }, [business.id]);
  useEffect(loadBookings, [loadBookings]);

  async function addService(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await api(`/api/businesses/${business.id}/services`, {
        method: "POST",
        body: {
          name: f.get("name"),
          durationMin: Number(f.get("durationMin")),
          // The API stores whole cents, so convert rand to cents here (R150.00 becomes 15000).
          priceCents: Math.round(parseFloat(String(f.get("price"))) * 100),
        },
      });
      form.reset();
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function cancel(id: number) {
    if (!confirm("Cancel this booking?")) return;
    try {
      await api(`/api/bookings/${id}/cancel`, { method: "PATCH" });
      loadBookings();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="card stack">
      <h2>{business.name}</h2>
      {error && <p className="msg error" role="alert">{error}</p>}

      <h3>Services</h3>
      {!business.services.length && <p className="muted">No services yet. Add one below so customers can book.</p>}
      <ul className="plain">
        {business.services.map((s) => (
          <li key={s.id}>{s.name} · {s.durationMin} min · {formatPrice(s.priceCents)}</li>
        ))}
      </ul>
      <form onSubmit={addService} className="row">
        <input name="name" placeholder="Service name" required />
        <input name="durationMin" type="number" min={5} max={480} step={5} placeholder="Minutes" required />
        <input name="price" type="number" min={0} step="0.01" placeholder="Price (R)" required />
        <button type="submit">Add service</button>
      </form>

      <h3>Bookings</h3>
      {!bookings.length && <p className="muted">No bookings yet.</p>}
      {bookings.map((b) => (
        <div key={b.id} className="row">
          <div>
            {formatDateTime(b.startsAt)} · {b.service.name}
            <div className="muted">{b.customer?.name} ({b.customer?.email})</div>
          </div>
          <div>
            <span className={"badge " + b.status.toLowerCase()}>{b.status}</span>
            {b.status === "CONFIRMED" && <button className="secondary" onClick={() => cancel(b.id)}>Cancel</button>}
          </div>
        </div>
      ))}
    </section>
  );
}
