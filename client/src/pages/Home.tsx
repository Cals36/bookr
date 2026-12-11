import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Business, describeDays, formatPrice, minutesToTime } from "../api";

export default function Home() {
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ businesses: Business[] }>("/api/businesses")
      .then((d) => setBusinesses(d.businesses))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="msg error">{error}</p>;
  if (!businesses) return <p>Loading…</p>;

  return (
    <>
      <h1>Book a local service</h1>
      {!businesses.length && <p className="muted">No businesses yet. Owners can add one from their dashboard.</p>}
      <div className="grid">
        {businesses.map((b) => (
          <Link key={b.id} to={"/business/" + b.id} className="card">
            <h2>{b.name}</h2>
            {b.description && <p>{b.description}</p>}
            <p className="muted">
              {describeDays(b.openDays)} · {minutesToTime(b.opensAt)}–{minutesToTime(b.closesAt)}
            </p>
            <ul className="plain">
              {b.services.slice(0, 3).map((s) => (
                <li key={s.id}>{s.name} · {s.durationMin} min · {formatPrice(s.priceCents)}</li>
              ))}
            </ul>
          </Link>
        ))}
      </div>
    </>
  );
}
