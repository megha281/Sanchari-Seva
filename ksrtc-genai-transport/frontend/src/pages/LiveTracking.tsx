import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bus, LocateFixed, MapPin, Navigation, RefreshCw, ShieldCheck } from "lucide-react";
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { PageHead } from "../components/ui";
import JourneyForm, { JourneyValues } from "../components/JourneyForm";
import { api } from "../services/api";
import { fmtDuration } from "../services/format";
import { projectToRoute, scheduledSpeedKmh, TrackingCoordinate, TrackingStop } from "../services/tracking";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

type RouteOption = {
  id: number;
  code: string;
  source: string;
  destination: string;
  is_demo: boolean;
};

type RouteDetails = RouteOption & {
  stops: (TrackingStop & { sequence: number })[];
  services: { service_no: string }[];
};

type LocationSample = TrackingCoordinate & {
  timestamp: number;
  accuracy: number;
};

type CurrentLocation = TrackingCoordinate & {
  timestamp: number;
  accuracy?: number;
  source: "gps" | "manual";
};

type PredictionRow = {
  elapsed: number;
  progressKm: number;
  remainingKm: number;
  etaMinutes: number | null;
  stopName: string;
};

type ShareSession = {
  session_id: string;
  token: string;
  bus_number: string;
  route_code: string;
};

type SharedLocation = {
  bus_number: string;
  route_code: string;
  latitude: number;
  longitude: number;
  timestamp: string | null;
  source: "gps" | "manual" | null;
};

type SharedLocationResponse = {
  status: "live" | "stale" | "sharing_unavailable" | "no_location_available";
  location: SharedLocation | null;
};

const AXIS_STYLE = { stroke: "#7a8490", fontSize: 11, tickLine: false } as const;
const TOOLTIP_STYLE = {
  contentStyle: { background: "#101820", border: "1px solid #3a4d60", borderRadius: 10, color: "#f7f5ef" },
  itemStyle: { color: "#f7f5ef" },
  labelStyle: { color: "#c7f36b" },
};

function measuredSpeed(samples: LocationSample[], stops: TrackingStop[]) {
  const projections = samples.map((sample) => ({
    sample,
    projection: projectToRoute(sample, stops),
  })).filter((item) => item.projection && item.sample.accuracy <= 120 && item.projection.crossTrackKm <= 5);
  if (projections.length < 3 || projections[projections.length - 1].sample.timestamp - projections[0].sample.timestamp < 20_000) return null;

  const speeds: number[] = [];
  for (let index = 1; index < projections.length; index += 1) {
    const previous = projections[index - 1];
    const current = projections[index];
    const elapsedHours = (current.sample.timestamp - previous.sample.timestamp) / 3_600_000;
    const progress = current.projection!.progressKm - previous.projection!.progressKm;
    const speed = progress / elapsedHours;
    if (elapsedHours > 0 && speed >= 2 && speed <= 100) speeds.push(speed);
  }
  if (!speeds.length) return null;
  speeds.sort((a, b) => a - b);
  return speeds[Math.floor(speeds.length / 2)];
}

function TrackingMap({ stops, location, nextStopIndex, crossTrackKm, t, language, showLocationOffRoute = false }:
  { stops: RouteDetails["stops"]; location: CurrentLocation; nextStopIndex: number | null; crossTrackKm: number; t: (value: string) => string; language: "en" | "kn" | "te" | "ta" | "ml" | "hi"; showLocationOffRoute?: boolean }) {
  const [zoom, setZoom] = useState(1);
  const routePoints = stops.map((stop) => ({
    latitude: stop.latitude as number,
    longitude: stop.longitude as number,
  }));
  const locationOnMap = showLocationOffRoute || crossTrackKm <= 5;
  const visiblePoints = locationOnMap ? [...routePoints, location] : routePoints;
  const minLatitude = Math.min(...visiblePoints.map((point) => point.latitude));
  const maxLatitude = Math.max(...visiblePoints.map((point) => point.latitude));
  const minLongitude = Math.min(...visiblePoints.map((point) => point.longitude));
  const maxLongitude = Math.max(...visiblePoints.map((point) => point.longitude));
  const midLatitude = (minLatitude + maxLatitude) / 2;
  const scaleLongitude = Math.cos(midLatitude * Math.PI / 180);
  const spanX = Math.max((maxLongitude - minLongitude) * scaleLongitude, 0.0001);
  const spanY = Math.max(maxLatitude - minLatitude, 0.0001);
  const width = 640, height = 360, padding = 54;
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  const xy = (point: TrackingCoordinate) => [
    offsetX + (point.longitude - minLongitude) * scaleLongitude * scale,
    offsetY + (maxLatitude - point.latitude) * scale,
  ];
  const path = routePoints.map((point) => xy(point).join(",")).join(" ");

  return (
    <section className="card tracking-map-card">
      <div className="row between tracking-section-head">
        <div><h3>{t("Approximate route map")}</h3><p className="hint">{t("Schematic from stored stop coordinates; it is not a street map.")}</p></div>
        <label className="tracking-zoom">{t("Zoom")} <input aria-label={t("Map zoom")} type="range" min="1" max="3" step="0.5" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
      </div>
      <div className="tracking-map">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t("Route stops with approximate passenger location")}>
          <g transform={`translate(${width / 2} ${height / 2}) scale(${zoom}) translate(${-width / 2} ${-height / 2})`}>
            <polyline points={path} fill="none" stroke="#7fb2e0" strokeWidth="9" strokeOpacity=".22" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={path} fill="none" stroke="#285f93" strokeWidth="3" strokeDasharray="3 7" strokeLinecap="round" strokeLinejoin="round" />
            {stops.map((stop, index) => {
              const [x, y] = xy(stop as TrackingCoordinate);
              const isEnd = index === 0 || index === stops.length - 1;
              const isNext = index === nextStopIndex;
              return (
                <g key={`${stop.sequence}-${stop.name}`}>
                  <circle cx={x} cy={y} r={isNext ? 10 : isEnd ? 7 : 4.5} fill={isNext ? "#c7f36b" : isEnd ? "#101820" : "#ffffff"} stroke={isNext ? "#101820" : "#285f93"} strokeWidth="2.5">
                    <title>{`${localizePlace(stop.name, language)}${isNext ? ` — ${t("Next stop")}` : ""}`}</title>
                  </circle>
                  {(isEnd || isNext) && <text x={x + (x < width / 2 ? 12 : -12)} y={y - 10} textAnchor={x < width / 2 ? "start" : "end"} fill="#101820" fontSize="13" fontWeight="700">{localizePlace(stop.name, language)}</text>}
                </g>
              );
            })}
            {locationOnMap && (() => {
              const [x, y] = xy(location);
              return (
                <g>
                  <circle cx={x} cy={y} r="15" fill="#bbd7f0" fillOpacity=".45" />
                  <circle cx={x} cy={y} r="7" fill="#285f93" stroke="#ffffff" strokeWidth="3">
                    <title>{t(location.source === "gps" ? "Live device GPS (approximate bus proxy)" : "Manually entered location")}</title>
                  </circle>
                </g>
              );
            })()}
          </g>
        </svg>
      </div>
      {!locationOnMap && <p className="tracking-inline-warning"><AlertTriangle size={16} /> {t("Your location is more than 5 km from the selected route. It is not shown on this route map, and next-stop prediction is unavailable.")}</p>}
      <div className="tracking-map-legend"><span><i className="tracking-legend-route" />{t("Stored route")}</span><span><i className="tracking-legend-stop" />{t("Next stop")}</span><span><i className="tracking-legend-location" />{t(showLocationOffRoute ? "Passenger-shared location" : "Your device")}</span></div>
    </section>
  );
}

function CoordinateMap({ location, t }: { location: CurrentLocation; t: (value: string) => string }) {
  const [zoom, setZoom] = useState(1);
  return (
    <section className="card tracking-map-card">
      <div className="row between tracking-section-head">
        <div><h3>{t("Shared bus location map")}</h3><p className="hint">{t("Route map unavailable; showing the reported coordinates.")}</p></div>
        <label className="tracking-zoom">{t("Zoom")} <input aria-label={t("Map zoom")} type="range" min="1" max="3" step="0.5" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
      </div>
      <div className="tracking-map coordinate-map">
        <svg viewBox="0 0 640 360" role="img" aria-label={`${t("Shared location coordinate map")} ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`}>
          <g transform={`translate(320 180) scale(${zoom}) translate(-320 -180)`}>
            <path d="M0 60H640 M0 120H640 M0 180H640 M0 240H640 M0 300H640 M80 0V360 M160 0V360 M240 0V360 M320 0V360 M400 0V360 M480 0V360 M560 0V360" fill="none" stroke="#dcd8cb" strokeWidth="1" />
            <circle cx="320" cy="180" r="22" fill="#bbd7f0" fillOpacity=".55" />
            <circle cx="320" cy="180" r="9" fill="#285f93" stroke="#fff" strokeWidth="4" />
          </g>
        </svg>
      </div>
      <p className="tracking-map-legend"><span><i className="tracking-legend-location" />{t("Passenger-shared location")}</span></p>
    </section>
  );
}

export default function LiveTracking() {
  const { t, language } = useLanguage();
  const [travelling, setTravelling] = useState<boolean | null>(null);
  const [journey, setJourney] = useState<JourneyValues | null>(null);
  const [routeOptions, setRouteOptions] = useState<RouteOption[]>([]);
  const [routeOptionsLoading, setRouteOptionsLoading] = useState(true);
  const [routeError, setRouteError] = useState("");
  const [routeQuery, setRouteQuery] = useState("");
  const [routeId, setRouteId] = useState("");
  const [serviceNumber, setServiceNumber] = useState("");
  const [route, setRoute] = useState<RouteDetails | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [location, setLocation] = useState<CurrentLocation | null>(null);
  const [samples, setSamples] = useState<LocationSample[]>([]);
  const [watching, setWatching] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [shareSession, setShareSession] = useState<ShareSession | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState("");
  const [manualLatitude, setManualLatitude] = useState("");
  const [manualLongitude, setManualLongitude] = useState("");
  const [manualError, setManualError] = useState("");
  const [liveSearchType, setLiveSearchType] = useState<"bus_number" | "route_code">("bus_number");
  const [liveQuery, setLiveQuery] = useState("");
  const [liveSearch, setLiveSearch] = useState<{ type: "bus_number" | "route_code"; value: string } | null>(null);
  const [liveRefreshCount, setLiveRefreshCount] = useState(0);
  const [liveResponse, setLiveResponse] = useState<SharedLocationResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [liveRoute, setLiveRoute] = useState<RouteDetails | null>(null);
  const [liveRouteError, setLiveRouteError] = useState("");
  const pollTimer = useRef<number | null>(null);
  const locationRequestInFlight = useRef(false);
  const trackingActive = useRef(false);
  const trackingGeneration = useRef(0);
  const shareSessionRef = useRef<ShareSession | null>(null);

  useEffect(() => {
    let active = true;
    api.get<{ items: RouteOption[] }>("/routes", { page: 1, page_size: 200, sort: "code" })
      .then((response) => { if (active) setRouteOptions(response.items); })
      .catch((error: Error) => { if (active) setRouteError(error.message); })
      .finally(() => { if (active) setRouteOptionsLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!routeId) {
      setRoute(null);
      setDetailError("");
      return;
    }
    let active = true;
    setRoute(null);
    setRouteLoading(true);
    setDetailError("");
    api.get<RouteDetails>(`/routes/${routeId}`)
      .then((details) => { if (active) setRoute(details); })
      .catch((error: Error) => { if (active) setDetailError(error.message); })
      .finally(() => { if (active) setRouteLoading(false); });
    return () => { active = false; };
  }, [routeId]);

  useEffect(() => {
    if (!liveSearch) {
      setLiveResponse(null);
      setLiveError("");
      setLiveLoading(false);
      return;
    }
    let active = true;
    let initial = true;
    const refresh = () => {
      if (initial) setLiveLoading(true);
      api.get<SharedLocationResponse>("/location-sharing/latest", { [liveSearch.type]: liveSearch.value })
        .then((response) => {
          if (active) {
            setLiveResponse(response);
            setLiveError("");
          }
        })
        .catch((error: Error) => { if (active) setLiveError(error.message); })
        .finally(() => {
          if (active && initial) setLiveLoading(false);
          initial = false;
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [liveSearch, liveRefreshCount]);

  useEffect(() => {
    const locationCode = liveResponse?.location?.route_code;
    const matchingRoute = routeOptions.find((option) => option.code.toUpperCase() === locationCode?.toUpperCase());
    if (!locationCode || !matchingRoute) {
      setLiveRoute(null);
      setLiveRouteError("");
      return;
    }
    let active = true;
    setLiveRoute(null);
    setLiveRouteError("");
    api.get<RouteDetails>(`/routes/${matchingRoute.id}`)
      .then((details) => { if (active) setLiveRoute(details); })
      .catch((error: Error) => { if (active) setLiveRouteError(error.message); });
    return () => { active = false; };
  }, [liveResponse?.location?.route_code, routeOptions]);

  const routeHasCoordinates = Boolean(route && route.stops.length >= 2
    && route.stops.every((stop) => stop.latitude != null && stop.longitude != null));
  const projection = useMemo(() => location && routeHasCoordinates && route
    ? projectToRoute(location, route.stops) : null, [location, route, routeHasCoordinates]);
  const onRoute = Boolean(projection && projection.crossTrackKm <= 5);
  const currentSpeed = useMemo(() => route ? measuredSpeed(samples, route.stops) : null, [samples, route]);
  const nextStop = projection?.nextStopIndex != null ? route?.stops[projection.nextStopIndex] : null;
  const etaSpeed = currentSpeed ?? (projection?.nextStopIndex != null && route
    ? scheduledSpeedKmh(route.stops, projection.nextStopIndex) : null);
  const etaMinutes = projection?.distanceToNextKm != null && etaSpeed
    ? Math.max(1, Math.ceil(projection.distanceToNextKm / etaSpeed * 60)) : null;
  const isScheduleEstimate = currentSpeed == null && etaMinutes != null;
  const sharedPoint = liveResponse?.location;
  const sharedCurrentLocation: CurrentLocation | null = sharedPoint ? {
    latitude: sharedPoint.latitude,
    longitude: sharedPoint.longitude,
    timestamp: sharedPoint.timestamp ? Date.parse(sharedPoint.timestamp) : Date.now(),
    source: sharedPoint.source === "manual" ? "manual" : "gps",
  } : null;
  const liveRouteHasCoordinates = Boolean(liveRoute && liveRoute.stops.length >= 2
    && liveRoute.stops.every((stop) => stop.latitude != null && stop.longitude != null));
  const liveProjection = useMemo(() => sharedCurrentLocation && liveRouteHasCoordinates && liveRoute
    ? projectToRoute(sharedCurrentLocation, liveRoute.stops) : null,
  [sharedCurrentLocation?.latitude, sharedCurrentLocation?.longitude, liveRoute, liveRouteHasCoordinates]);
  const livePredictionsAvailable = liveResponse?.status === "live" && sharedPoint?.source === "gps"
    && liveProjection?.crossTrackKm != null && liveProjection.crossTrackKm <= 5;
  const liveNextStop = livePredictionsAvailable && liveProjection?.nextStopIndex != null
    ? liveRoute?.stops[liveProjection.nextStopIndex] : null;
  const liveEtaSpeed = livePredictionsAvailable && liveProjection?.nextStopIndex != null && liveRoute
    ? scheduledSpeedKmh(liveRoute.stops, liveProjection.nextStopIndex) : null;
  const liveEtaMinutes = livePredictionsAvailable && liveProjection?.distanceToNextKm != null && liveEtaSpeed
    ? Math.max(1, Math.ceil(liveProjection.distanceToNextKm / liveEtaSpeed * 60)) : null;

  const chartRows = useMemo<PredictionRow[]>(() => {
    if (!route) return [];
    const projectedSamples = samples.map((sample) => ({
      sample,
      projection: projectToRoute(sample, route.stops),
    })).filter((item) => item.projection && item.projection.crossTrackKm <= 5);
    if (projectedSamples.length < 2) return [];
    const firstTime = projectedSamples[0].sample.timestamp;
    return projectedSamples.map(({ sample, projection: sampleProjection }, index) => {
      const sampleSpeed = measuredSpeed(projectedSamples.slice(0, index + 1).map((item) => item.sample), route.stops);
      const stopIndex = sampleProjection?.nextStopIndex;
      const scheduledSpeed = stopIndex != null ? scheduledSpeedKmh(route.stops, stopIndex) : null;
      const speed = sampleSpeed ?? scheduledSpeed;
      const remaining = sampleProjection?.distanceToNextKm ?? null;
      return {
        elapsed: Math.round((sample.timestamp - firstTime) / 60_000 * 10) / 10,
        progressKm: sampleProjection ? Math.round(sampleProjection.progressKm * 100) / 100 : 0,
        remainingKm: remaining == null ? 0 : Math.round(remaining * 100) / 100,
        etaMinutes: remaining != null && speed ? Math.ceil(remaining / speed * 60) : null,
        stopName: stopIndex == null ? t("No next stop") : localizePlace(route.stops[stopIndex].name, language) || route.stops[stopIndex].name,
      };
    });
  }, [language, route, samples, t]);

  const stopWatching = () => {
    trackingGeneration.current += 1;
    trackingActive.current = false;
    locationRequestInFlight.current = false;
    if (pollTimer.current != null) window.clearInterval(pollTimer.current);
    pollTimer.current = null;
    setWatching(false);
  };

  const createShareSession = async () => {
    if (shareSessionRef.current) return shareSessionRef.current;
    if (!route || !serviceNumber.trim()) {
      setShareError(t("Choose a route and enter the bus number before sharing."));
      return null;
    }
    const session = await api.post<ShareSession>("/location-sharing/sessions", {
      bus_number: serviceNumber.trim(),
      route_code: route.code,
    });
    shareSessionRef.current = session;
    setShareSession(session);
    setShareError("");
    return session;
  };

  const publishLocation = async (sample: LocationSample, source: "gps" | "manual") => {
    const session = shareSessionRef.current;
    if (!session) return false;
    try {
      await api.postWithToken(`/location-sharing/sessions/${session.session_id}/location`, session.token, {
        latitude: sample.latitude,
        longitude: sample.longitude,
        observed_at: new Date(sample.timestamp).toISOString(),
        source,
      });
      if (shareSessionRef.current?.session_id !== session.session_id) return false;
      setLocation({ ...sample, source });
      if (source === "gps") {
        setSamples((previous) => previous[previous.length - 1]?.timestamp === sample.timestamp
          ? previous : [...previous, sample].slice(-120));
      } else {
        setSamples([]);
      }
      setShareError("");
      return true;
    } catch (error) {
      if (shareSessionRef.current?.session_id !== session.session_id) return false;
      setShareError(error instanceof Error ? error.message : t("Could not share this location."));
      return false;
    }
  };

  const stopSharing = async () => {
    stopWatching();
    const session = shareSessionRef.current;
    shareSessionRef.current = null;
    setShareSession(null);
    setLocation(null);
    setSamples([]);
    setLocationError("");
    setManualError("");
    setManualLatitude("");
    setManualLongitude("");
    if (!session) return;
    try {
      await api.postWithToken(`/location-sharing/sessions/${session.session_id}/stop`, session.token);
      setShareError("");
    } catch (error) {
      shareSessionRef.current = session;
      setShareSession(session);
      setShareError(error instanceof Error
        ? `${t("Could not confirm that sharing stopped. Select Stop Sharing to retry.")} ${error.message}`
        : t("Could not confirm that sharing stopped. Select Stop Sharing to retry."));
    }
  };

  useEffect(() => () => {
    trackingGeneration.current += 1;
    trackingActive.current = false;
    locationRequestInFlight.current = false;
    if (pollTimer.current != null) window.clearInterval(pollTimer.current);
  }, []);

  const startGps = async () => {
    setLocationError("");
    setManualError("");
    setShareError("");
    if (!navigator.geolocation) {
      setLocationError(t("This browser does not support geolocation. Enter your location manually instead."));
      return;
    }
    stopWatching();
    const generation = trackingGeneration.current;
    setShareBusy(true);
    try {
      const session = await createShareSession();
      if (!session) return;
      if (generation !== trackingGeneration.current || travelling !== true) {
        await stopSharing();
        return;
      }
    } catch (error) {
      setShareError(error instanceof Error ? error.message : t("Could not start location sharing."));
      return;
    } finally {
      setShareBusy(false);
    }
    setLocation(null);
    setSamples([]);
    setWatching(true);
    trackingActive.current = true;
    const requestPosition = () => {
      if (!trackingActive.current || locationRequestInFlight.current) return;
      locationRequestInFlight.current = true;
      navigator.geolocation.getCurrentPosition((position) => {
        if (generation !== trackingGeneration.current) return;
        locationRequestInFlight.current = false;
        if (!trackingActive.current) return;
        const sample: LocationSample = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp,
        };
        void publishLocation(sample, "gps");
        setLocationError("");
      }, (error) => {
        if (generation !== trackingGeneration.current) return;
        locationRequestInFlight.current = false;
        if (!trackingActive.current) return;
        const messages: Record<number, string> = {
          1: t("Location permission was denied. Allow it in your browser settings or enter your coordinates manually."),
          2: t("Your device could not determine a location. Check your GPS or enter coordinates manually."),
          3: t("The location request timed out. Try again or enter coordinates manually."),
        };
        setLocationError(messages[error.code] || t("Could not read your location. Enter coordinates manually."));
        if (error.code === 1) stopWatching();
      }, { enableHighAccuracy: true, maximumAge: 5_000, timeout: 12_000 });
    };
    requestPosition();
    pollTimer.current = window.setInterval(requestPosition, 15_000);
  };

  const useManualLocation = (event: FormEvent) => {
    event.preventDefault();
    setManualError("");
    const point = { latitude: Number(manualLatitude), longitude: Number(manualLongitude) };
    if (!manualLatitude.trim() || !manualLongitude.trim() || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)
      || point.latitude < -90 || point.latitude > 90 || point.longitude < -180 || point.longitude > 180) {
      setManualError(t("Enter a valid latitude from -90 to 90 and longitude from -180 to 180."));
      return;
    }
    stopWatching();
      const generation = trackingGeneration.current;
      setShareBusy(true);
    setShareError("");
    const sample = { ...point, timestamp: Date.now(), accuracy: 0 };
    void (async () => {
      try {
        const session = await createShareSession();
        if (session && (generation !== trackingGeneration.current || travelling !== true)) {
          await stopSharing();
        } else if (session) {
          await publishLocation(sample, "manual");
        }
      } catch (error) {
        setShareError(error instanceof Error ? error.message : t("Could not start location sharing."));
      } finally {
        setShareBusy(false);
      }
    })();
  };

  const clearLocation = () => {
    void stopSharing();
  };

  const filteredRoutes = routeOptions.filter((option) => `${option.code} ${option.source} ${option.destination}`.toLowerCase().includes(routeQuery.toLowerCase()));
  const usableLocation = location && projection && onRoute;

  return (
    <>
      <PageHead title="Bus live tracking">
        {t("Share an approximate passenger location or check the latest location shared for a bus. This is not official KSRTC GPS tracking.")}
      </PageHead>
      <div className="wrap stack tracking-page" style={{ paddingBottom: 56 }}>
        <section className="stack" aria-labelledby="update-bus-location-title">
          <div><h2 id="update-bus-location-title">{t("Update My Bus Location")}</h2><p className="muted">{t("For passengers currently travelling on a KSRTC bus.")}</p></div>
          <section className="card tracking-question">
            <div>
              <span className="badge badge-ai"><LocateFixed size={14} /> {t("Passenger-based estimate")}</span>
              <h3>{t("Are you currently travelling on a KSRTC bus?")}</h3>
              <p className="muted">{t("Your device location is used only after your permission and is an approximate bus-location proxy.")}</p>
            </div>
            <div className="row">
              <button type="button" className={`btn ${travelling === true ? "btn-primary" : "btn-dark"}`} aria-pressed={travelling === true} onClick={() => { setTravelling(true); setJourney(null); }}>{t("Yes, I am travelling")}</button>
              <button type="button" className={`btn ${travelling === false ? "btn-primary" : "btn-ghost"}`} aria-pressed={travelling === false} onClick={() => {
                setTravelling(false);
                setJourney(null);
                setRouteId("");
                setServiceNumber("");
                clearLocation();
              }}>{t("No, search buses")}</button>
            </div>
          </section>
        </section>

        {travelling === false && (
          <section className="card stack">
            <div><h2>{t("Search a journey")}</h2><p className="muted">{t("Use the regular schedule search. It does not require location access.")}</p></div>
            <JourneyForm onSubmit={setJourney} />
            {journey && <div className="row">
              <Link className="btn btn-dark btn-sm" to={`/search?${new URLSearchParams({ source: journey.source, destination: journey.destination, ...(journey.date && { date: journey.date }), ...(journey.period && { period: journey.period }) })}`}>{t("Search schedules")}</Link>
              <Link className="btn btn-ghost btn-sm" to="/routes">{t("View routes")}</Link>
            </div>}
          </section>
        )}

        {travelling === true && (
          <>
            <section className="card stack">
              <div>
                <h2>{t("Choose your route or bus")}</h2>
                <p className="muted">{t("Select the route that the bus is following. A bus/service number is optional and is not independently verified.")}</p>
              </div>
              {routeOptionsLoading && <p className="hint">{t("Loading available routes…")}</p>}
              {routeError && <p role="alert" className="field-error">{routeError}</p>}
              <div className="tracking-route-fields tracking-route-fields-two">
                <div className="field">
                  <label htmlFor="tracking-route-search">{t("Find a route")}</label>
                  <input id="tracking-route-search" className="input" value={routeQuery} onChange={(event) => setRouteQuery(event.target.value)} placeholder={t("Search by route code or destination")} />
                </div>
                <div className="field">
                  <label htmlFor="tracking-route">{t("Route")}</label>
                  <select id="tracking-route" className="input" value={routeId} onChange={(event) => { setRouteId(event.target.value); setServiceNumber(""); clearLocation(); }}>
                    <option value="">{t("Choose a route")}</option>
                    {filteredRoutes.map((option) => <option key={option.id} value={option.id}>{option.code} · {localizePlace(option.source, language)} – {localizePlace(option.destination, language)}{option.is_demo ? ` · ${t("Demo data")}` : ""}</option>)}
                  </select>
                </div>
              </div>
              {routeLoading && <p className="hint">{t("Loading route stops…")}</p>}
              {detailError && <p role="alert" className="field-error">{detailError}</p>}
              {route && <div className="tracking-route-summary">
                <span className="badge">{route.code}</span>
                <span>{localizePlace(route.source, language)} → {localizePlace(route.destination, language)}</span>
              </div>}
              <div className="field tracking-bus-field">
                <label htmlFor="tracking-service-no">{t("Bus number to share")}</label>
                <input id="tracking-service-no" className="input" list="tracking-bus-options" value={serviceNumber} onChange={(event) => setServiceNumber(event.target.value)} placeholder={t("Enter the number shown on your bus")} maxLength={40} disabled={Boolean(shareSession) || shareBusy} />
                <datalist id="tracking-bus-options">{route?.services.map((service) => <option key={service.service_no} value={service.service_no} />)}</datalist>
              </div>
              {serviceNumber.trim() && <span className="badge">{t("Selected bus")}: {serviceNumber.trim()}</span>}
              <div className="notice info"><ShieldCheck size={18} /><p>{t("Your location is shared only after you start sharing. The latest point replaces the previous one; no route history or personal details are stored. Sessions expire after 20 minutes without an update and location records are removed within 24 hours.")}</p></div>
            </section>

            {route && !routeLoading && !routeHasCoordinates && (
              <div className="notice"><AlertTriangle size={18} /><p>{t("Tracking and next-stop prediction are unavailable because this route does not have coordinates for at least two recorded stops.")}</p></div>
            )}

            {route && !routeLoading && (
              <>
                <section className="card stack">
                  <div>
                    <h3>{t("Share this bus location")}</h3>
                    <p className="muted">{t("Your phone GPS is only an approximate bus-location proxy. It is not verified KSRTC tracking, and location may drift indoors.")}</p>
                  </div>
                  <div className="notice"><AlertTriangle size={18} /><p>{t("Only share while you are on this bus. Anyone searching this bus or route can see the latest shared coordinates. Do not share if you are not comfortable sharing your approximate location.")}</p></div>
                  <div className="row">
                    <button className="btn btn-dark" type="button" onClick={startGps} disabled={watching || shareBusy || !serviceNumber.trim()}><LocateFixed size={17} /> {shareBusy ? t("Starting sharing…") : watching ? t("Waiting for device GPS…") : shareSession ? t("Resume GPS sharing") : t("Allow location and start sharing")}</button>
                    {shareSession && <button className="btn btn-danger" type="button" onClick={() => void stopSharing()}>{t("Stop Sharing")}</button>}
                  </div>
                  {locationError && <p role="alert" className="field-error">{locationError}</p>}
                  {shareError && <p role="alert" className="field-error">{shareError}</p>}
                  <details className="tracking-manual">
                    <summary>{t("Enter your location manually instead")}</summary>
                    <form className="tracking-manual-form" onSubmit={useManualLocation}>
                      <p className="hint">{t("Enter latitude and longitude in decimal degrees. Manual coordinates are labelled as passenger-entered and do not support GPS-based arrival predictions.")}</p>
                      <div className="tracking-route-fields">
                        <div className="field"><label htmlFor="manual-latitude">{t("Latitude")}</label><input id="manual-latitude" className="input" type="number" step="any" min="-90" max="90" value={manualLatitude} onChange={(event) => setManualLatitude(event.target.value)} required /></div>
                        <div className="field"><label htmlFor="manual-longitude">{t("Longitude")}</label><input id="manual-longitude" className="input" type="number" step="any" min="-180" max="180" value={manualLongitude} onChange={(event) => setManualLongitude(event.target.value)} required /></div>
                        <button className="btn btn-ghost" type="submit" disabled={shareBusy || !serviceNumber.trim()}>{t("Use this location")}</button>
                      </div>
                      {manualError && <p role="alert" className="field-error">{manualError}</p>}
                    </form>
                  </details>
                </section>

                {location && (
                  <section className="tracking-reading card" aria-live="polite">
                    <div className="row between"><strong>{t("Current shared location")}</strong><span className={`badge ${location.source === "gps" ? "badge-ok" : ""}`}>{t(location.source === "gps" ? "Passenger-shared GPS · approximate bus proxy" : "Passenger-entered location")}</span></div>
                    <p className="tnum" style={{ margin: "14px 0 4px" }}>{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p>
                    {location.accuracy != null && location.source === "gps" && <p className="hint" style={{ margin: 0 }}>{t("Device accuracy")}: ±{Math.round(location.accuracy)} m</p>}
                    <p className="hint" style={{ margin: "4px 0 0" }}>{new Date(location.timestamp).toLocaleTimeString()}</p>
                  </section>
                )}

                {location && (
                  <>
                    {routeHasCoordinates && !projection && <div className="notice"><AlertTriangle size={18} /><p>{t("The stored stop coordinates do not form a usable route path, so next-stop and arrival predictions are unavailable.")}</p></div>}
                    {projection && !onRoute && <div className="notice"><AlertTriangle size={18} /><p>{t("This location is more than 5 km from the selected route. Next-stop and arrival predictions are unavailable until a location near this route is received.")}</p></div>}
                    {usableLocation && (
                      <>
                        <div className="tracking-dashboard-grid">
                          <section className="card tracking-next-stop" aria-live="polite">
                            <span className="badge badge-lime"><Navigation size={14} /> {t("Next stop prediction")}</span>
                            {nextStop ? <>
                              <h2>{localizePlace(nextStop.name, language)}</h2>
                              <div className="tracking-stat-grid">
                                <div><span>{t("Distance remaining")}</span><strong>{projection.distanceToNextKm!.toFixed(1)} km</strong></div>
                                <div><span>{t("Estimated arrival")}</span><strong>{etaMinutes == null ? t("Unavailable") : `~${fmtDuration(etaMinutes)} · ${new Date(Date.now() + etaMinutes * 60_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}</strong></div>
                                <div><span>{t("Current speed")}</span><strong>{currentSpeed == null ? t("Not reliable yet") : `${Math.round(currentSpeed)} km/h`}</strong></div>
                                <div><span>{t("Reliability")}</span><strong>{currentSpeed != null ? t("GPS trend available") : isScheduleEstimate ? t("Recorded timing estimate") : location.source === "manual" ? t("Manual point only") : t("Collecting readings")}</strong></div>
                              </div>
                              <p className="tracking-arrival-note">{t("Predictions only, not guaranteed arrival times.")} {isScheduleEstimate && t("ETA uses recorded stop distances and offsets, not historical live bus data.")}</p>
                            </> : <p className="muted">{t("The selected route appears to have reached its final recorded stop. No next stop is available.")}</p>}
                          </section>
                        </div>

                        <TrackingMap stops={route.stops} location={location} nextStopIndex={projection.nextStopIndex} crossTrackKm={projection.crossTrackKm} t={t} language={language} />

                        <div className="tracking-chart-grid">
                          <section className="card tracking-chart-card">
                            <div><h3>{t("Route movement from GPS samples")}</h3><p className="hint">{t("Only actual device GPS readings are plotted. Position is projected onto the stored route.")}</p></div>
                            {chartRows.length < 2 ? <p className="tracking-chart-empty">{t("Waiting for at least two GPS readings to show movement over time. Manual coordinates are not plotted as GPS.")}</p> : (
                              <div className="tracking-chart">
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={chartRows} margin={{ top: 10, right: 12, bottom: 25, left: 0 }}>
                                    <CartesianGrid stroke="#dcd8cb" strokeDasharray="3 3" />
                                    <XAxis dataKey="elapsed" type="number" domain={["dataMin", "dataMax"]} tick={AXIS_STYLE} label={{ value: t("Elapsed time (minutes)"), position: "insideBottom", offset: -14 }} />
                                    <YAxis yAxisId="progress" tick={AXIS_STYLE} label={{ value: t("Route progress (km)"), angle: -90, position: "insideLeft" }} />
                                    <YAxis yAxisId="remaining" orientation="right" tick={AXIS_STYLE} label={{ value: t("Distance to next stop (km)"), angle: 90, position: "insideRight" }} />
                                    <Tooltip {...TOOLTIP_STYLE} labelFormatter={(value) => `${value} ${t("min")}`} formatter={(value: number, name: string, item) => [value == null ? t("Unavailable") : `${Number(value).toFixed(2)} km`, `${name} · ${item.payload.stopName}`]} />
                                    <Legend />
                                    <Line yAxisId="progress" type="monotone" dataKey="progressKm" name={t("Route progress")} stroke="#285f93" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} connectNulls={false} />
                                    <Line yAxisId="remaining" type="monotone" dataKey="remainingKm" name={t("Distance remaining")} stroke="#87aa3d" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} connectNulls={false} />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </section>
                          <section className="card tracking-chart-card">
                            <div><h3>{t("Estimated arrival updates")}</h3><p className="hint">{t("ETA changes as GPS readings or recorded stop timing become available. Estimates are not guarantees.")}</p></div>
                            {chartRows.length < 2 || chartRows.every((row) => row.etaMinutes == null) ? <p className="tracking-chart-empty">{t("Arrival history is unavailable until readings or recorded stop timing can support an estimate.")}</p> : (
                              <div className="tracking-chart">
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={chartRows} margin={{ top: 10, right: 18, bottom: 25, left: 0 }}>
                                    <CartesianGrid stroke="#dcd8cb" strokeDasharray="3 3" />
                                    <XAxis dataKey="elapsed" type="number" domain={["dataMin", "dataMax"]} tick={AXIS_STYLE} label={{ value: t("Elapsed time (minutes)"), position: "insideBottom", offset: -14 }} />
                                    <YAxis tick={AXIS_STYLE} label={{ value: t("Estimated minutes to next stop"), angle: -90, position: "insideLeft" }} />
                                    <Tooltip {...TOOLTIP_STYLE} labelFormatter={(value) => `${value} ${t("min")}`} formatter={(value: number, _name, item) => [value == null ? t("Unavailable") : `~${fmtDuration(value)}`, `${t("ETA to")} ${item.payload.stopName}`]} />
                                    <Line type="monotone" dataKey="etaMinutes" name={t("Estimated time remaining")} stroke="#285f93" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} connectNulls={false} />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </section>
                        </div>
                        <p className="tracking-source-note">{t("Data sources")}: {t("Passenger-shared device GPS is an approximate bus proxy, not official KSRTC GPS")}; {route.is_demo ? t("route and stop coordinates are marked as demonstration data") : t("route and stop coordinates are stored route data")}.</p>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}

        {travelling !== true && shareSession && (
          <section className="card stack">
            <p className="muted">{t("A location-sharing session is still active.")}</p>
            {shareError && <p role="alert" className="field-error">{shareError}</p>}
            <div><button className="btn btn-danger" type="button" onClick={() => void stopSharing()}>{t("Stop Sharing")}</button></div>
          </section>
        )}

        <section className="card stack" aria-labelledby="track-my-bus-title">
          <div>
            <h2 id="track-my-bus-title">{t("Track My Bus Live")}</h2>
            <p className="muted">{t("Search a bus number or route number to view its latest passenger-shared location. Updates refresh automatically every 15 seconds.")}</p>
          </div>
          <form onSubmit={(event) => {
            event.preventDefault();
            const value = liveQuery.trim();
            if (value) setLiveSearch({ type: liveSearchType, value });
          }}>
            <div className="tracking-route-fields tracking-route-fields-two live-search-fields">
              <div className="field">
                <label htmlFor="live-search-type">{t("Search by")}</label>
                <select id="live-search-type" className="input" value={liveSearchType} onChange={(event) => {
                  setLiveSearchType(event.target.value as "bus_number" | "route_code");
                  setLiveSearch(null);
                  setLiveResponse(null);
                  setLiveError("");
                }}>
                  <option value="bus_number">{t("Bus number")}</option>
                  <option value="route_code">{t("Route number")}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="live-search-query">{liveSearchType === "bus_number" ? t("Bus number") : t("Route number")}</label>
                <input id="live-search-query" className="input" value={liveQuery} onChange={(event) => {
                  setLiveQuery(event.target.value);
                  setLiveSearch(null);
                  setLiveResponse(null);
                  setLiveError("");
                }} placeholder={liveSearchType === "bus_number" ? t("Enter bus number") : t("Enter route number")} maxLength={40} required />
              </div>
              <button className="btn btn-dark live-search-submit" type="submit"><Bus size={17} /> {t("Track bus")}</button>
            </div>
          </form>

          {liveSearch && (
            <div className="live-tracking-result" aria-live="polite">
              <div className="row between live-result-heading">
                <div>
                  <span className={`badge ${liveResponse?.status === "live" ? "badge-ok" : liveResponse?.status === "stale" ? "badge-demo" : ""}`}>
                    {liveResponse ? t(({ live: "Live", stale: "Stale", sharing_unavailable: "Sharing unavailable", no_location_available: "No location available" } as const)[liveResponse.status]) : t("Loading")}
                  </span>
                  {sharedPoint && <span className="badge">{sharedPoint.bus_number} · {sharedPoint.route_code}</span>}
                </div>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setLiveRefreshCount((count) => count + 1)} disabled={liveLoading}><RefreshCw size={15} /> {t("Refresh now")}</button>
              </div>
              {liveLoading && <p className="hint">{t("Checking for a shared location…")}</p>}
              {liveError && <p role="alert" className="field-error">{liveError}</p>}
              {liveResponse?.status === "sharing_unavailable" && <div className="notice"><AlertTriangle size={18} /><p>{t("Sharing unavailable: this bus has no active passenger location share.")}</p></div>}
              {liveResponse?.status === "no_location_available" && <div className="notice info"><MapPin size={18} /><p>{t("No location available for this bus yet. A passenger must start sharing before a location can be shown.")}</p></div>}
              {sharedPoint && sharedCurrentLocation && liveResponse && (
                <>
                  <div className="notice info">
                    <ShieldCheck size={18} />
                    <p>{t(sharedPoint.source === "manual" ? "Source: passenger-entered location. This is not official KSRTC GPS." : "Source: passenger-shared GPS, an approximate bus-location proxy. This is not official KSRTC GPS.")}</p>
                  </div>
                  <div className="live-location-summary">
                    <div><span>{t("Latest shared coordinates")}</span><strong className="tnum">{sharedPoint.latitude.toFixed(5)}, {sharedPoint.longitude.toFixed(5)}</strong></div>
                    <div><span>{t("Last updated")}</span><strong>{sharedPoint.timestamp ? new Date(sharedPoint.timestamp).toLocaleString() : t("Unavailable")}</strong></div>
                  </div>
                  {liveResponse.status === "stale" && <div className="notice"><AlertTriangle size={18} /><p>{t("This location is stale. The last reported point is shown, but the passenger device has not sent a recent update.")}</p></div>}
                  {liveRouteError && <p role="alert" className="field-error">{liveRouteError}</p>}
                  {liveRoute && liveRouteHasCoordinates
                    ? <TrackingMap stops={liveRoute.stops} location={sharedCurrentLocation} nextStopIndex={liveProjection?.nextStopIndex ?? null} crossTrackKm={liveProjection?.crossTrackKm ?? Number.POSITIVE_INFINITY} t={t} language={language} showLocationOffRoute />
                    : <CoordinateMap location={sharedCurrentLocation} t={t} />}
                  {livePredictionsAvailable && liveNextStop && liveProjection && (
                    <section className="card-flat live-next-stop">
                      <strong>{t("Next stop")}: {localizePlace(liveNextStop.name, language)}</strong>
                      {liveProjection.distanceToNextKm != null && <span>{t("Distance")}: {liveProjection.distanceToNextKm.toFixed(1)} km</span>}
                      {liveEtaMinutes != null && <span>{t("Estimated arrival")}: ~{fmtDuration(liveEtaMinutes)}</span>}
                      <p className="hint">{t("Route-based estimate from the latest passenger GPS and stored route data; not a guaranteed arrival time.")}</p>
                      {liveRoute?.is_demo && <p className="hint">{t("The selected route uses demonstration data; these estimates are illustrative, not verified KSRTC information.")}</p>}
                    </section>
                  )}
                  {liveResponse.status === "live" && sharedPoint.source === "manual" && <p className="hint">{t("Next stop and arrival estimates are unavailable for manually entered coordinates.")}</p>}
                  {liveResponse.status === "live" && sharedPoint.source === "gps" && (!liveRouteHasCoordinates || !liveProjection || liveProjection.crossTrackKm > 5) && <p className="hint">{t("Next stop and arrival estimates are unavailable until route coordinates align with the passenger GPS point.")}</p>}
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
