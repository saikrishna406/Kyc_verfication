const { supabaseAdmin } = require("../config/supabase");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

/**
 * Protect routes — verify Supabase Auth JWT token
 * Extracts Bearer token → verifies with Supabase → attaches user to req
 */
const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    throw ApiError.unauthorized("Not authorized, no token provided");
  }

  // Verify token with Supabase
  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    throw ApiError.unauthorized("Invalid or expired token");
  }

  // Fetch user profile from profiles table
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    throw ApiError.unauthorized("User profile not found");
  }

  // Attach to request
  req.user = {
    id: user.id,
    email: user.email,
    ...profile,
  };
  req.accessToken = token;

  next();
});

/**
 * Restrict routes to specific roles
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      throw ApiError.forbidden(
        `Role '${req.user.role}' is not authorized for this action`
      );
    }
    next();
  };
};

module.exports = { protect, authorize };
