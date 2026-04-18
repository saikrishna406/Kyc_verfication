const { supabaseAdmin } = require("../config/supabase");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const logger = require("../utils/logger");

/**
 * @route   POST /api/register
 * @desc    Register a new user via Supabase Auth
 * @access  Public
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, walletAddress } = req.body;

  // Create user in Supabase Auth (profile auto-created via DB trigger)
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // Auto-confirm for dev
    user_metadata: {
      name,
      role: role || "user",
    },
  });

  if (authError) {
    logger.error(`Registration failed: ${authError.message}`);
    if (authError.message.includes("already")) {
      throw ApiError.badRequest("User with this email already exists");
    }
    throw ApiError.badRequest(authError.message);
  }

  // Update profile with wallet address if provided
  if (walletAddress) {
    await supabaseAdmin
      .from("profiles")
      .update({ wallet_address: walletAddress })
      .eq("id", authData.user.id);
  }

  // Fetch the created profile
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", authData.user.id)
    .single();

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: authData.user.id,
    action: "register",
    description: `New ${role || "user"} registered: ${email}`,
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(`User registered: ${email} (${role || "user"})`);

  // Sign in to get session token
  const { data: signInData, error: signInError } = await supabaseAdmin.auth.signInWithPassword({
    email,
    password,
  });

  res.status(201).json({
    success: true,
    message: "Registration successful",
    data: {
      user: profile,
      session: signInData?.session || null,
    },
  });
});

/**
 * @route   POST /api/login
 * @desc    Login user via Supabase Auth
 * @access  Public
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const { data, error } = await supabaseAdmin.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    // Log failed attempt
    await supabaseAdmin.from("activity_logs").insert({
      action: "login",
      description: `Failed login attempt for: ${email}`,
      ip_address: req.ip,
      user_agent: req.get("User-Agent"),
      status: "failure",
    });

    logger.warn(`Failed login attempt: ${email}`);
    throw ApiError.unauthorized("Invalid email or password");
  }

  // Fetch profile
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", data.user.id)
    .single();

  // Log activity
  await supabaseAdmin.from("activity_logs").insert({
    user_id: data.user.id,
    action: "login",
    description: `User logged in: ${email}`,
    ip_address: req.ip,
    user_agent: req.get("User-Agent"),
  });

  logger.info(`User logged in: ${email}`);

  res.status(200).json({
    success: true,
    message: "Login successful",
    data: {
      user: profile,
      session: data.session,
    },
  });
});

/**
 * @route   GET /api/me
 * @desc    Get current user profile
 * @access  Private
 */
const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: { user: req.user },
  });
});

/**
 * @route   PUT /api/profile
 * @desc    Update user profile
 * @access  Private
 */
const updateProfile = asyncHandler(async (req, res) => {
  const { name, walletAddress } = req.body;

  const updateFields = {};
  if (name) updateFields.name = name;
  if (walletAddress) updateFields.wallet_address = walletAddress;

  const { data: profile, error } = await supabaseAdmin
    .from("profiles")
    .update(updateFields)
    .eq("id", req.user.id)
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw ApiError.badRequest("Wallet address already in use");
    }
    throw ApiError.internal("Failed to update profile");
  }

  res.status(200).json({
    success: true,
    message: "Profile updated",
    data: { user: profile },
  });
});

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
};
