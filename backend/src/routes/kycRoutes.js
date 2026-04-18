const express = require("express");
const router = express.Router();
const {
  uploadKYC,
  getKYCStatus,
  verifyKYC,
  rejectKYC,
  getAllKYCRecords,
} = require("../controllers/kycController");
const { protect, authorize } = require("../middleware/auth");
const upload = require("../middleware/upload");
const { uploadKYCRules, validate } = require("../middleware/validators");

// User routes
router.post(
  "/uploadKYC",
  protect,
  upload.single("document"),
  uploadKYCRules,
  validate,
  uploadKYC
);

router.get("/status", protect, getKYCStatus);

// Admin routes
router.put("/verify/:userId", protect, authorize("admin"), verifyKYC);
router.put("/reject/:userId", protect, authorize("admin"), rejectKYC);
router.get("/all", protect, authorize("admin"), getAllKYCRecords);

module.exports = router;
