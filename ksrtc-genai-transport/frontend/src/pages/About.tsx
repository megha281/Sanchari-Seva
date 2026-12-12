import { PageHead, Notice } from "../components/ui";
import { useLanguage } from "../hooks/useLanguage";

const FUTURE = ["Live bus tracking", "Live ETA", "Live seat availability", "Official online booking integration", "Real-time service alerts", "Voice assistant", "Kannada language support", "Mobile application", "Push notifications"];
export default function About() {
  const { t } = useLanguage();
  return (
    <>
      <PageHead title="About the platform">{t("A public-transport information system that keeps AI answers tied to stored records.")}</PageHead>
      <div className="wrap stack" style={{ paddingBottom: 64 }}>
        <div className="grid grid-2">
          <div className="card"><h3>{t("What it does")}</h3><p>{t("Passengers can search services, explore routes and stops, compare options and plan journeys, with or without an account. Administrators maintain routes, services, stops, schedules and fares, import validated CSV data and review analytics.")}</p></div>
          <div className="card"><h3>{t("How the assistant works")}</h3><p>{t("Your question is parsed on the server, matched against the transportation database, and only the retrieved records are passed to Google Gemini for wording. Replies are checked against those records, and if Gemini is unavailable the system answers directly from the database and says so.")}</p></div>
          <div className="card"><h3>{t("Data honesty")}</h3><p>{t("Sample records are illustrative demonstration data and are not verified KSRTC operating information. Counts of services are supply figures, not passenger demand. Fares appear only where recorded.")}</p></div>
          <div className="card"><h3>{t("Technology")}</h3><p>{t("React, Vite and TypeScript on the front end; FastAPI, SQLAlchemy and SQLite on the back end; pandas for analytics; Google GenAI SDK for Gemini.")}</p></div>
        </div>
        <div className="card"><h3>{t("Future scope (not implemented)")}</h3>
          <p className="muted">{t("These capabilities are not available in this version and are not simulated:")}</p>
          <div className="row">{FUTURE.map((f) => <span key={f} className="badge">{t(f)}</span>)}</div></div>
        <Notice kind="info"><p>{t("Questions about the dataset or API? See the")} <a href="/api/docs">{t("API documentation")}</a>.</p></Notice>
      </div>
    </>
  );
}
