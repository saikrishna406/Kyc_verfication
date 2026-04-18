const express = require("express");
const router = express.Router();
const {
  requestAccess,
  approveAccess,
  denyAccess,
  getIncomingRequests,
  getOutgoingRequests,
} = require("../controllers/accessController");
const { protect, authorize } = require("../middleware/auth");
const {
  requestAccessRules,
  approveAccessRules,
  validate,
} = require("../middleware/validators");

// Request access (banks/admins)
router.post(
  "/requestAccess",
  protect,
  authorize("bank", "admin"),
  requestAccessRules,
  validate,
  requestAccess
);

// Approve/Deny (KYC owner)
router.post("/approveAccess/:requestId", protect, approveAccessRules, validate, approveAccess);
router.post("/denyAccess/:requestId", protect, approveAccessRules, validate, denyAccess);

// View requests
router.get("/incoming", protect, getIncomingRequests);
router.get("/outgoing", protect, getOutgoingRequests);

module.exports = router;
