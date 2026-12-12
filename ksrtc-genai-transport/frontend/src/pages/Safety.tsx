import { AlertTriangle, PhoneCall, ShieldCheck } from "lucide-react";
import { Notice, PageHead } from "../components/ui";
import { useLanguage } from "../hooks/useLanguage";

export default function Safety() {
  const { t } = useLanguage();

  return (
    <>
      <PageHead title="Alerts & Safety">
        {t("Practical safety guidance for planning and taking a bus journey.")}
      </PageHead>
      <section className="wrap stack" style={{ paddingBottom: 64 }}>
        <Notice kind="info">
          <p><strong>{t("Live alert status")}</strong> {t("Real-time service and safety alerts are not available in this app. Check with the bus operator for current updates.")}</p>
        </Notice>
        <div className="grid grid-2">
          <article className="card stack">
            <div className="row"><AlertTriangle size={22} aria-hidden="true" /><h2 style={{ fontSize: "1.5rem", margin: 0 }}>{t("In an emergency")}</h2></div>
            <p>{t("Call India's emergency number 112 if there is an immediate threat or urgent need for help. You can also alert the driver or bus staff when it is safe to do so.")}</p>
            <a className="btn btn-dark" href="tel:112"><PhoneCall size={17} /> {t("Call emergency services")} · 112</a>
          </article>
          <article className="card stack">
            <div className="row"><ShieldCheck size={22} aria-hidden="true" /><h2 style={{ fontSize: "1.5rem", margin: 0 }}>{t("Before you travel")}</h2></div>
            <ul className="safety-list">
              <li>{t("Confirm your service, boarding point and travel details with the bus operator.")}</li>
              <li>{t("Keep valuables and travel documents secure and with you.")}</li>
              <li>{t("Share your journey details with someone you trust.")}</li>
            </ul>
          </article>
        </div>
        <article className="card stack">
          <h2 style={{ fontSize: "1.5rem" }}>{t("While on the bus")}</h2>
          <ul className="safety-list">
            <li>{t("Follow instructions from the driver and bus staff, and do not distract the driver.")}</li>
            <li>{t("Use handrails when boarding or moving through the bus, and keep aisles clear.")}</li>
            <li>{t("If you notice a safety concern, tell bus staff or contact emergency services if there is immediate danger.")}</li>
          </ul>
        </article>
      </section>
    </>
  );
}
