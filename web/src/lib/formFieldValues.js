const YEAR_DIGITS = 4;
const TIME_PART_DIGITS = 2;

const pad = (number, digits = TIME_PART_DIGITS) => String(number).padStart(digits, "0");

// A datetime-local input holds a zone-less local time, and only the browser
// knows the user's zone. Form state keeps UTC ISO strings; convert at the input.
// Uses local getters because getTimezoneOffset() rounds old offsets that include
// seconds, which moved the minutes while a year was half typed ("0002").
export function toDateTimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = `${pad(date.getFullYear(), YEAR_DIGITS)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// An unparseable date (a 5-digit year) is kept as typed, so the API rejects it.
// Turning it into "" would silently clear the stored date.
export function fromDateTimeLocalValue(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export function normalizeInputValue(inputType, rawValue) {
  if (inputType === "datetime-local") {
    return fromDateTimeLocalValue(rawValue);
  }

  if (inputType !== "number") {
    return rawValue;
  }

  if (rawValue === "") {
    return "";
  }

  const numberValue = Number(rawValue);
  return Number.isNaN(numberValue) ? "" : numberValue;
}
