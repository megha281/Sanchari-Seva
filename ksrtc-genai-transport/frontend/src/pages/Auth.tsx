import { FormEvent, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { PageHead } from "../components/ui";
import { useLanguage } from "../hooks/useLanguage";

export function Login() {
  const { t } = useLanguage();
  const { user, login, register } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as any;
  const toast = useToast();
  const [mode, setMode] = useState<"login" | "register">(loc.pathname === "/register" ? "register" : "login");
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={loc.state?.from || "/account"} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (mode === "register" && !f.name.trim()) x.name = t("Enter your name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) x.email = t("Enter a valid email address.");
    const phoneDigits = f.phone.replace(/\D/g, "").length;
    if (mode === "register" && (!/^[+\d][\d\s().-]{6,18}\d$/.test(f.phone.trim()) || phoneDigits < 8 || phoneDigits > 15)) {
      x.phone = t("Enter a valid phone number.");
    }
    if (mode === "register" && !(f.password.length >= 8 && /[A-Za-z]/.test(f.password) && /\d/.test(f.password))) x.password = t("Use 8+ characters with at least one letter and one number.");
    if (mode === "login" && !f.password) x.password = t("Enter your password.");
    setErr(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    try {
      if (mode === "login") await login(f.email, f.password); else await register(f.name.trim(), f.email, f.phone.trim(), f.password);
      toast.success(t(mode === "login" ? "Signed in." : "Account created."));
      nav(loc.state?.from || "/account");
    } catch (e: any) { setErr({ form: e.message }); } finally { setBusy(false); }
  };
  const field = (k: "name" | "email" | "phone" | "password", label: string, type = "text", auto?: string) => (
    <div className="field"><label htmlFor={`au-${k}`}>{label}</label>
      <input id={`au-${k}`} className="input" type={type} autoComplete={auto} required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={!!err[k]} />
      {err[k] && <span className="field-error">{err[k]}</span>}</div>);
  return (
    <>
      <PageHead title={mode === "login" ? "Sign in" : "Create your account"}>{t("An account lets you keep saved routes, recent searches and travel preferences. Searching works without one.")}</PageHead>
      <div className="wrap" style={{ paddingBottom: 64, maxWidth: 520 }}>
        <form className="card stack" onSubmit={submit} noValidate>
          {err.form && <div className="notice error" role="alert"><p>{err.form}</p></div>}
          {mode === "register" && field("name", t("Name"), "text", "name")}
          {field("email", t("Email"), "email", "email")}
          {mode === "register" && field("phone", t("Contact phone"), "tel", "tel")}
          {field("password", t("Password"), "password", mode === "login" ? "current-password" : "new-password")}
          <button className="btn btn-dark" disabled={busy}>{busy ? t("Please wait…") : mode === "login" ? t("Sign in") : t("Create account")}</button>
          <p className="muted" style={{ margin: 0 }}>{t(mode === "login" ? "New here?" : "Already registered?")} <button type="button" className="link-btn" onClick={() => { const next = mode === "login" ? "register" : "login"; setMode(next); nav(next === "register" ? "/register" : "/login", { replace: true }); setErr({}); }}>{t(mode === "login" ? "Create an account" : "Sign in")}</button></p>
          <p className="hint" style={{ margin: 0 }}>{t("Administrator accounts are created by the site owner with a command-line script, not through this form.")} <Link to="/about">{t("About")}</Link></p>
        </form>
      </div>
    </>
  );
}
