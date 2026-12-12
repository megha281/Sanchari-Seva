import { afterEach, vi } from "vitest";
import { api, setToken } from "../services/api";

afterEach(() => {
  setToken(null);
  vi.restoreAllMocks();
});

test("sharing capability token overrides the signed-in user token", async () => {
  setToken("passenger-jwt");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => ({ status: "active" }),
  } as Response);

  await api.postWithToken("/location-sharing/sessions/session-1/location", "sharing-capability", {
    latitude: 12,
    longitude: 77,
    observed_at: new Date().toISOString(),
    source: "gps",
  });

  const [, options] = fetchMock.mock.calls[0];
  expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer sharing-capability");
  expect(JSON.stringify(options?.body)).not.toContain("passenger-jwt");
});
