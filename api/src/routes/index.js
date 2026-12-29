// This is a centralized router file that combines all resource-specific routers
// and mounts them under the /api prefix with authentication middleware applied.

import express from "express";
import warehousesRouter from "./warehouses.js";
import assetsRouter from "./assets.js";
import eventsRouter from "./events.js";
import eventRequirementsRouter from "./eventRequirements.js";
import eventReservationsRouter from "./eventReservations.js";
import eventPullSheetRouter from "./eventPullSheet.js";
import kitsRouter from "./kits.js";
import kitLinesRouter from "./kitLines.js";
import accessoryRulesRouter from "./accessoryRules.js";
import movementsRouter from "./movements.js";
import assetCategories from "./assetCategories.js";
import eventLocations from "./eventLocations.js";
import usersRouter from "./users.js";

const router = express.Router();

// Mount each resource router at its respective path
router.use("/warehouses", warehousesRouter);
router.use("/assets", assetsRouter);
router.use("/events", eventsRouter);
router.use("/events/:eventId/requirements", eventRequirementsRouter);
router.use("/events/:eventId/requirements/:requirementId/reservations", eventReservationsRouter);
router.use("/events/:eventId/pull-sheet", eventPullSheetRouter);
router.use("/kits", kitsRouter);
router.use("/kits/:kitId/lines", kitLinesRouter);
router.use("/accessoryRules", accessoryRulesRouter);
router.use("/movements", movementsRouter);
router.use("/assetCategories", assetCategories);
router.use("/eventLocations", eventLocations);
router.use("/users", usersRouter);

export default router;
