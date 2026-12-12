import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useTravelData } from "../hooks/useTravelData";
import { useToast } from "../hooks/useToast";
import { fmtStamp, PERIODS } from "../services/format";
import { EmptyState, ErrorNotice, PageHead, Skeleton, SkeletonList } from "../components/ui";
import { useLanguage } from "../hooks/useLanguage";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";

export default function Account() {
  const { t } = useLanguage();
  const { user, loading, isAdmin } = useAuth();
  const td = useTravelData();
  const toast = useToast();
  const history = useAsync(
    () => user ? api.get<{ items: BookingHistoryItem[] }>("/me/booking-requests") : Promise.resolve({ items: [] }),
    [user?.id],
  );
  const [p, setP] = useState(td.prefs);
  useEffect(() => setP(td.prefs), [td.prefs]);
  if (loading) return <div className="wrap section"><Skeleton h={160} r={20} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: "/account" }} />;
  return (
    <>
      <PageHead title="Passenger profile" />
      <div className="wrap stack" style={{ paddingBottom: 64 }}>
        <div className="grid grid-2" style={{ alignItems: "start" }}>
          <div className="card stack">
            <h3>{t("Customer details")}</h3>
            <div><span className="label">{t("Name")}</span><div>{user.name}</div></div>
            <div><span className="label">{t("Email")}</span><div>{user.email}</div></div>
            <div><span className="label">{t("Contact phone")}</span><div>{user.phone || t("Not provided")}</div></div>
            <div><span className="label">{t("Role")}</span><div style={{ textTransform: "capitalize" }}>{t(user.role)}</div></div>
            <div className="row"><Link to="/saved" className="btn btn-ghost btn-sm">{t("Saved routes")} ({td.saved.length})</Link>{isAdmin && <Link to="/admin" className="btn btn-dark btn-sm">{t("Admin centre")}</Link>}</div>
          </div>
          <form className="card stack" onSubmit={async (e) => { e.preventDefault(); try { await td.savePrefs(p); toast.success(t("Preferences saved.")); } catch (x: any) { toast.error(x.message); } }}>
            <h3>{t("Travel preferences")}</h3>
            <div className="field"><label htmlFor="pp">{t("Preferred departure period")}</label>
              <select id="pp" className="input" value={p.preferred_period || ""} onChange={(e) => setP({ ...p, preferred_period: e.target.value || null })}>{PERIODS.map((x) => <option key={x.value} value={x.value}>{t(x.label)}</option>)}</select></div>
            <div className="field"><label htmlFor="pr">{t("Rank journey options by")}</label>
              <select id="pr" className="input" value={p.ranking} onChange={(e) => setP({ ...p, ranking: e.target.value })}><option value="fastest">{t("Shortest duration")}</option><option value="fewest_transfers">{t("Fewest transfers")}</option><option value="earliest">{t("Earliest departure")}</option><option value="cheapest">{t("Lowest fare")}</option></select></div>
            <label className="check"><input type="checkbox" checked={p.direct_only} onChange={(e) => setP({ ...p, direct_only: e.target.checked })} /> {t("Prefer direct services only")}</label>
            <div className="field"><label htmlFor="pm">{t("Maximum journey duration (minutes)")}</label>
              <input id="pm" className="input" type="number" min={30} max={2000} value={p.max_duration_min ?? ""} onChange={(e) => setP({ ...p, max_duration_min: e.target.value ? Number(e.target.value) : null })} /></div>
            <button className="btn btn-dark">{t("Save preferences")}</button>
          </form>
        </div>
        <section className="card stack">
          <div>
            <h2 style={{ fontSize: "1.7rem" }}>{t("Bus requests & travel history")}</h2>
            <p className="hint">{t("Requests are not confirmed bookings or tickets. Only requests submitted while signed in appear here.")}</p>
          </div>
          {history.loading && <SkeletonList n={2} h={50} />}
          {history.error && <ErrorNotice message={history.error} />}
          {history.data && history.data.items.length === 0 && !history.loading && (
            <EmptyState title="No travel requests yet" action={<Link className="btn btn-dark btn-sm" to="/booking">{t("Book tickets")}</Link>}>
              Your signed-in booking requests will be listed here.
            </EmptyState>
          )}
          {history.data && history.data.items.length > 0 && (
            <div className="table-wrap">
              <table className="t stackable">
                <thead><tr><th>{t("Journey")}</th><th>{t("Travel date")}</th><th>{t("Passengers")}</th><th>{t("Requested seats")}</th><th>{t("Request status")}</th><th>{t("Requested on")}</th></tr></thead>
                <tbody>{history.data.items.map((item) => (
                  <tr key={item.id}>
                    <td data-label={t("Journey")}>{item.source} → {item.destination}</td>
                    <td data-label={t("Travel date")}>{item.travel_date}</td>
                    <td data-label={t("Passengers")}>{item.passenger_count}</td>
                    <td data-label={t("Requested seats")}>{item.selected_seats.join(", ")}</td>
                    <td data-label={t("Request status")}><span className="badge badge-demo">{t(item.status === "pending" ? "Pending" : item.status)}</span></td>
                    <td data-label={t("Requested on")}>{fmtStamp(item.created_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

type BookingHistoryItem = {
  id: number;
  source: string;
  destination: string;
  travel_date: string;
  passenger_count: number;
  selected_seats: string[];
  status: string;
  created_at: string;
};
