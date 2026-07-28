// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.23;

/* solhint-disable reason-string */
/* solhint-disable no-inline-assembly */

import "@account-abstraction/contracts/core/BasePaymaster.sol";
import "@account-abstraction/contracts/core/UserOperationLib.sol";
import "@account-abstraction/contracts/core/Helpers.sol";
import "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import "./KycRegistry.sol";
import "./MilestoneEscrow.sol";

/// @title SponsorPaymaster
/// @notice Gas sponsorship for KYC-approved smart accounts.
///         Backend signature (VerifyingPaymaster pattern) + on-chain policy:
///         - sender in KycRegistry
///         - callData only: usdc.approve(escrow) and/or escrow.deposit(...)
contract SponsorPaymaster is BasePaymaster {
    using UserOperationLib for PackedUserOperation;

    bytes4 private constant EXECUTE_SELECTOR =
        bytes4(keccak256("execute(address,uint256,bytes)"));
    bytes4 private constant EXECUTE_BATCH_SELECTOR =
        bytes4(keccak256("executeBatch(address[],uint256[],bytes[])"));
    bytes4 private constant APPROVE_SELECTOR =
        bytes4(keccak256("approve(address,uint256)"));
    bytes4 private constant DEPOSIT_SELECTOR =
        bytes4(keccak256("deposit(uint256,uint256)"));

    uint256 private constant VALID_TIMESTAMP_OFFSET = PAYMASTER_DATA_OFFSET;
    uint256 private constant SIGNATURE_OFFSET = VALID_TIMESTAMP_OFFSET + 64;

    address public immutable verifyingSigner;
    KycRegistry public immutable kycRegistry;
    MilestoneEscrow public immutable escrow;
    IERC20 public immutable usdc;

    event PolicyUpdated(address kycRegistry, address escrow, address usdc);

    constructor(
        IEntryPoint entryPoint,
        address verifyingSigner_,
        KycRegistry kycRegistry_,
        MilestoneEscrow escrow_,
        IERC20 usdc_
    ) BasePaymaster(entryPoint) {
        require(verifyingSigner_ != address(0), "SponsorPaymaster: zero signer");
        require(address(kycRegistry_) != address(0), "SponsorPaymaster: zero registry");
        require(address(escrow_) != address(0), "SponsorPaymaster: zero escrow");
        require(address(usdc_) != address(0), "SponsorPaymaster: zero usdc");

        verifyingSigner = verifyingSigner_;
        kycRegistry = kycRegistry_;
        escrow = escrow_;
        usdc = usdc_;

        emit PolicyUpdated(address(kycRegistry_), address(escrow_), address(usdc_));
    }

    /// @notice Hash for backend to sign off-chain (same layout as VerifyingPaymaster).
    function getHash(PackedUserOperation calldata userOp, uint48 validUntil, uint48 validAfter)
        public
        view
        returns (bytes32)
    {
        address sender = userOp.getSender();
        return keccak256(
            abi.encode(
                sender,
                userOp.nonce,
                keccak256(userOp.initCode),
                keccak256(userOp.callData),
                userOp.accountGasLimits,
                uint256(
                    bytes32(
                        userOp.paymasterAndData[PAYMASTER_VALIDATION_GAS_OFFSET:PAYMASTER_DATA_OFFSET]
                    )
                ),
                userOp.preVerificationGas,
                userOp.gasFees,
                block.chainid,
                address(this),
                validUntil,
                validAfter
            )
        );
    }

    function parsePaymasterAndData(bytes calldata paymasterAndData)
        public
        pure
        returns (uint48 validUntil, uint48 validAfter, bytes calldata signature)
    {
        (validUntil, validAfter) = abi.decode(paymasterAndData[VALID_TIMESTAMP_OFFSET:], (uint48, uint48));
        signature = paymasterAndData[SIGNATURE_OFFSET:];
    }

    function _validatePaymasterUserOp(
        PackedUserOperation calldata userOp,
        bytes32,
        uint256 requiredPreFund
    ) internal view override returns (bytes memory context, uint256 validationData) {
        requiredPreFund;

        if (!kycRegistry.isApproved(userOp.getSender())) {
            return ("", SIG_VALIDATION_FAILED);
        }

        if (!_isAllowedCallData(userOp.callData)) {
            return ("", SIG_VALIDATION_FAILED);
        }

        (uint48 validUntil, uint48 validAfter, bytes calldata signature) =
            parsePaymasterAndData(userOp.paymasterAndData);

        require(
            signature.length == 64 || signature.length == 65,
            "SponsorPaymaster: invalid signature length"
        );

        bytes32 hash = MessageHashUtils.toEthSignedMessageHash(getHash(userOp, validUntil, validAfter));

        if (verifyingSigner != ECDSA.recover(hash, signature)) {
            return ("", _packValidationData(true, validUntil, validAfter));
        }

        return ("", _packValidationData(false, validUntil, validAfter));
    }

    function _isAllowedCallData(bytes calldata callData) internal view returns (bool) {
        if (callData.length < 4) {
            return false;
        }

        bytes4 selector = bytes4(callData[:4]);

        if (selector == EXECUTE_SELECTOR) {
            return _validateExecuteCall(callData[4:]);
        }

        if (selector == EXECUTE_BATCH_SELECTOR) {
            return _validateExecuteBatchCall(callData[4:]);
        }

        return false;
    }

    function _validateExecuteCall(bytes calldata executeCalldata) internal view returns (bool) {
        (address target, , bytes memory data) = abi.decode(
            executeCalldata,
            (address, uint256, bytes)
        );
        return _isAllowedSingleCall(target, data);
    }

    function _validateExecuteBatchCall(bytes calldata batchCalldata) internal view returns (bool) {
        (address[] memory targets, , bytes[] memory datas) = abi.decode(
            batchCalldata,
            (address[], uint256[], bytes[])
        );

        if (targets.length == 0 || targets.length != datas.length) {
            return false;
        }

        bool hasDeposit = false;

        for (uint256 i = 0; i < targets.length; i++) {
            if (_isDepositCall(targets[i], datas[i])) {
                hasDeposit = true;
                continue;
            }
            if (_isApproveCall(targets[i], datas[i])) {
                continue;
            }
            return false;
        }

        return hasDeposit;
    }

    function _isAllowedSingleCall(address target, bytes memory data) internal view returns (bool) {
        return _isApproveCall(target, data) || _isDepositCall(target, data);
    }

    function _isApproveCall(address target, bytes memory data) internal view returns (bool) {
        if (target != address(usdc) || data.length < 4) {
            return false;
        }
        if (_readSelector(data) != APPROVE_SELECTOR) {
            return false;
        }
        (address spender,) = abi.decode(_payload(data), (address, uint256));
        return spender == address(escrow);
    }

    function _isDepositCall(address target, bytes memory data) internal view returns (bool) {
        if (target != address(escrow) || data.length < 4) {
            return false;
        }
        if (_readSelector(data) != DEPOSIT_SELECTOR) {
            return false;
        }
        (uint256 milestoneId, uint256 amount) = abi.decode(_payload(data), (uint256, uint256));
        if (amount == 0) {
            return false;
        }

        (, , , MilestoneEscrow.Status status) = escrow.milestones(milestoneId);
        return status == MilestoneEscrow.Status.Open || status == MilestoneEscrow.Status.Funded;
    }

    function _readSelector(bytes memory data) internal pure returns (bytes4 selector) {
        require(data.length >= 4, "SponsorPaymaster: short data");
        assembly {
            selector := mload(add(data, 32))
        }
    }

    function _payload(bytes memory data) internal pure returns (bytes memory payload) {
        require(data.length >= 4, "SponsorPaymaster: short data");
        payload = new bytes(data.length - 4);
        for (uint256 i = 0; i < payload.length; i++) {
            payload[i] = data[i + 4];
        }
    }
}
