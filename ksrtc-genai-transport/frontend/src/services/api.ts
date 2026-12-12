const BASE = "/api";
const TOKEN_KEY = "ksrtc_token";
let token: string | null = typeof localStorage !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;

export function setToken(t: string | null) {
  token = t;
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage unavailable */ }
}
export const getToken = () => token;

export class ApiError extends Error {
  status: number;
  report?: any;
  constructor(message: string, status: number, report?: any) {
    super(message);
    this.status = status;
    this.report = report;
  }
}

function buildUrl(path: string, params?: Record<string, any>) {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== false) q.set(k, String(v));
  });
  const s = q.toString();
  return `${BASE}${path}${s ? "?" + s : ""}`;
}

export function errorMessage(body: any, status: number): { message: string; report?: any } {
  const d = body?.detail;
  if (typeof d === "string") return { message: d };
  if (d && typeof d === "object" && !Array.isArray(d)) return { message: d.message || "Request failed.", report: d.report };
  if (Array.isArray(d)) return { message: d.map((e: any) => e.msg).join("; ") };
  if (status === 429) return { message: "Too many requests. Please wait a moment and try again." };
  if (status >= 500) return { message: "The server had a problem. Please try again shortly." };
  return { message: "Something went wrong." };
}

async function request<T = any>(method: string, path: string, opts: { params?: Record<string, any>; body?: any; headers?: Record<string, string> } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;
  Object.assign(headers, opts.headers);
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.params), { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError("Cannot reach the server. Check that the backend is running.", 0);
  }
  if (res.status === 204) return undefined as T;
  const ctype = res.headers.get("content-type") || "";
  const body = ctype.includes("json") ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const { message, report } = errorMessage(body, res.status);
    throw new ApiError(message, res.status, report);
  }
  return body as T;
}

export const api = {
  get: <T = any>(path: string, params?: Record<string, any>) => request<T>("GET", path, { params }),
  post: <T = any>(path: string, body?: any) => request<T>("POST", path, { body: body ?? {} }),
  postWithToken: <T = any>(path: string, capabilityToken: string, body?: any) => request<T>("POST", path, {
    body: body ?? {},
    headers: { Authorization: `Bearer ${capabilityToken}` },
  }),
  put: <T = any>(path: string, body?: any) => request<T>("PUT", path, { body }),
  del: <T = any>(path: string) => request<T>("DELETE", path),
  async download(path: string, filename: string, params?: Record<string, any>) {
    const res = await fetch(buildUrl(path, params), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new ApiError("Download failed.", res.status);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

export function downloadText(filename: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
