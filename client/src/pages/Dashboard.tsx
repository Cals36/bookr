import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, Booking, Business, DAY_NAMES, formatDateTime, formatPrice, minutesToTime, Service } from "../api";

// What the business form collects. Times stay as "HH:MM" text because that is what the API expects.
type BusinessInput = { name: string; description: string; opensAt: string; closesAt: string; openDays: number[] };

export default function Dashboard() {
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ businesses: Business[] }>("/api/businesses/mine")
      .then((d) => setBusinesses(d.businesses))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  // Returns true on success so the form knows whether to clear itself.
  async function createBusiness(values: BusinessInput) {
    setError("");
    try {
      await api("/api/businesses", { method: "POST", body: values });
      load();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }

  if (!businesses) return error ? <p className="msg error">{error}</p> : <p>Loading…</p>;

  return (
    <>
      <h1>Owner dashboard</h1>
      {error && <p className="msg error" role="alert">{error}</p>}
      {businesses.map((b) => <BusinessPanel key={b.id} business={b} onChange={load} />)}

      <h2>Add a business</h2>
      <div className="card">
        <BusinessForm submitLabel="Create business" onSubmit={createBusiness} />
      </div>
    </>
  );
}

// One form used for both creating and editing a business. With `initial` it starts filled in.
function BusinessForm({ initial, submitLabel, onSubmit, onCancel }: {
  initial?: Business;
  submitLabel: string;
  onSubmit: (values: BusinessInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const days = initial ? initial.openDays.split(",").map(Number) : [1, 2, 3, 4, 5];

  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Grab the form now: React clears e.currentTarget once the await below finishes.
    const form = e.currentTarget;
    const f = new FormData(form);
    const ok = await onSubmit({
      name: String(f.get("name")),
      description: String(f.get("description") ?? ""),
      opensAt: String(f.get("opensAt")),
      closesAt: String(f.get("closesAt")),
      openDays: f.getAll("day").map(Number),
    });
    if (ok && !initial) form.reset();
  }

  return (
    <form onSubmit={handle} className="stack">
      <input name="name" placeholder="Business name" defaultValue={initial?.name} required />
      <input name="description" placeholder="Short description" defaultValue={initial?.description} />
      <div className="row">
        <label>Opens <input name="opensAt" type="time" defaultValue={initial ? minutesToTime(initial.opensAt) : "09:00"} required /></label>
        <label>Closes <input name="closesAt" type="time" defaultValue={initial ? minutesToTime(initial.closesAt) : "17:00"} required /></label>
      </div>
      <div className="days">
        {DAY_NAMES.map((name, d) => (
          <label key={d}><input type="checkbox" name="day" value={d} defaultChecked={days.includes(d)} /> {name}</label>
        ))}
      </div>
      <div>
        <button type="submit">{submitLabel}</button>
        {onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

// One business: its details, services, and the bookings customers have made.
function BusinessPanel({ business, onChange }: { business: Business; onChange: () => void }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState("");
  const [editingBusiness, setEditingBusiness] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);

  const loadBookings = useCallback(() => {
    api<{ bookings: Booking[] }>(`/api/businesses/${business.id}/bookings`)
      .then((d) => setBookings(d.bookings))
      .catch((e) => setError(e.message));
  }, [business.id]);
  useEffect(loadBookings, [loadBookings]);

  // Runs an API call, shows any error from the server (such as "has bookings"), and refreshes on success.
  async function run(action: () => Promise<unknown>, after: () => void) {
    setError("");
    try {
      await action();
      after();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function deleteBusiness() {
    if (!confirm(`Delete ${business.name}? This can't be undone.`)) return;
    run(() => api(`/api/businesses/${business.id}`, { method: "DELETE" }), onChange);
  }

  // The API stores whole cents, so convert rand to cents here (R150.00 becomes 15000).
  const toCents = (value: FormDataEntryValue | null) => Math.round(parseFloat(String(value)) * 100);

  function addService(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    run(
      () => api(`/api/businesses/${business.id}/services`, {
        method: "POST",
        body: { name: f.get("name"), durationMin: Number(f.get("durationMin")), priceCents: toCents(f.get("price")) },
      }),
      () => {
        form.reset();
        onChange();
      },
    );
  }

  function saveService(e: FormEvent<HTMLFormElement>, service: Service) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(
      () => api(`/api/services/${service.id}`, {
        method: "PATCH",
        body: { name: f.get("name"), durationMin: Number(f.get("durationMin")), priceCents: toCents(f.get("price")) },
      }),
      () => {
        setEditingServiceId(null);
        onChange();
      },
    );
  }

  function deleteService(service: Service) {
    if (!confirm(`Delete ${service.name}?`)) return;
    run(() => api(`/api/services/${service.id}`, { method: "DELETE" }), onChange);
  }

  function cancelBooking(id: number) {
    if (!confirm("Cancel this booking?")) return;
    run(() => api(`/api/bookings/${id}/cancel`, { method: "PATCH" }), loadBookings);
  }

  return (
    <section className="card stack">
      <div className="service-row">
        <h2>{business.name}</h2>
        <div>
          <button className="ghost" onClick={() => setEditingBusiness(!editingBusiness)}>{editingBusiness ? "Close" : "Edit business"}</button>
          <button className="secondary" onClick={deleteBusiness}>Delete business</button>
        </div>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}

      {editingBusiness && (
        <BusinessForm
          initial={business}
          submitLabel="Save changes"
          onSubmit={async (values) => {
            setError("");
            try {
              await api(`/api/businesses/${business.id}`, { method: "PATCH", body: values });
              setEditingBusiness(false);
              onChange();
              return true;
            } catch (err) {
              setError((err as Error).message);
              return false;
            }
          }}
          onCancel={() => setEditingBusiness(false)}
        />
      )}

      <h3>Services</h3>
      {!business.services.length && <p className="muted">No services yet. Add one below so customers can book.</p>}
      <ul className="plain">
        {business.services.map((s) =>
          editingServiceId === s.id ? (
            <li key={s.id}>
              <form onSubmit={(e) => saveService(e, s)} className="row">
                <input name="name" defaultValue={s.name} required />
                <input name="durationMin" type="number" min={5} max={480} step={5} defaultValue={s.durationMin} required />
                <input name="price" type="number" min={0} step="0.01" defaultValue={(s.priceCents / 100).toFixed(2)} required />
                <div>
                  <button type="submit">Save</button>
                  <button type="button" className="ghost" onClick={() => setEditingServiceId(null)}>Cancel</button>
                </div>
              </form>
            </li>
          ) : (
            <li key={s.id} className="service-row">
              <span>{s.name} · {s.durationMin} min · {formatPrice(s.priceCents)}</span>
              <span>
                <button className="ghost" onClick={() => setEditingServiceId(s.id)}>Edit</button>
                <button className="secondary" onClick={() => deleteService(s)}>Delete</button>
              </span>
            </li>
          ),
        )}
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
            {b.status === "CONFIRMED" && <button className="secondary" onClick={() => cancelBooking(b.id)}>Cancel</button>}
          </div>
        </div>
      ))}
    </section>
  );
}
