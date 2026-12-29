import { resource } from "../../lib/api";

// One place for the requirement endpoints (contract: docs/EVENT-PLANNING.md).
const lines = (eventId) => resource(`events/${eventId}/requirements`);
const reservations = (eventId, lineId) => resource(`events/${eventId}/requirements/${lineId}/reservations`);

export const requirementsApi = {
  event: (eventId, options) => resource("events").get(eventId, options),
  list: (eventId, options) => lines(eventId).list(undefined, options),
  create: (eventId, body) => lines(eventId).create(body),
  update: (eventId, lineId, body) => lines(eventId).update(lineId, body),
  remove: (eventId, lineId) => lines(eventId).remove(lineId),
  pullSheet: (eventId, options) => resource(`events/${eventId}/pull-sheet`).list(undefined, options),
  tick: (eventId, assetId, body, options) =>
    resource(`events/${eventId}/pull-sheet`).update(assetId, body, options),
  autoFill: (eventId) => resource(`events/${eventId}/requirements/auto-fill`).create(),
  addKit: (eventId, kitId) => resource(`events/${eventId}/requirements/add-kit`).create({ kitId }),
  copySources: (eventId, options) =>
    resource(`events/${eventId}/requirements/copy-sources`).list(undefined, options),
  copyEvent: (eventId, sourceEventId) =>
    resource(`events/${eventId}/requirements/copy-event`).create({ sourceEventId }),
  candidates: (eventId, lineId, options) => lines(eventId).get(`${lineId}/candidates`, options),
  setReservation: (eventId, lineId, assetId, quantity) =>
    reservations(eventId, lineId).update(assetId, { quantity }),
  removeReservation: (eventId, lineId, assetId) => reservations(eventId, lineId).remove(assetId),
};
