import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, LogIn, ShieldCheck } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { LANGUAGES, useLanguage } from "../hooks/useLanguage";

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#101820" />
      <path d="M9 22 L16 10 L23 22" fill="none" stroke="#C7F36B" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 5" />
      <circle cx="9" cy="22" r="3" fill="#C7F36B" /><circle cx="23" cy="22" r="3" fill="#BBD7F0" />
    </svg>
  );
}

const LINKS = [
  ["/", "Home"],
  ["/booking", "Book tickets"],
  ["/assistant", "AI Assistant"], ["/search", "Search Buses"], ["/routes", "Route Explorer"], ["/tracking", "Live Tracking"],
  ["/safety", "Alerts & Safety"],
];

export default function PublicLayout({ children }: { children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { user, isAdmin, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    setOpen(false);
    if (loc.hash) document.getElementById(decodeURIComponent(loc.hash.slice(1)))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [loc.pathname, loc.hash]);
  return (
    <>
      <a className="skip" href="#main">{t("Skip to content")}</a>
      <header className="site-header">
        <div className="wrap nav">
          <Link to="/" className="brand"><BrandMark /> SANCHARI SEVA</Link>
          <button className="btn btn-ghost btn-icon nav-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="site-nav" aria-label={t(open ? "Close menu" : "Open menu")}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
          <nav id="site-nav" className={`nav-links ${open ? "open" : ""}`} aria-label={t("Main navigation")}>
            {LINKS.map(([to, label]) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>{t(label)}</NavLink>)}
            <label className="sr-only" htmlFor="language-select">{t("Language")}</label>
            <select id="language-select" className="input language-select" value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)} aria-label={t("Language")}>
              {LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
            {isAdmin && <NavLink to="/admin" className={({ isActive }) => (isActive ? "active" : "")}><ShieldCheck size={15} style={{ verticalAlign: "-2px" }} /> {t("Admin")}</NavLink>}
            {user ? (
              <>
                <NavLink to="/account" className={({ isActive }) => (isActive ? "active" : "")}>{t("Profile")}</NavLink>
                <button className="nav-a" onClick={async () => { await logout(); nav("/"); }}>{t("Sign out")}</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-dark btn-sm"><LogIn size={16} /> {t("Sign in")}</Link>
                <Link to="/register" className="btn btn-ghost btn-sm">{t("Sign up")}</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main">{children ?? <Outlet />}</main>
      <footer className="site-footer">
        <div className="wrap">
          <div className="footer-grid">
            <div>
              <div className="brand" style={{ color: "#f7f5ef", marginBottom: 12 }}><BrandMark /> SANCHARI SEVA</div>
              <p style={{ color: "#b8c2cc" }}>{t("GenAI-Based Smart Public Transportation Assistant and Transportation Analytics System, focused on KSRTC and public bus information.")}</p>
            </div>
            <div><h3>{t("Explore")}</h3><ul>{LINKS.map(([to, l]) => <li key={to}><Link to={to}>{t(l)}</Link></li>)}</ul></div>
            <div><h3>{t("Platform")}</h3><ul><li><Link to="/about">{t("About the platform")}</Link></li><li><Link to="/account">{t("Passenger account")}</Link></li><li><a href="/api/docs">{t("API documentation")}</a></li></ul></div>
          </div>
          <p className="footer-note">{t("Information shown comes from the dataset loaded into this installation. Sample records are illustrative demo data and are not verified current KSRTC operating information. This site does not provide official live bus tracking, seat availability or ticket booking.")}</p>
        </div>
      </footer>
    </>
  );
}
