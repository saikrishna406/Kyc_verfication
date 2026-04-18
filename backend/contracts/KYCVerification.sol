// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title KYCVerification
 * @dev Smart contract for decentralized KYC verification system
 * @notice Manages KYC document hashes, verification status, and access control
 */
contract KYCVerification {
    // ──────────────────────────────────────────────
    //  Enums
    // ──────────────────────────────────────────────

    enum KYCStatus {
        NotSubmitted,
        Pending,
        Verified,
        Rejected
    }

    enum AccessStatus {
        NotRequested,
        Pending,
        Approved,
        Denied
    }

    // ──────────────────────────────────────────────
    //  Structs
    // ──────────────────────────────────────────────

    struct KYCData {
        string ipfsHash;
        KYCStatus status;
        uint256 timestamp;
        address verifiedBy;
    }

    struct AccessRequest {
        address requester;
        AccessStatus status;
        uint256 requestedAt;
        uint256 respondedAt;
    }

    // ──────────────────────────────────────────────
    //  State Variables
    // ──────────────────────────────────────────────

    address public admin;

    // user address => KYC data
    mapping(address => KYCData) private kycRecords;

    // user address => (requester address => AccessRequest)
    mapping(address => mapping(address => AccessRequest)) private accessRequests;

    // user address => list of requester addresses
    mapping(address => address[]) private accessRequesterList;

    // ──────────────────────────────────────────────
    //  Events
    // ──────────────────────────────────────────────

    event KYCUploaded(address indexed user, string ipfsHash, uint256 timestamp);
    event KYCVerified(address indexed user, address indexed verifier, uint256 timestamp);
    event KYCRejected(address indexed user, address indexed rejector, uint256 timestamp);
    event AccessRequested(address indexed user, address indexed requester, uint256 timestamp);
    event AccessApproved(address indexed user, address indexed requester, uint256 timestamp);
    event AccessDenied(address indexed user, address indexed requester, uint256 timestamp);

    // ──────────────────────────────────────────────
    //  Modifiers
    // ──────────────────────────────────────────────

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin can perform this action");
        _;
    }

    // ──────────────────────────────────────────────
    //  Constructor
    // ──────────────────────────────────────────────

    constructor() {
        admin = msg.sender;
    }

    // ──────────────────────────────────────────────
    //  KYC Functions
    // ──────────────────────────────────────────────

    /**
     * @dev Upload KYC document hash to blockchain
     * @param _ipfsHash The IPFS hash of the uploaded KYC document
     */
    function uploadKYC(string memory _ipfsHash) external {
        require(bytes(_ipfsHash).length > 0, "IPFS hash cannot be empty");

        kycRecords[msg.sender] = KYCData({
            ipfsHash: _ipfsHash,
            status: KYCStatus.Pending,
            timestamp: block.timestamp,
            verifiedBy: address(0)
        });

        emit KYCUploaded(msg.sender, _ipfsHash, block.timestamp);
    }

    /**
     * @dev Verify a user's KYC (admin only)
     * @param _user The address of the user whose KYC is being verified
     */
    function verifyKYC(address _user) external onlyAdmin {
        require(
            kycRecords[_user].status == KYCStatus.Pending,
            "KYC is not in pending state"
        );

        kycRecords[_user].status = KYCStatus.Verified;
        kycRecords[_user].verifiedBy = msg.sender;

        emit KYCVerified(_user, msg.sender, block.timestamp);
    }

    /**
     * @dev Reject a user's KYC (admin only)
     * @param _user The address of the user whose KYC is being rejected
     */
    function rejectKYC(address _user) external onlyAdmin {
        require(
            kycRecords[_user].status == KYCStatus.Pending,
            "KYC is not in pending state"
        );

        kycRecords[_user].status = KYCStatus.Rejected;
        kycRecords[_user].verifiedBy = msg.sender;

        emit KYCRejected(_user, msg.sender, block.timestamp);
    }

    /**
     * @dev Get KYC data for a user (only the user or approved requesters)
     * @param _user The address to query
     */
    function getKYC(
        address _user
    )
        external
        view
        returns (string memory ipfsHash, KYCStatus status, uint256 timestamp)
    {
        // User can view their own data, admin can view any, approved requesters can view
        require(
            msg.sender == _user ||
                msg.sender == admin ||
                accessRequests[_user][msg.sender].status ==
                AccessStatus.Approved,
            "Not authorized to view KYC data"
        );

        KYCData memory data = kycRecords[_user];
        return (data.ipfsHash, data.status, data.timestamp);
    }

    /**
     * @dev Get KYC status for a user
     * @param _user The address to query
     */
    function getKYCStatus(address _user) external view returns (KYCStatus) {
        return kycRecords[_user].status;
    }

    // ──────────────────────────────────────────────
    //  Access Request Functions
    // ──────────────────────────────────────────────

    /**
     * @dev Request access to a user's KYC data
     * @param _user The address of the user whose KYC data access is being requested
     */
    function requestAccess(address _user) external {
        require(_user != msg.sender, "Cannot request access to own KYC");
        require(
            kycRecords[_user].status == KYCStatus.Verified,
            "User KYC is not verified"
        );
        require(
            accessRequests[_user][msg.sender].status !=
                AccessStatus.Pending,
            "Access request already pending"
        );

        accessRequests[_user][msg.sender] = AccessRequest({
            requester: msg.sender,
            status: AccessStatus.Pending,
            requestedAt: block.timestamp,
            respondedAt: 0
        });

        accessRequesterList[_user].push(msg.sender);

        emit AccessRequested(_user, msg.sender, block.timestamp);
    }

    /**
     * @dev Approve access to KYC data (only the KYC owner)
     * @param _requester The address requesting access
     */
    function approveAccess(address _requester) external {
        require(
            accessRequests[msg.sender][_requester].status ==
                AccessStatus.Pending,
            "No pending access request"
        );

        accessRequests[msg.sender][_requester].status = AccessStatus.Approved;
        accessRequests[msg.sender][_requester].respondedAt = block.timestamp;

        emit AccessApproved(msg.sender, _requester, block.timestamp);
    }

    /**
     * @dev Deny access to KYC data (only the KYC owner)
     * @param _requester The address requesting access
     */
    function denyAccess(address _requester) external {
        require(
            accessRequests[msg.sender][_requester].status ==
                AccessStatus.Pending,
            "No pending access request"
        );

        accessRequests[msg.sender][_requester].status = AccessStatus.Denied;
        accessRequests[msg.sender][_requester].respondedAt = block.timestamp;

        emit AccessDenied(msg.sender, _requester, block.timestamp);
    }

    /**
     * @dev Get the access request status
     * @param _user The KYC owner address
     * @param _requester The requester address
     */
    function getAccessStatus(
        address _user,
        address _requester
    ) external view returns (AccessStatus) {
        return accessRequests[_user][_requester].status;
    }

    /**
     * @dev Get all access requesters for the caller
     */
    function getMyAccessRequesters()
        external
        view
        returns (address[] memory)
    {
        return accessRequesterList[msg.sender];
    }

    /**
     * @dev Transfer admin role
     * @param _newAdmin New admin address
     */
    function transferAdmin(address _newAdmin) external onlyAdmin {
        require(_newAdmin != address(0), "Invalid address");
        admin = _newAdmin;
    }
}
