import { resource } from "../../lib/api";

// One place for the kit line endpoints (contract: docs/EVENT-PLANNING.md).
export const kitLines = (kitId) => resource(`kits/${kitId}/lines`);
