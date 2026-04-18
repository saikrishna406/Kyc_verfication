const { ethers } = require("ethers");
const config = require("../config");
const logger = require("../utils/logger");
const ApiError = require("../utils/ApiError");

// ABI — only the functions we use from the smart contract
const KYC_ABI = [
  "function uploadKYC(string memory _ipfsHash) external",
  "function verifyKYC(address _user) external",
  "function rejectKYC(address _user) external",
  "function getKYC(address _user) external view returns (string memory ipfsHash, uint8 status, uint256 timestamp)",
  "function getKYCStatus(address _user) external view returns (uint8)",
  "function requestAccess(address _user) external",
  "function approveAccess(address _requester) external",
  "function denyAccess(address _requester) external",
  "function getAccessStatus(address _user, address _requester) external view returns (uint8)",
  "function getMyAccessRequesters() external view returns (address[])",
  "function admin() external view returns (address)",
  "event KYCUploaded(address indexed user, string ipfsHash, uint256 timestamp)",
  "event KYCVerified(address indexed user, address indexed verifier, uint256 timestamp)",
  "event AccessRequested(address indexed user, address indexed requester, uint256 timestamp)",
  "event AccessApproved(address indexed user, address indexed requester, uint256 timestamp)",
];

const KYC_STATUS_MAP = {
  0: "not_submitted",
  1: "pending",
  2: "verified",
  3: "rejected",
};

const ACCESS_STATUS_MAP = {
  0: "not_requested",
  1: "pending",
  2: "approved",
  3: "denied",
};

let provider = null;
let signer = null;
let contract = null;

/**
 * Initialize blockchain connection
 */
const initBlockchain = () => {
  try {
    if (!config.kycContractAddress || config.kycContractAddress === "0xYourDeployedContractAddress") {
      logger.warn("KYC contract address not set — blockchain features disabled");
      return false;
    }

    // Use Sepolia or local node
    const rpcUrl = config.sepoliaRpcUrl || "http://127.0.0.1:8545";
    provider = new ethers.JsonRpcProvider(rpcUrl);

    if (config.deployerPrivateKey) {
      signer = new ethers.Wallet(config.deployerPrivateKey, provider);
      contract = new ethers.Contract(config.kycContractAddress, KYC_ABI, signer);
      logger.info(`Blockchain connected — contract: ${config.kycContractAddress}`);
    } else {
      // Read-only mode
      contract = new ethers.Contract(config.kycContractAddress, KYC_ABI, provider);
      logger.info("Blockchain connected in read-only mode (no private key)");
    }

    return true;
  } catch (error) {
    logger.error(`Blockchain init failed: ${error.message}`);
    return false;
  }
};

/**
 * Upload KYC hash to blockchain
 * @param {string} ipfsHash - IPFS CID of the KYC document
 * @param {string} userPrivateKey - Optional: user's private key to sign tx
 */
const uploadKYCToBlockchain = async (ipfsHash, userPrivateKey = null) => {
  try {
    if (!contract) throw ApiError.internal("Blockchain not initialized");

    let txContract = contract;
    if (userPrivateKey) {
      const userSigner = new ethers.Wallet(userPrivateKey, provider);
      txContract = new ethers.Contract(config.kycContractAddress, KYC_ABI, userSigner);
    }

    const tx = await txContract.uploadKYC(ipfsHash);
    const receipt = await tx.wait();

    logger.info(`KYC uploaded on-chain. Tx: ${receipt.hash}`);

    return {
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
    };
  } catch (error) {
    logger.error(`Blockchain uploadKYC failed: ${error.message}`);
    throw ApiError.internal(`Blockchain transaction failed: ${error.reason || error.message}`);
  }
};

/**
 * Verify KYC on blockchain (admin only)
 */
const verifyKYCOnBlockchain = async (userAddress) => {
  try {
    if (!contract) throw ApiError.internal("Blockchain not initialized");

    const tx = await contract.verifyKYC(userAddress);
    const receipt = await tx.wait();

    logger.info(`KYC verified on-chain for ${userAddress}. Tx: ${receipt.hash}`);
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  } catch (error) {
    logger.error(`Blockchain verifyKYC failed: ${error.message}`);
    throw ApiError.internal(`Blockchain verification failed: ${error.reason || error.message}`);
  }
};

/**
 * Reject KYC on blockchain (admin only)
 */
const rejectKYCOnBlockchain = async (userAddress) => {
  try {
    if (!contract) throw ApiError.internal("Blockchain not initialized");

    const tx = await contract.rejectKYC(userAddress);
    const receipt = await tx.wait();

    logger.info(`KYC rejected on-chain for ${userAddress}. Tx: ${receipt.hash}`);
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  } catch (error) {
    logger.error(`Blockchain rejectKYC failed: ${error.message}`);
    throw ApiError.internal(`Blockchain rejection failed: ${error.reason || error.message}`);
  }
};

/**
 * Get KYC status from blockchain
 */
const getKYCStatusFromBlockchain = async (userAddress) => {
  try {
    if (!contract) return null;

    const status = await contract.getKYCStatus(userAddress);
    return KYC_STATUS_MAP[Number(status)] || "unknown";
  } catch (error) {
    logger.error(`Blockchain getKYCStatus failed: ${error.message}`);
    return null;
  }
};

/**
 * Get full KYC data from blockchain
 */
const getKYCFromBlockchain = async (userAddress, callerPrivateKey = null) => {
  try {
    if (!contract) return null;

    let readContract = contract;
    if (callerPrivateKey) {
      const callerSigner = new ethers.Wallet(callerPrivateKey, provider);
      readContract = new ethers.Contract(config.kycContractAddress, KYC_ABI, callerSigner);
    }

    const [ipfsHash, status, timestamp] = await readContract.getKYC(userAddress);

    return {
      ipfsHash,
      status: KYC_STATUS_MAP[Number(status)] || "unknown",
      timestamp: Number(timestamp),
      timestampHuman: new Date(Number(timestamp) * 1000).toISOString(),
    };
  } catch (error) {
    logger.error(`Blockchain getKYC failed: ${error.message}`);
    return null;
  }
};

/**
 * Request access to a user's KYC data on blockchain
 */
const requestAccessOnBlockchain = async (targetUserAddress, requesterPrivateKey = null) => {
  try {
    if (!contract) throw ApiError.internal("Blockchain not initialized");

    let txContract = contract;
    if (requesterPrivateKey) {
      const requesterSigner = new ethers.Wallet(requesterPrivateKey, provider);
      txContract = new ethers.Contract(config.kycContractAddress, KYC_ABI, requesterSigner);
    }

    const tx = await txContract.requestAccess(targetUserAddress);
    const receipt = await tx.wait();

    logger.info(`Access requested on-chain for ${targetUserAddress}. Tx: ${receipt.hash}`);
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  } catch (error) {
    logger.error(`Blockchain requestAccess failed: ${error.message}`);
    throw ApiError.internal(`Blockchain access request failed: ${error.reason || error.message}`);
  }
};

/**
 * Approve access on blockchain
 */
const approveAccessOnBlockchain = async (requesterAddress, ownerPrivateKey = null) => {
  try {
    if (!contract) throw ApiError.internal("Blockchain not initialized");

    let txContract = contract;
    if (ownerPrivateKey) {
      const ownerSigner = new ethers.Wallet(ownerPrivateKey, provider);
      txContract = new ethers.Contract(config.kycContractAddress, KYC_ABI, ownerSigner);
    }

    const tx = await txContract.approveAccess(requesterAddress);
    const receipt = await tx.wait();

    logger.info(`Access approved on-chain for requester ${requesterAddress}. Tx: ${receipt.hash}`);
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  } catch (error) {
    logger.error(`Blockchain approveAccess failed: ${error.message}`);
    throw ApiError.internal(`Blockchain approve failed: ${error.reason || error.message}`);
  }
};

/**
 * Deny access on blockchain
 */
const denyAccessOnBlockchain = async (requesterAddress, ownerPrivateKey = null) => {
  try {
    if (!contract) throw ApiError.internal("Blockchain not initialized");

    let txContract = contract;
    if (ownerPrivateKey) {
      const ownerSigner = new ethers.Wallet(ownerPrivateKey, provider);
      txContract = new ethers.Contract(config.kycContractAddress, KYC_ABI, ownerSigner);
    }

    const tx = await txContract.denyAccess(requesterAddress);
    const receipt = await tx.wait();

    logger.info(`Access denied on-chain for requester ${requesterAddress}. Tx: ${receipt.hash}`);
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  } catch (error) {
    logger.error(`Blockchain denyAccess failed: ${error.message}`);
    throw ApiError.internal(`Blockchain deny failed: ${error.reason || error.message}`);
  }
};

/**
 * Check if blockchain is connected
 */
const isBlockchainReady = () => !!contract;

module.exports = {
  initBlockchain,
  isBlockchainReady,
  uploadKYCToBlockchain,
  verifyKYCOnBlockchain,
  rejectKYCOnBlockchain,
  getKYCStatusFromBlockchain,
  getKYCFromBlockchain,
  requestAccessOnBlockchain,
  approveAccessOnBlockchain,
  denyAccessOnBlockchain,
};
