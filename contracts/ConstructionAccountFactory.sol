// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.23;

import "@account-abstraction/contracts/samples/SimpleAccountFactory.sol";
import "@account-abstraction/contracts/interfaces/IEntryPoint.sol";

/// @title ConstructionAccountFactory
/// @notice Project-owned factory. Inherits AA SimpleAccountFactory as-is.
///         Implementation (SimpleAccount) is deployed inside the parent constructor.
///         EntryPoint calls createAccount() on THIS contract address via initCode.
contract ConstructionAccountFactory is SimpleAccountFactory {
    string public constant VERSION = "1.0.0";

    constructor(IEntryPoint entryPoint) SimpleAccountFactory(entryPoint) {}
}
