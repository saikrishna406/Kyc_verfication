const { createClient } = require("@supabase/supabase-js");
const config = require("./index");
const logger = require("../utils/logger");

if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
  logger.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env");
  process.exit(1);
}

/**
 * Admin client — uses service_role key.
 * Has full access to all tables, bypasses RLS.
 * Use in server-side operations only.
 */
const supabaseAdmin = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

/**
 * Create a per-request Supabase client authenticated as the user.
 * Used to respect Row Level Security (RLS) policies.
 * @param {string} accessToken - The user's JWT from Supabase Auth
 */
const createUserClient = (accessToken) => {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
};

/**
 * Test Supabase connection
 */
const testSupabaseConnection = async () => {
  try {
    const { data, error } = await supabaseAdmin.from("profiles").select("count").limit(1);
    if (error && error.code === "42P01") {
      // Table doesn't exist yet — that's ok, will be created via migration
      logger.warn("Supabase connected but tables not yet created. Run the SQL migration.");
      return true;
    }
    if (error) {
      logger.warn(`Supabase query test: ${error.message}`);
    }
    logger.info("Supabase connection verified ✓");
    return true;
  } catch (error) {
    logger.error(`Supabase connection failed: ${error.message}`);
    return false;
  }
};

module.exports = {
  supabaseAdmin,
  createUserClient,
  testSupabaseConnection,
};
