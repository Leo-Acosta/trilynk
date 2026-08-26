export function normalizeHeading(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return ((number % 360) + 360) % 360;
}

export function formatHeading(value) {
  const heading = normalizeHeading(value);
  if (heading == null) return "--";
  const rounded = Math.round(heading) % 360;
  return `${rounded.toString().padStart(3, "0")} deg`;
}

export function shortestHeadingDelta(from, to) {
  const start = normalizeHeading(from);
  const end = normalizeHeading(to);
  if (start == null || end == null) return null;
  return ((end - start + 540) % 360) - 180;
}

export function headingCardinal(value) {
  const heading = normalizeHeading(value);
  if (heading == null) return "--";
  const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return names[Math.round(heading / 45) % names.length];
}

export function normalizeScreenOrientation(value) {
  const angle = normalizeHeading(value) ?? 0;
  return [0, 90, 180, 270].reduce((closest, candidate) => (
    Math.abs(shortestHeadingDelta(angle, candidate)) < Math.abs(shortestHeadingDelta(angle, closest))
      ? candidate
      : closest
  ), 0);
}

export function correctHeadingForScreen(value, screenAngle = 0) {
  const heading = normalizeHeading(value);
  if (heading == null) return null;
  return normalizeHeading(heading - normalizeScreenOrientation(screenAngle));
}

export function compassHeadingFromDeviceOrientation(event, screenAngle = 0) {
  if (typeof event.webkitCompassHeading === "number") {
    return {
      heading: correctHeadingForScreen(event.webkitCompassHeading, screenAngle),
      accuracy: typeof event.webkitCompassAccuracy === "number" && event.webkitCompassAccuracy >= 0
        ? event.webkitCompassAccuracy
        : null,
      source: "webkitCompassHeading",
      north: "MAGNETICO",
      absolute: true,
      screenAngle: normalizeScreenOrientation(screenAngle)
    };
  }
  if (typeof event.alpha === "number") {
    return {
      heading: correctHeadingForScreen(360 - event.alpha, screenAngle),
      accuracy: typeof event.absolute === "boolean" && event.absolute ? 12 : null,
      source: event.absolute ? "deviceorientationabsolute" : "deviceorientation",
      north: event.absolute ? "MAGNETICO" : "RELATIVO",
      absolute: Boolean(event.absolute),
      screenAngle: normalizeScreenOrientation(screenAngle)
    };
  }
  return {
    heading: null,
    accuracy: null,
    source: "NO_DATA",
    north: "PENDIENTE",
    absolute: false,
    screenAngle: normalizeScreenOrientation(screenAngle)
  };
}
