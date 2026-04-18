require("dotenv").config();

module.exports = {
  // Server
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || "development",

  // Supabase
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,

  // Pinata (IPFS)
  pinataApiKey: process.env.PINATA_API_KEY,
  pinataSecretKey: process.env.PINATA_SECRET_KEY,
  pinataJwt: process.env.PINATA_JWT,

  // Blockchain
  deployerPrivateKey: process.env.DEPLOYER_PRIVATE_KEY,
  kycContractAddress: process.env.KYC_CONTRACT_ADDRESS,
  sepoliaRpcUrl: process.env.SEPOLIA_RPC_URL,

  // CORS
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:3000",
};
