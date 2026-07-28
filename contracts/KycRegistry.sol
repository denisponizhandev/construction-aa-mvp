// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import "@openzeppelin/contracts/access/Ownable.sol";

/// @title KycRegistry
/// @notice On-chain allowlist for investor smart accounts after off-chain KYC/KYB.
contract KycRegistry is Ownable {
    mapping(address account => bool) public approved;
    mapping(address account => bytes32 kybEntityId) public kybEntityId;

    event InvestorRegistered(address indexed account, bytes32 indexed entityId);
    event InvestorRevoked(address indexed account);

    constructor() Ownable(msg.sender) {}

    function registerInvestor(address account, bytes32 entityId) external onlyOwner {
        require(account != address(0), "KycRegistry: zero account");
        approved[account] = true;
        kybEntityId[account] = entityId;
        emit InvestorRegistered(account, entityId);
    }

    function revokeInvestor(address account) external onlyOwner {
        approved[account] = false;
        emit InvestorRevoked(account);
    }

    function isApproved(address account) external view returns (bool) {
        return approved[account];
    }
}
