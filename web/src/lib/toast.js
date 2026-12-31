import { toastQueue } from "./toastQueue";

const TIMEOUT_MS = 5000;
// Longer when there is something to press: the toast has to be read, reached and clicked.
const ACTION_TIMEOUT_MS = 10000;

// options.action is { label, onPress }: a button under the message.
const show = (variant, message, { action, timeout } = {}) =>
  toastQueue.add(
    { message, variant, action },
    { timeout: timeout ?? (action ? ACTION_TIMEOUT_MS : TIMEOUT_MS) },
  );

// Helper functions to show toasts. Each returns the toast's key, which close takes.

export const toast = {
  error: (message, options) => show("error", message, options),
  success: (message, options) => show("success", message, options),
  warning: (message, options) => show("warning", message, options),
  info: (message, options) => show("info", message, options),
  close: (key) => toastQueue.close(key),
};
