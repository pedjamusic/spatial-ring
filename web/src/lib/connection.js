// fetch can hang for minutes on a bad signal.
export const REQUEST_TIMEOUT_MS = 15_000;

// fetch rejects with these when no answer arrived. An answer from the server is a plain Error (lib/api.js).
export function isConnectionError(err) {
  if (err instanceof TypeError) return true;
  return err instanceof DOMException && ["TimeoutError", "AbortError"].includes(err.name);
}
