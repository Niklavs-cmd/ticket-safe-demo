import { id } from "ethers";

const TIME_ZONE = "Europe/Riga";
const categories = ["Music", "Culture", "Other"];
const styles = ["afterglow", "sound", "forum"];

function text(value, label, maximum, multiline = false) {
  if (typeof value !== "string") throw Error(`${label} is required`);
  const clean = value.normalize("NFC").trim();
  const controls = multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/;
  if (!clean || Buffer.byteLength(clean) > maximum || controls.test(clean))
    throw Error(`${label} must contain 1–${maximum} bytes of readable text`);
  return clean;
}

function timestamp(value, label) {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "string" && !/^\d+$/.test(value)) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) < 1 ||
    Number(value) > 4102444800
  )
    throw Error(`${label} must be a valid event timestamp`);
  return Number(value);
}

export function validateEventMetadata(input) {
  const startsAt = timestamp(input.startsAt, "Event start");
  const endsAt = timestamp(input.endsAt, "Event end");
  if (endsAt <= startsAt) throw Error("Event end must be after its start");
  if (!categories.includes(input.category)) throw Error("Choose Music, Culture or Other");
  const style = input.style ?? (input.category === "Music" ? "afterglow" : "forum");
  if (!styles.includes(style)) throw Error("Choose a supported event artwork style");
  const start = new Date(startsAt * 1000);
  return {
    startsAt,
    endsAt,
    timeZone: TIME_ZONE,
    city: text(input.city, "City", 80),
    venue: text(input.venue, "Venue", 120),
    category: input.category,
    description: text(input.description, "Event description", 1200, true),
    tag: text(input.tag ?? `${input.category} · Live`, "Event tag", 80),
    line: text(input.line ?? "Make room for something good.", "Event introduction", 160),
    style,
    date: new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE, day: "2-digit", month: "short", year: "numeric",
    }).format(start).toUpperCase(),
    time: new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(start),
  };
}

export function ticketReferenceHash(reference) {
  if (typeof reference !== "string" || reference.length > 128)
    throw Error("Use a sample reference with 6–64 letters or numbers");
  const clean = reference.normalize("NFKC").trim().toUpperCase();
  if (!/^[A-Z0-9 -]+$/.test(clean))
    throw Error("Use only letters, numbers, spaces and hyphens in the sample reference");
  const normalized = clean.replace(/[ -]/g, "");
  if (normalized.length < 6 || normalized.length > 64)
    throw Error("Use a sample reference with 6–64 letters or numbers");
  return id(normalized);
}

export const SAMPLE_EVENTS = [
  {
    name: "Riga Afterglow", faceValue: "100", feeBps: 500, capacity: 60,
    startsAt: Date.parse("2027-06-18T19:00:00+03:00") / 1000,
    endsAt: Date.parse("2027-06-18T23:00:00+03:00") / 1000,
    tag: "Electronic · Live", venue: "Riverside Hall", city: "Riga",
    category: "Music", style: "afterglow", line: "A night worth staying out for.",
    description: "A warm summer evening of electronic music, light and late-night energy by the river. Bring your people. Find your moment.",
  },
  {
    name: "Baltic Sound Lab", faceValue: "60", feeBps: 500, capacity: 40,
    startsAt: Date.parse("2027-06-25T18:30:00+03:00") / 1000,
    endsAt: Date.parse("2027-06-25T23:00:00+03:00") / 1000,
    tag: "Alternative · Live", venue: "The Sound Factory", city: "Riga",
    category: "Music", style: "sound", line: "Find your new favourite sound.",
    description: "Independent artists, unexpected collaborations and a room full of people who came for the music.",
  },
  {
    name: "Future Culture Forum", faceValue: "40", feeBps: 250, capacity: 30,
    startsAt: Date.parse("2027-07-03T10:00:00+03:00") / 1000,
    endsAt: Date.parse("2027-07-03T18:00:00+03:00") / 1000,
    tag: "Ideas · Culture", venue: "Culture House", city: "Riga",
    category: "Culture", style: "forum", line: "Good ideas deserve a room.",
    description: "An inspiring day of conversations, creative practice and ideas for what comes next.",
  },
];

export function sampleEventsFor(now) {
  let yearOffset = 0;
  const firstStart = new Date(SAMPLE_EVENTS[0].startsAt * 1000);
  while (Math.floor(firstStart.getTime() / 1000) <= now + 60) {
    yearOffset++;
    firstStart.setUTCFullYear(firstStart.getUTCFullYear() + 1);
  }
  const shift = (timestamp) => {
    const date = new Date(timestamp * 1000);
    date.setUTCFullYear(date.getUTCFullYear() + yearOffset);
    return Math.floor(date.getTime() / 1000);
  };
  return SAMPLE_EVENTS.map((event) => ({
    ...event, startsAt: shift(event.startsAt), endsAt: shift(event.endsAt),
  }));
}
