const { body, param, validationResult } = require("express-validator");
const ApiError = require("../utils/ApiError");

/**
 * Middleware to check for validation errors
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = errors.array().map((err) => err.msg);
    throw ApiError.badRequest("Validation failed", messages);
  }
  next();
};

// ──────────────────────────────────────────────
//  Auth Validators
// ──────────────────────────────────────────────

const registerRules = [
  body("name").trim().notEmpty().withMessage("Name is required"),
  body("email").isEmail().withMessage("Valid email is required"),
  body("password")
    .isLength({ min: 6 })
    .withMessage("Password must be at least 6 characters"),
  body("role")
    .optional()
    .isIn(["user", "bank", "admin"])
    .withMessage("Role must be user, bank, or admin"),
  body("walletAddress")
    .optional()
    .matches(/^0x[a-fA-F0-9]{40}$/)
    .withMessage("Invalid Ethereum wallet address"),
];

const loginRules = [
  body("email").isEmail().withMessage("Valid email is required"),
  body("password").notEmpty().withMessage("Password is required"),
];

// ──────────────────────────────────────────────
//  KYC Validators
// ──────────────────────────────────────────────

const uploadKYCRules = [
  body("documentType")
    .isIn(["aadhaar", "passport", "pan", "driving_license", "voter_id", "other"])
    .withMessage("Valid document type is required"),
  body("walletAddress")
    .optional()
    .matches(/^0x[a-fA-F0-9]{40}$/)
    .withMessage("Invalid Ethereum wallet address"),
];

// ──────────────────────────────────────────────
//  Access Request Validators
// ──────────────────────────────────────────────

const requestAccessRules = [
  body("targetUserId").isUUID().withMessage("Valid target user ID is required"),
  body("purpose")
    .optional()
    .isLength({ max: 500 })
    .withMessage("Purpose cannot exceed 500 characters"),
];

const approveAccessRules = [
  param("requestId").isUUID().withMessage("Valid request ID is required"),
];

module.exports = {
  validate,
  registerRules,
  loginRules,
  uploadKYCRules,
  requestAccessRules,
  approveAccessRules,
};
