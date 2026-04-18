const { supabaseAdmin } = require("../config/supabase");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const logger = require("../utils/logger");
const { uploadToIPFS } = require("../services/ipfsService");
const {
  uploadKYCToBlockchain,
  verifyKYCOnBlockchain,
  rejectKYCOnBlockchain,
  getKYCFromBlockchain,
  isBlockchainReady,
} = require("../services/blockchainService");

/**
 * @route   POST /api/uploadKYC
 * @desc    Upload KYC document → IPFS → Blockchain
 * @access  Private (user)
 */
const uploadKYC = asyncHandler(async (req, res) => {
  const { documentType, walletAddress } = req.body;
  const file = req.file;

  if (!file) {
    throw ApiError.badRequest("No file uploaded. Please attach a KYC document.");
  }

  // Update wallet address if provided and not already set
  if (walletAddress && !req.user.wallet_address) {
    await supabaseAdmin
      .from("profiles")
      .update({ wallet_address: walletAddress })
      .eq("id", req.user.id);
  }

  const userWallet = req.user.wallet_address || walletAddress;

  // ── Step 1: Upload to IPFS ──
  logger.info(`Uploading KYC for user ${req.user.email} to IPFS...`);

  const ipfsResult = await uploadToIPFS(file.buffer, file.originalname, {
    userId: req.user.id,
    documentType,
  });

  // ── Step 2: Store hash on Blockchain ──
  let blockchainResult = null;
  if (isBlockchainReady() && userWallet) {
    try {
      blockchainResult = await uploadKYCToBlockchain(ipfsResult.ipfsHash);
    } catch (error) {
      logger.warn(`Blockchain upload skipped: ${error.message}`);
    }
  }

  // ── Step 3: Save record in Supabase ──
  const { data: kycRecord, error: kycError } = await supabaseAdmin
    .from("kyc_records")
    .insert({
      user_id: req.user.id,
      document_type: documentType,
      ipfs_hash: ipfsResult.ipfsHash,
      blockchain_tx_hash: blockchainResult?.txHash || null,
      file_name: file.originalname,
      file_size: file.size,
      mime_type: file.mimetype,
    })
    .select()
    .single();

  if (kycError) {
    logger.error(`KYC record insert failed: ${kycError.message}`);
    throw ApiError.internal("Failed to save KYC record");
  }

  // Update user KYC status
  await supabaseAdmin
    .from("profiles")
    .update({
      kyc_status: "pending",
      kyc_ipfs_hash: ipfsResult.ipfsHash,
    })
    .eq("id", req.user.id);

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: req.user.id,
    action: "kyc_upload",
    description: `KYC document uploaded: ${documentType}`,
    metadata: {
      ipfs_hash: ipfsResult.ipfsHash,
      tx_hash: blockchainResult?.txHash,
      file_name: file.originalname,
    },
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(`KYC uploaded successfully for ${req.user.email}`);

  res.status(201).json({
    success: true,
    message: "KYC document uploaded successfully",
    data: {
      kycRecord,
      ipfs: {
        hash: ipfsResult.ipfsHash,
        url: ipfsResult.pinataUrl,
      },
      blockchain: blockchainResult
        ? {
            txHash: blockchainResult.txHash,
            blockNumber: blockchainResult.blockNumber,
          }
        : null,
    },
  });
});

/**
 * @route   GET /api/status
 * @desc    Get KYC status for current user
 * @access  Private
 */
const getKYCStatus = asyncHandler(async (req, res) => {
  const { data: kycRecords, error } = await supabaseAdmin
    .from("kyc_records")
    .select("*")
    .eq("user_id", req.user.id)
    .order("created_at", { ascending: false })
    .limit(5);

  if (error) {
    throw ApiError.internal("Failed to fetch KYC records");
  }

  // Optionally check blockchain status
  let blockchainStatus = null;
  if (isBlockchainReady() && req.user.wallet_address) {
    blockchainStatus = await getKYCFromBlockchain(req.user.wallet_address);
  }

  res.status(200).json({
    success: true,
    data: {
      currentStatus: req.user.kyc_status,
      records: kycRecords,
      blockchain: blockchainStatus,
    },
  });
});

/**
 * @route   PUT /api/kyc/verify/:userId
 * @desc    Verify a user's KYC (admin only)
 * @access  Private (admin)
 */
const verifyKYC = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  // Fetch target user
  const { data: targetUser, error: userError } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (userError || !targetUser) {
    throw ApiError.notFound("User not found");
  }

  if (targetUser.kyc_status !== "pending") {
    throw ApiError.badRequest(`KYC is not pending. Current status: ${targetUser.kyc_status}`);
  }

  // Update on blockchain
  let blockchainResult = null;
  if (isBlockchainReady() && targetUser.wallet_address) {
    try {
      blockchainResult = await verifyKYCOnBlockchain(targetUser.wallet_address);
    } catch (error) {
      logger.warn(`Blockchain verification skipped: ${error.message}`);
    }
  }

  // Update profile status
  await supabaseAdmin
    .from("profiles")
    .update({ kyc_status: "verified" })
    .eq("id", userId);

  // Update KYC records
  await supabaseAdmin
    .from("kyc_records")
    .update({ status: "verified", verified_by: req.user.id })
    .eq("user_id", userId)
    .eq("status", "pending");

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: req.user.id,
    action: "kyc_verify",
    description: `KYC verified for user: ${targetUser.email}`,
    metadata: {
      target_user_id: userId,
      tx_hash: blockchainResult?.txHash,
    },
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(`KYC verified for ${targetUser.email} by admin ${req.user.email}`);

  res.status(200).json({
    success: true,
    message: "KYC verified successfully",
    data: {
      user: { ...targetUser, kyc_status: "verified" },
      blockchain: blockchainResult,
    },
  });
});

/**
 * @route   PUT /api/kyc/reject/:userId
 * @desc    Reject a user's KYC (admin only)
 * @access  Private (admin)
 */
const rejectKYC = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { reason } = req.body;

  // Fetch target user
  const { data: targetUser, error: userError } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (userError || !targetUser) {
    throw ApiError.notFound("User not found");
  }

  if (targetUser.kyc_status !== "pending") {
    throw ApiError.badRequest(`KYC is not pending. Current status: ${targetUser.kyc_status}`);
  }

  // Update on blockchain
  let blockchainResult = null;
  if (isBlockchainReady() && targetUser.wallet_address) {
    try {
      blockchainResult = await rejectKYCOnBlockchain(targetUser.wallet_address);
    } catch (error) {
      logger.warn(`Blockchain rejection skipped: ${error.message}`);
    }
  }

  // Update profile status
  await supabaseAdmin
    .from("profiles")
    .update({ kyc_status: "rejected" })
    .eq("id", userId);

  // Update KYC records
  await supabaseAdmin
    .from("kyc_records")
    .update({
      status: "rejected",
      rejection_reason: reason || "No reason provided",
    })
    .eq("user_id", userId)
    .eq("status", "pending");

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: req.user.id,
    action: "kyc_reject",
    description: `KYC rejected for user: ${targetUser.email}`,
    metadata: {
      target_user_id: userId,
      reason,
      tx_hash: blockchainResult?.txHash,
    },
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(`KYC rejected for ${targetUser.email} by admin ${req.user.email}`);

  res.status(200).json({
    success: true,
    message: "KYC rejected",
    data: {
      user: { ...targetUser, kyc_status: "rejected" },
      blockchain: blockchainResult,
    },
  });
});

/**
 * @route   GET /api/kyc/all
 * @desc    Get all KYC records (admin only)
 * @access  Private (admin)
 */
const getAllKYCRecords = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from("kyc_records")
    .select(`
      *,
      user:profiles!kyc_records_user_id_fkey(id, name, email, role, wallet_address),
      verifier:profiles!kyc_records_verified_by_fkey(id, name, email)
    `, { count: "exact" });

  if (status) {
    query = query.eq("status", status);
  }

  const { data: records, error, count } = await query
    .order("created_at", { ascending: false })
    .range(offset, offset + parseInt(limit) - 1);

  if (error) {
    logger.error(`Failed to fetch KYC records: ${error.message}`);
    throw ApiError.internal("Failed to fetch KYC records");
  }

  res.status(200).json({
    success: true,
    data: {
      records,
      pagination: {
        total: count,
        page: parseInt(page),
        pages: Math.ceil(count / limit),
      },
    },
  });
});

module.exports = {
  uploadKYC,
  getKYCStatus,
  verifyKYC,
  rejectKYC,
  getAllKYCRecords,
};
