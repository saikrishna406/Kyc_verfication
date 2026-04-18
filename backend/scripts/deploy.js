const hre = require("hardhat");

async function main() {
  console.log("🚀 Deploying KYCVerification contract...\n");

  const KYCVerification = await hre.ethers.getContractFactory("KYCVerification");
  const kyc = await KYCVerification.deploy();

  await kyc.waitForDeployment();

  const address = await kyc.getAddress();

  console.log("✅ KYCVerification deployed to:", address);
  console.log("\n📋 Next steps:");
  console.log(`   1. Copy the contract address: ${address}`);
  console.log("   2. Paste it in your .env file as KYC_CONTRACT_ADDRESS");
  console.log("   3. Start the backend server: npm run dev\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Deployment failed:", error);
    process.exit(1);
  });
