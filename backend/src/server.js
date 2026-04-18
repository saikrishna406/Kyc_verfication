const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const config = require("./config");
const { testSupabaseConnection } = require("./config/supabase");
const errorHandler = require("./middleware/errorHandler");
const logger = require("./utils/logger");
const { initBlockchain } = require("./services/blockchainService");
const { testPinataConnection } = require("./services/ipfsService");

// Import routes
const authRoutes = require("./routes/authRoutes");
const kycRoutes = require("./routes/kycRoutes");
const accessRoutes = require("./routes/accessRoutes");

const app = express();

// ──────────────────────────────────────────────
//  Security Middleware
// ──────────────────────────────────────────────

app.use(helmet());

app.use(
  cors({
    origin: config.frontendUrl,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Rate limiting — max 100 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: {
    success: false,
    message: "Too many requests. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/", limiter);

// Stricter rate limit for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
});
app.use("/api/login", authLimiter);
app.use("/api/register", authLimiter);

// ──────────────────────────────────────────────
//  Body Parsing & Logging
// ──────────────────────────────────────────────

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// HTTP request logging
app.use(
  morgan("combined", {
    stream: { write: (message) => logger.info(message.trim()) },
  })
);

// ──────────────────────────────────────────────
//  Routes
// ──────────────────────────────────────────────

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "KYC Blockchain Backend is running",
    environment: config.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

// API routes
app.use("/api", authRoutes);
app.use("/api", kycRoutes);
app.use("/api", accessRoutes);

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
});

// ──────────────────────────────────────────────
//  Error Handler (must be last)
// ──────────────────────────────────────────────

app.use(errorHandler);

// ──────────────────────────────────────────────
//  Server Startup
// ──────────────────────────────────────────────

const startServer = async () => {
  try {
    // Test Supabase connection
    await testSupabaseConnection();

    // Initialize blockchain connection
    initBlockchain();

    // Test IPFS connection
    await testPinataConnection();

    // Start Express server
    app.listen(config.port, () => {
      logger.info(`
╔══════════════════════════════════════════════════════╗
║     KYC Blockchain Backend — Server Started          ║
╠══════════════════════════════════════════════════════╣
║  🌐  Port:        ${String(config.port).padEnd(33)}║
║  🔧  Environment: ${String(config.nodeEnv).padEnd(33)}║
║  📡  API:         http://localhost:${String(config.port + "/api").padEnd(17)}║
║  🗄️   Database:    Supabase (PostgreSQL)              ║
║  🔐  Auth:        Supabase Auth                      ║
╚══════════════════════════════════════════════════════╝
      `);
    });
  } catch (error) {
    logger.error(`Server startup failed: ${error.message}`);
    process.exit(1);
  }
};

// Handle unhandled promise rejections
process.on("unhandledRejection", (err) => {
  logger.error(`Unhandled Rejection: ${err.message}`);
  process.exit(1);
});

// Handle uncaught exceptions
process.on("uncaughtException", (err) => {
  logger.error(`Uncaught Exception: ${err.message}`);
  process.exit(1);
});

startServer();

module.exports = app;
