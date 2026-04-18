const axios = require("axios");
const FormData = require("form-data");
const config = require("../config");
const logger = require("../utils/logger");
const ApiError = require("../utils/ApiError");

const PINATA_BASE_URL = "https://api.pinata.cloud";

/**
 * Upload a file buffer to IPFS via Pinata
 * @param {Buffer} fileBuffer - The file content as a buffer
 * @param {string} fileName - Original file name
 * @param {object} metadata - Optional metadata to attach
 * @returns {object} { ipfsHash, pinataUrl }
 */
const uploadToIPFS = async (fileBuffer, fileName, metadata = {}) => {
  try {
    const formData = new FormData();
    formData.append("file", fileBuffer, { filename: fileName });

    // Add pinata metadata
    const pinataMetadata = JSON.stringify({
      name: fileName,
      keyvalues: {
        ...metadata,
        uploadedAt: new Date().toISOString(),
      },
    });
    formData.append("pinataMetadata", pinataMetadata);

    // Pin options
    const pinataOptions = JSON.stringify({
      cidVersion: 1,
    });
    formData.append("pinataOptions", pinataOptions);

    const response = await axios.post(
      `${PINATA_BASE_URL}/pinning/pinFileToIPFS`,
      formData,
      {
        maxBodyLength: Infinity,
        headers: {
          ...formData.getHeaders(),
          Authorization: `Bearer ${config.pinataJwt}`,
        },
      }
    );

    const { IpfsHash, PinSize, Timestamp } = response.data;

    logger.info(`File uploaded to IPFS: ${IpfsHash}`);

    return {
      ipfsHash: IpfsHash,
      pinSize: PinSize,
      timestamp: Timestamp,
      pinataUrl: `https://gateway.pinata.cloud/ipfs/${IpfsHash}`,
    };
  } catch (error) {
    logger.error(`IPFS upload failed: ${error.message}`);

    if (error.response) {
      throw ApiError.internal(
        `IPFS upload failed: ${error.response.data?.error || error.message}`
      );
    }
    throw ApiError.internal("Failed to upload file to IPFS. Please try again.");
  }
};

/**
 * Unpin a file from IPFS via Pinata
 * @param {string} ipfsHash - The CID to unpin
 */
const unpinFromIPFS = async (ipfsHash) => {
  try {
    await axios.delete(`${PINATA_BASE_URL}/pinning/unpin/${ipfsHash}`, {
      headers: {
        Authorization: `Bearer ${config.pinataJwt}`,
      },
    });
    logger.info(`File unpinned from IPFS: ${ipfsHash}`);
  } catch (error) {
    logger.error(`IPFS unpin failed: ${error.message}`);
  }
};

/**
 * Test Pinata connection
 */
const testPinataConnection = async () => {
  try {
    const response = await axios.get(
      `${PINATA_BASE_URL}/data/testAuthentication`,
      {
        headers: {
          Authorization: `Bearer ${config.pinataJwt}`,
        },
      }
    );
    logger.info("Pinata connection verified ✓");
    return response.data;
  } catch (error) {
    logger.warn("Pinata connection failed — IPFS features will not work");
    return null;
  }
};

module.exports = {
  uploadToIPFS,
  unpinFromIPFS,
  testPinataConnection,
};
