import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, Business, describeDays, formatPrice, formatTime, minutesToTime, today } from "../api";
import { useAuth } from "../auth";

export default function BusinessPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [business, setBusiness] = useState<Business | null>(null);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [slots, setSlots] = useState<string[]>([]);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    api<{ business: Business }>("/api/businesses/" + id)
      .then((d) => {
        setBusiness(d.business);
        setServiceId(d.business.services[0]?.id ?? null);
      })
      .catch((e) => setMessage({ kind: "error", text: e.message }));
  }, [id]);

  // Reload free slots whenever the service or date changes, and again after a failed booking.
  const loadSlots = useCallback(async () => {
    if (!serviceId) return setSlots([]);
    try {
      const d = await api<{ slots: string[] }>(`/api/businesses/${id}/availability?serviceId=${serviceId}&date=${date}`);
      setSlots(d.slots);
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message });
    }
  }, [id, serviceId, date]);
  useEffect(() => { loadSlots(); }, [loadSlots]);

  async function book(startsAt: string) {
    setMessage(null);
    // Remember this page so logging in sends the customer straight back here.
    if (!user) return navigate("/login", { state: { from: "/business/" + id } });
    if (user.role !== "CUSTOMER") {
      return setMessage({ kind: "info", text: "Only customer accounts can book. Log in with a customer account." });
    }
    try {
      await api("/api/bookings", { method: "POST", body: { serviceId, startsAt } });
      navigate("/my-bookings");
    } catch (e) {
      // Most likely a 409: someone else took the slot first. Refresh so the list is accurate.
      setMessage({ kind: "error", text: (e as Error).message });
      loadSlots();
    }
  }

  if (!business) return message ? <p className="msg error">{message.text}</p> : <p>Loading…</p>;

  return (
    <>
      <h1>{business.name}</h1>
      {business.description && <p>{business.description}</p>}
      <p className="muted">
        Open {describeDays(business.openDays)}, {minutesToTime(business.opensAt)}–{minutesToTime(business.closesAt)}
      </p>

      {!business.services.length ? (
        <p className="muted">This business hasn't added any services yet.</p>
      ) : (
        <div className="stack">
          <label>
            Service
            <select value={serviceId ?? ""} onChange={(e) => setServiceId(Number(e.target.value))}>
              {business.services.map((s) => (
                <option key={s.id} value={s.id}>{s.name} · {s.durationMin} min · {formatPrice(s.priceCents)}</option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} />
          </label>

          <h2>Available times</h2>
          {slots.length ? (
            <div className="slots">
              {slots.map((s) => (
                <button key={s} onClick={() => book(s)}>{formatTime(s)}</button>
              ))}
            </div>
          ) : (
            <p className="muted">No free times on this date. Try another day.</p>
          )}
        </div>
      )}
      {message && <p className={"msg " + message.kind} role="alert">{message.text}</p>}
    </>
  );
}
