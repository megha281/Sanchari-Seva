import { distanceKm, projectToRoute, scheduledSpeedKmh, TrackingStop } from "../services/tracking";

const stops: TrackingStop[] = [
  { name: "Start", latitude: 0, longitude: 0, distance_from_start_km: 0, offset_minutes: 0 },
  { name: "Middle", latitude: 0, longitude: 0.01, distance_from_start_km: 1.11, offset_minutes: 10 },
  { name: "End", latitude: 0, longitude: 0.02, distance_from_start_km: 2.22, offset_minutes: 20 },
];

test("projects a location onto the route and identifies the next recorded stop", () => {
  const projection = projectToRoute({ latitude: 0, longitude: 0.005 }, stops);
  expect(projection?.progressKm).toBeCloseTo(0.555, 2);
  expect(projection?.nextStopIndex).toBe(1);
  expect(projection?.distanceToNextKm).toBeCloseTo(0.555, 2);
});

test("a point at a stop advances to the following stop", () => {
  const projection = projectToRoute({ latitude: 0, longitude: 0.01 }, stops);
  expect(projection?.nextStopIndex).toBe(2);
});

test("distance uses geographic coordinates and missing route coordinates disable projection", () => {
  expect(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111.2, 0);
  expect(projectToRoute({ latitude: 0, longitude: 0 }, [{ ...stops[0], latitude: null }, stops[1]])).toBeNull();
});

test("uses recorded adjacent stop distances and offsets only for a valid schedule estimate", () => {
  expect(scheduledSpeedKmh(stops, 1)).toBeCloseTo(6.66, 1);
  expect(scheduledSpeedKmh([{ ...stops[0], offset_minutes: null }, stops[1]], 1)).toBeNull();
});
