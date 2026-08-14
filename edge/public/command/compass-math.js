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

export function compassHeadingFromDeviceOrientation(event) {
  if (typeof event.webkitCompassHeading === "number") {
    return {
      heading: normalizeHeading(event.webkitCompassHeading),
      accuracy: typeof event.webkitCompassAccuracy === "number" ? event.webkitCompassAccuracy : null,
      source: "webkitCompassHeading",
      north: "MAGNETICO"
    };
  }
  if (typeof event.alpha === "number") {
    return {
      heading: normalizeHeading(360 - event.alpha),
      accuracy: typeof event.absolute === "boolean" && event.absolute ? 12 : null,
      source: event.absolute ? "deviceorientationabsolute" : "deviceorientation",
      north: event.absolute ? "MAGNETICO" : "PENDIENTE"
    };
  }
  return {
    heading: null,
    accuracy: null,
    source: "NO_DATA",
    north: "PENDIENTE"
  };
}
