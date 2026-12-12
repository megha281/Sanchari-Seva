export type TrackingCoordinate = {
  latitude: number;
  longitude: number;
};

export type TrackingStop = {
  name: string;
  latitude: number | null;
  longitude: number | null;
  distance_from_start_km?: number | null;
  offset_minutes?: number | null;
};

export type RouteProjection = {
  progressKm: number;
  crossTrackKm: number;
  nextStopIndex: number | null;
  distanceToNextKm: number | null;
};

export function validCoordinate(point: TrackingCoordinate) {
  return Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90
    && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
}

export function distanceKm(a: TrackingCoordinate, b: TrackingCoordinate) {
  const radians = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * radians;
  const dLng = (b.longitude - a.longitude) * radians;
  const lat1 = a.latitude * radians;
  const lat2 = b.latitude * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function routeDistances(stops: TrackingStop[]) {
  const recorded = stops.map((stop) => stop.distance_from_start_km);
  if (recorded.every((value): value is number => value != null && Number.isFinite(value))
    && recorded.every((value, index) => index === 0 || value >= recorded[index - 1])
    && recorded[recorded.length - 1] > recorded[0]) {
    return recorded;
  }

  const distances = [0];
  for (let index = 1; index < stops.length; index += 1) {
    distances.push(distances[index - 1] + distanceKm(
      { latitude: stops[index - 1].latitude!, longitude: stops[index - 1].longitude! },
      { latitude: stops[index].latitude!, longitude: stops[index].longitude! },
    ));
  }
  return distances;
}

export function projectToRoute(point: TrackingCoordinate, stops: TrackingStop[]): RouteProjection | null {
  if (!validCoordinate(point) || stops.length < 2
    || stops.some((stop) => stop.latitude == null || stop.longitude == null
      || !validCoordinate({ latitude: stop.latitude, longitude: stop.longitude }))) return null;

  const distances = routeDistances(stops);
  const referenceLatitude = stops.reduce((sum, stop) => sum + stop.latitude!, 0) / stops.length;
  const longitudeScale = 111.32 * Math.cos(referenceLatitude * Math.PI / 180);
  const toXY = (coordinate: TrackingCoordinate) => ({
    x: coordinate.longitude * longitudeScale,
    y: coordinate.latitude * 110.574,
  });
  const p = toXY(point);
  let best: { progressKm: number; crossTrackKm: number } | null = null;

  for (let index = 0; index < stops.length - 1; index += 1) {
    const a = toXY(stops[index] as TrackingCoordinate);
    const b = toXY(stops[index + 1] as TrackingCoordinate);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) continue;
    const fraction = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
    const projected = { x: a.x + fraction * dx, y: a.y + fraction * dy };
    const projectedCoordinate = { latitude: projected.y / 110.574, longitude: projected.x / longitudeScale };
    const crossTrackKm = distanceKm(point, projectedCoordinate);
    if (!best || crossTrackKm < best.crossTrackKm) {
      best = {
        crossTrackKm,
        progressKm: distances[index] + fraction * (distances[index + 1] - distances[index]),
      };
    }
  }
  if (!best) return null;

  const nextStopIndex = distances.findIndex((value, index) => index > 0 && value > best!.progressKm + 0.02);
  return {
    ...best,
    nextStopIndex: nextStopIndex < 0 ? null : nextStopIndex,
    distanceToNextKm: nextStopIndex < 0 ? null : Math.max(0, distances[nextStopIndex] - best.progressKm),
  };
}

export function scheduledSpeedKmh(stops: TrackingStop[], nextStopIndex: number) {
  if (nextStopIndex <= 0 || nextStopIndex >= stops.length) return null;
  const previous = stops[nextStopIndex - 1];
  const next = stops[nextStopIndex];
  const km = (next.distance_from_start_km ?? NaN) - (previous.distance_from_start_km ?? NaN);
  const minutes = (next.offset_minutes ?? NaN) - (previous.offset_minutes ?? NaN);
  if (!Number.isFinite(km) || !Number.isFinite(minutes) || km <= 0 || minutes <= 0) return null;
  const speed = km / minutes * 60;
  return speed >= 5 && speed <= 100 ? speed : null;
}
