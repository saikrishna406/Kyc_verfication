const { supabaseAdmin } = require("../config/supabase");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const logger = require("../utils/logger");
const {
  requestAccessOnBlockchain,
  approveAccessOnBlockchain,
  denyAccessOnBlockchain,
  isBlockchainReady,
} = require("../services/blockchainService");

/**
 * @route   POST /api/requestAccess
 * @desc    Request access to another user's KYC data
 * @access  Private (bank, admin)
 */
const requestAccess = asyncHandler(async (req, res) => {
  const { targetUserId, purpose } = req.body;

  // Validate target user
  const { data: targetUser, error: userError } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", targetUserId)
    .single();

  if (userError || !targetUser) {
    throw ApiError.notFound("Target user not found");
  }

  if (targetUser.id === req.user.id) {
    throw ApiError.badRequest("Cannot request access to your own KYC");
  }

  if (targetUser.kyc_status !== "verified") {
    throw ApiError.badRequest("Target user's KYC is not verified");
  }

  // Check for existing pending request
  const { data: existing } = await supabaseAdmin
    .from("access_requests")
    .select("id")
    .eq("requester_id", req.user.id)
    .eq("target_user_id", targetUserId)
    .eq("status", "pending")
    .maybeSingle();

  if (existing) {
    throw ApiError.badRequest("You already have a pending access request for this user");
  }

  // Record on blockchain
  let blockchainResult = null;
  if (isBlockchainReady() && req.user.wallet_address && targetUser.wallet_address) {
    try {
      blockchainResult = await requestAccessOnBlockchain(targetUser.wallet_address);
    } catch (error) {
      logger.warn(`Blockchain access request skipped: ${error.message}`);
    }
  }

  // Save in Supabase
  const { data: accessRequest, error: insertError } = await supabaseAdmin
    .from("access_requests")
    .insert({
      requester_id: req.user.id,
      target_user_id: targetUserId,
      purpose,
      blockchain_tx_hash: blockchainResult?.txHash || null,
    })
    .select()
    .single();

  if (insertError) {
    logger.error(`Access request insert failed: ${insertError.message}`);
    throw ApiError.internal("Failed to create access request");
  }

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: req.user.id,
    action: "access_request",
    description: `Access requested for user: ${targetUser.email}`,
    metadata: {
      target_user_id: targetUserId,
      request_id: accessRequest.id,
      tx_hash: blockchainResult?.txHash,
    },
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(`Access requested by ${req.user.email} for ${targetUser.email}`);

  res.status(201).json({
    success: true,
    message: "Access request submitted successfully",
    data: {
      request: accessRequest,
      blockchain: blockchainResult,
    },
  });
});

/**
 * @route   POST /api/approveAccess/:requestId
 * @desc    Approve a KYC access request
 * @access  Private (user — the KYC owner)
 */
const approveAccess = asyncHandler(async (req, res) => {
  const { requestId } = req.params;

  // Fetch request with requester info
  const { data: accessRequest, error: fetchError } = await supabaseAdmin
    .from("access_requests")
    .select(`
      *,
      requester:profiles!access_requests_requester_id_fkey(id, name, email, wallet_address)
    `)
    .eq("id", requestId)
    .single();

  if (fetchError || !accessRequest) {
    throw ApiError.notFound("Access request not found");
  }

  // Only the target user (KYC owner) can approve
  if (accessRequest.target_user_id !== req.user.id) {
    throw ApiError.forbidden("Only the KYC owner can approve this request");
  }

  if (accessRequest.status !== "pending") {
    throw ApiError.badRequest(`Request is already ${accessRequest.status}`);
  }

  // Record approval on blockchain
  let blockchainResult = null;
  if (
    isBlockchainReady() &&
    req.user.wallet_address &&
    accessRequest.requester?.wallet_address
  ) {
    try {
      blockchainResult = await approveAccessOnBlockchain(
        accessRequest.requester.wallet_address
      );
    } catch (error) {
      logger.warn(`Blockchain approval skipped: ${error.message}`);
    }
  }

  // Update in Supabase
  const { data: updatedRequest, error: updateError } = await supabaseAdmin
    .from("access_requests")
    .update({
      status: "approved",
      responded_at: new Date().toISOString(),
      blockchain_tx_hash: blockchainResult?.txHash || accessRequest.blockchain_tx_hash,
    })
    .eq("id", requestId)
    .select()
    .single();

  if (updateError) {
    throw ApiError.internal("Failed to update access request");
  }

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: req.user.id,
    action: "access_approve",
    description: `Access approved for requester: ${accessRequest.requester.email}`,
    metadata: {
      request_id: requestId,
      requester_id: accessRequest.requester.id,
      tx_hash: blockchainResult?.txHash,
    },
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(
    `Access approved by ${req.user.email} for ${accessRequest.requester.email}`
  );

  res.status(200).json({
    success: true,
    message: "Access request approved",
    data: {
      request: updatedRequest,
      blockchain: blockchainResult,
    },
  });
});

/**
 * @route   POST /api/denyAccess/:requestId
 * @desc    Deny a KYC access request
 * @access  Private (user — the KYC owner)
 */
const denyAccess = asyncHandler(async (req, res) => {
  const { requestId } = req.params;

  // Fetch request with requester info
  const { data: accessRequest, error: fetchError } = await supabaseAdmin
    .from("access_requests")
    .select(`
      *,
      requester:profiles!access_requests_requester_id_fkey(id, name, email, wallet_address)
    `)
    .eq("id", requestId)
    .single();

  if (fetchError || !accessRequest) {
    throw ApiError.notFound("Access request not found");
  }

  if (accessRequest.target_user_id !== req.user.id) {
    throw ApiError.forbidden("Only the KYC owner can deny this request");
  }

  if (accessRequest.status !== "pending") {
    throw ApiError.badRequest(`Request is already ${accessRequest.status}`);
  }

  // Record denial on blockchain
  let blockchainResult = null;
  if (
    isBlockchainReady() &&
    req.user.wallet_address &&
    accessRequest.requester?.wallet_address
  ) {
    try {
      blockchainResult = await denyAccessOnBlockchain(
        accessRequest.requester.wallet_address
      );
    } catch (error) {
      logger.warn(`Blockchain denial skipped: ${error.message}`);
    }
  }

  // Update in Supabase
  const { data: updatedRequest, error: updateError } = await supabaseAdmin
    .from("access_requests")
    .update({
      status: "denied",
      responded_at: new Date().toISOString(),
    })
    .eq("id", requestId)
    .select()
    .single();

  if (updateError) {
    throw ApiError.internal("Failed to update access request");
  }

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: req.user.id,
    action: "access_deny",
    description: `Access denied for requester: ${accessRequest.requester.email}`,
    metadata: {
      request_id: requestId,
      requester_id: accessRequest.requester.id,
      tx_hash: blockchainResult?.txHash,
    },
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(
    `Access denied by ${req.user.email} for ${accessRequest.requester.email}`
  );

  res.status(200).json({
    success: true,
    message: "Access request denied",
    data: {
      request: updatedRequest,
      blockchain: blockchainResult,
    },
  });
});

/**
 * @route   GET /api/requests/incoming
 * @desc    Get incoming access requests (for the current user's KYC)
 * @access  Private
 */
const getIncomingRequests = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from("access_requests")
    .select(`
      *,
      requester:profiles!access_requests_requester_id_fkey(id, name, email, role)
    `, { count: "exact" })
    .eq("target_user_id", req.user.id);

  if (status) {
    query = query.eq("status", status);
  }

  const { data: requests, error, count } = await query
    .order("created_at", { ascending: false })
    .range(offset, offset + parseInt(limit) - 1);

  if (error) {
    throw ApiError.internal("Failed to fetch incoming requests");
  }

  res.status(200).json({
    success: true,
    data: {
      requests,
      pagination: {
        total: count,
        page: parseInt(page),
        pages: Math.ceil(count / limit),
      },
    },
  });
});

/**
 * @route   GET /api/requests/outgoing
 * @desc    Get outgoing access requests (requests made by current user)
 * @access  Private
 */
const getOutgoingRequests = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from("access_requests")
    .select(`
      *,
      target_user:profiles!access_requests_target_user_id_fkey(id, name, email)
    `, { count: "exact" })
    .eq("requester_id", req.user.id);

  if (status) {
    query = query.eq("status", status);
  }

  const { data: requests, error, count } = await query
    .order("created_at", { ascending: false })
    .range(offset, offset + parseInt(limit) - 1);

  if (error) {
    throw ApiError.internal("Failed to fetch outgoing requests");
  }

  res.status(200).json({
    success: true,
    data: {
      requests,
      pagination: {
        total: count,
        page: parseInt(page),
        pages: Math.ceil(count / limit),
      },
    },
  });
});

module.exports = {
  requestAccess,
  approveAccess,
  denyAccess,
  getIncomingRequests,
  getOutgoingRequests,
};
