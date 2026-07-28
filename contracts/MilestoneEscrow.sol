// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @title MilestoneEscrow
/// @notice Minimal milestone escrow: deposit USDC, admin releases to contractor.
contract MilestoneEscrow is Ownable {
    IERC20 public immutable usdc;

    enum Status {
        None,
        Open,
        Funded,
        Released
    }

    struct Milestone {
        address beneficiary;
        uint256 targetAmount;
        uint256 fundedAmount;
        Status status;
    }

    mapping(uint256 milestoneId => Milestone) public milestones;

    event MilestoneCreated(
        uint256 indexed milestoneId,
        address indexed beneficiary,
        uint256 targetAmount
    );

    event Deposited(
        uint256 indexed milestoneId,
        address indexed from,
        uint256 amount,
        uint256 fundedAmount
    );

    event Released(uint256 indexed milestoneId, address indexed beneficiary, uint256 amount);

    constructor(address usdcToken) Ownable(msg.sender) {
        require(usdcToken != address(0), "MilestoneEscrow: zero usdc");
        usdc = IERC20(usdcToken);
    }

    function createMilestone(
        uint256 milestoneId,
        address beneficiary,
        uint256 targetAmount
    ) external onlyOwner {
        Milestone storage milestone = milestones[milestoneId];
        
        require(milestone.status == Status.None, "MilestoneEscrow: exists");
        require(beneficiary != address(0), "MilestoneEscrow: zero beneficiary");
        require(targetAmount > 0, "MilestoneEscrow: zero target");

        milestone.beneficiary = beneficiary;
        milestone.targetAmount = targetAmount;
        milestone.status = Status.Open;

        emit MilestoneCreated(milestoneId, beneficiary, targetAmount);
    }

    function deposit(uint256 milestoneId, uint256 amount) external {
        require(amount > 0, "MilestoneEscrow: zero amount");

        Milestone storage milestone = milestones[milestoneId];
        
        require(
            milestone.status == Status.Open || milestone.status == Status.Funded,
            "MilestoneEscrow: not open"
        );

        require(
            usdc.transferFrom(msg.sender, address(this), amount),
            "MilestoneEscrow: transfer failed"
        );

        milestone.fundedAmount += amount;
        
        if (milestone.fundedAmount >= milestone.targetAmount) {
            milestone.status = Status.Funded;
        }

        emit Deposited(milestoneId, msg.sender, amount, milestone.fundedAmount);
    }

    function release(uint256 milestoneId) external onlyOwner {
        Milestone storage milestone = milestones[milestoneId];
        require(milestone.status == Status.Funded, "MilestoneEscrow: not funded");

        uint256 amount = milestone.fundedAmount;
        milestone.status = Status.Released;

        require(
            usdc.transfer(milestone.beneficiary, amount),
            "MilestoneEscrow: release failed"
        );

        emit Released(milestoneId, milestone.beneficiary, amount);
    }
}
