const DATE = { year: "numeric", month: "short", day: "numeric" };
const DATE_TIME = { ...DATE, hour: "2-digit", minute: "2-digit" };

function format(value, options) {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleString(undefined, options);
}

export const formatDate = (value) => format(value, DATE);
export const formatDateTime = (value) => format(value, DATE_TIME);
