const logger = require("../utils/logger");

/**
 * Global error handling middleware
 */
const errorHandler = (err, req, res, next) => {
  // Log the error
  logger.error(`${err.message}`, {
    statusCode: err.statusCode || 500,
    path: req.originalUrl,
    method: req.method,
    stack: err.stack,
  });

  // Supabase/PostgreSQL unique constraint violation
  if (err.code === "23505") {
    return res.status(400).json({
      success: false,
      message: "A record with this value already exists",
    });
  }

  // Supabase/PostgreSQL foreign key violation
  if (err.code === "23503") {
    return res.status(400).json({
      success: false,
      message: "Referenced record does not exist",
    });
  }

  // Supabase/PostgreSQL check constraint violation
  if (err.code === "23514") {
    return res.status(400).json({
      success: false,
      message: "Invalid value provided",
    });
  }

  // Multer file size error
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      success: false,
      message: "File too large. Maximum size is 10MB",
    });
  }

  // Default error
  const statusCode = err.statusCode || 500;
  const message =
    err.isOperational
      ? err.message
      : "An unexpected error occurred. Please try again later.";

  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

module.exports = errorHandler;
