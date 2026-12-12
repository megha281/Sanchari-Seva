import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, vi } from "vitest";
import { LanguageProvider } from "../hooks/useLanguage";
import { api } from "../services/api";
import LiveTracking from "../pages/LiveTracking";

vi.mock("../services/api", () => ({ api: { get: vi.fn(), post: vi.fn(), postWithToken: vi.fn() } }));

const routeDetails = {
  id: 1,
  code: "R-1",
  source: "Start",
  destination: "End",
  is_demo: false,
  stops: [
    { sequence: 1, name: "Start", latitude: 12, longitude: 77, distance_from_start_km: 0, offset_minutes: 0 },
    { sequence: 2, name: "Middle", latitude: 12.01, longitude: 77, distance_from_start_km: 1.11, offset_minutes: 10 },
    { sequence: 3, name: "End", latitude: 12.02, longitude: 77, distance_from_start_km: 2.22, offset_minutes: 20 },
  ],
  services: [],
};

function renderTracking() {
  return render(<MemoryRouter><LanguageProvider><LiveTracking /></LanguageProvider></MemoryRouter>);
}

beforeEach(() => {
  let sessionCount = 0;
  vi.clearAllMocks();
  vi.mocked(api.get).mockImplementation((path: string) => Promise.resolve(
    path === "/routes"
      ? { items: [{ id: 1, code: "R-1", source: "Start", destination: "End", is_demo: false }] }
      : path === "/location-sharing/latest"
        ? { status: "no_location_available", location: null }
      : routeDetails,
  ) as never);
  vi.mocked(api.post).mockImplementation((path: string) => Promise.resolve(
    path === "/location-sharing/sessions"
      ? { session_id: `session-${++sessionCount}`, token: `capability-token-${sessionCount}`, bus_number: "KA01AB1234", route_code: "R-1" }
      : { status: "active" },
  ) as never);
  vi.mocked(api.postWithToken).mockResolvedValue({ status: "active" } as never);
});

test("asks before showing the standard journey search and does not request location when the passenger says no", async () => {
  renderTracking();
  expect(screen.getByText("Are you currently travelling on a KSRTC bus?")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "No, search buses" }));
  expect(screen.getByRole("form", { name: "Journey search" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Allow location and start sharing" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Track My Bus Live" })).toBeInTheDocument();
});

test("manual location produces a route-based next-stop estimate without claiming GPS tracking", async () => {
  renderTracking();
  await userEvent.click(screen.getByRole("button", { name: "Yes, I am travelling" }));
  await userEvent.selectOptions(await screen.findByLabelText("Route"), "1");
  await screen.findByText("R-1");
  await userEvent.type(screen.getByLabelText("Bus number to share"), "KA01AB1234");

  await userEvent.click(screen.getByText("Enter your location manually instead"));
  await userEvent.type(screen.getByLabelText("Latitude"), "12.005");
  await userEvent.type(screen.getByLabelText("Longitude"), "77");
  await userEvent.click(screen.getByRole("button", { name: "Use this location" }));

  expect(await screen.findByRole("heading", { name: "Middle" })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith("/location-sharing/sessions", {
    bus_number: "KA01AB1234",
    route_code: "R-1",
  });
  expect(api.postWithToken).toHaveBeenCalledWith(
    "/location-sharing/sessions/session-1/location",
    "capability-token-1",
    expect.objectContaining({ source: "manual", latitude: 12.005, longitude: 77 }),
  );
  expect(screen.queryByText("capability-token-1")).not.toBeInTheDocument();
  expect(screen.getByText(/~5m ·/)).toBeInTheDocument();
  expect(screen.getByText("Passenger-entered location")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Route stops with approximate passenger location" })).toBeInTheDocument();
  expect(screen.getByText(/not historical live bus data/i)).toBeInTheDocument();
});

test("requests device location only after explicit consent and can stop and clear it", async () => {
  const getCurrentPosition = vi.fn();
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition, clearWatch: vi.fn() },
  });
  renderTracking();
  await userEvent.click(screen.getByRole("button", { name: "Yes, I am travelling" }));
  await userEvent.selectOptions(await screen.findByLabelText("Route"), "1");
  await screen.findByText("R-1");
  await userEvent.type(screen.getByLabelText("Bus number to share"), "KA01AB1234");
  expect(getCurrentPosition).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Allow location and start sharing" }));
  await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
  expect(api.post).toHaveBeenCalledWith("/location-sharing/sessions", {
    bus_number: "KA01AB1234",
    route_code: "R-1",
  });
  const success = getCurrentPosition.mock.calls[0][0] as PositionCallback;
  act(() => success({
    coords: { latitude: 12.005, longitude: 77, accuracy: 10 },
    timestamp: Date.now(),
  } as GeolocationPosition));
  expect(await screen.findByText("Passenger-shared GPS · approximate bus proxy")).toBeInTheDocument();
  await waitFor(() => expect(api.postWithToken).toHaveBeenCalledWith(
    "/location-sharing/sessions/session-1/location",
    "capability-token-1",
    expect.objectContaining({ source: "gps", latitude: 12.005, longitude: 77 }),
  ));

  await userEvent.click(await screen.findByRole("button", { name: "Stop Sharing" }));
  await waitFor(() => expect(screen.queryByText("Live device GPS")).not.toBeInTheDocument());
  expect(api.postWithToken).toHaveBeenCalledWith(
    "/location-sharing/sessions/session-1/stop",
    "capability-token-1",
  );
  await userEvent.click(screen.getByRole("button", { name: "Allow location and start sharing" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(2));
  const secondSuccess = getCurrentPosition.mock.calls[1][0] as PositionCallback;
  act(() => secondSuccess({
    coords: { latitude: 12.006, longitude: 77, accuracy: 10 },
    timestamp: Date.now(),
  } as GeolocationPosition));
  await waitFor(() => expect(api.postWithToken).toHaveBeenCalledWith(
    "/location-sharing/sessions/session-2/location",
    "capability-token-2",
    expect.objectContaining({ source: "gps", latitude: 12.006, longitude: 77 }),
  ));
});

test("track section reports when no passenger has shared a location", async () => {
  renderTracking();
  await userEvent.selectOptions(screen.getByLabelText("Search by"), "route_code");
  await userEvent.type(screen.getByLabelText("Route number"), "R-1");
  await userEvent.click(screen.getByRole("button", { name: "Track bus" }));
  expect(await screen.findByText(/No location available for this bus yet/)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/location-sharing/latest", { route_code: "R-1" });
});

test("clears the previous bus result as soon as a new search is entered", async () => {
  let lookups = 0;
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path === "/routes") return Promise.resolve({ items: [{ id: 1, code: "R-1", source: "Start", destination: "End", is_demo: false }] }) as never;
    if (path === "/location-sharing/latest") {
      lookups += 1;
      return Promise.resolve(lookups === 1 ? {
        status: "live",
        location: {
          bus_number: "KA01AB1234",
          route_code: "R-1",
          latitude: 12,
          longitude: 77,
          timestamp: new Date().toISOString(),
          source: "gps",
        },
      } : { status: "no_location_available", location: null }) as never;
    }
    return Promise.resolve(routeDetails) as never;
  });

  renderTracking();
  await userEvent.type(screen.getByLabelText("Bus number"), "KA01AB1234");
  await userEvent.click(screen.getByRole("button", { name: "Track bus" }));
  expect(await screen.findByText("12.00000, 77.00000")).toBeInTheDocument();

  const search = screen.getByLabelText("Bus number");
  await userEvent.clear(search);
  expect(screen.queryByText("12.00000, 77.00000")).not.toBeInTheDocument();
  await userEvent.type(search, "OTHER");
  await userEvent.click(screen.getByRole("button", { name: "Track bus" }));
  expect(await screen.findByText(/No location available for this bus yet/)).toBeInTheDocument();
  expect(screen.queryByText("12.00000, 77.00000")).not.toBeInTheDocument();
});
