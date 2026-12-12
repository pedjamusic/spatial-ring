import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "path";
import { fileURLToPath } from "url";

import apiRouter from "./routes/index.js";
import authRouter from "./routes/auth.js";
import metaRouter from "./routes/meta.js";
import { authenticateToken } from "./middleware/auth.js";
import { getAllowedOrigins } from "../config/corsOrigins.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const allowedOrigins = getAllowedOrigins();

export const app = express();
app.use(helmet());
app.use(express.json());

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
};
app.use(cors(corsOptions));
app.options(
  [/^\/auth(\/|$)/, /^\/api(\/|$)/, /^\/uploads(\/|$)/],
  cors(corsOptions),
);

// Serve uploaded photos as static files (public - no auth needed)
const assetsDir = path.resolve(__dirname, "../uploads/assets");
// Only photo extensions are served (audit 4.3). Files saved before upload sniffing may be
// .html, .js or .svg, which would run as pages or scripts on the app's origin. Anything
// else falls through to the 404 handler.
const SERVED_PHOTO_PATH = /\.(jpe?g|png|webp)$/i;
const serveAssetPhotos = express.static(assetsDir, {
  index: false,
  setHeaders(res) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  },
});
app.use("/uploads/assets", (req, res, next) =>
  SERVED_PHOTO_PATH.test(req.path) ? serveAssetPhotos(req, res, next) : next(),
);

// Rate limiting for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts, please try again later" },
});

// Public routes
app.use("/auth", authLimiter, authRouter);
app.use("/api/meta", metaRouter);

// Protected routes
app.use("/api", authenticateToken);
app.use("/api", apiRouter);

// 404 + error
app.use((req, res) =>
  res.status(404).json({ error: "Route not found" }),
);
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});
