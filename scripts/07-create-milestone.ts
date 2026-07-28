import { network } from "hardhat";
import { patchDeployments, requireDeployedAddress } from "./lib/deployments.js";
import { optionalEnv, requireEnv } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const escrowAddress = requireDeployedAddress("escrow", "ESCROW");
const contractor = requireEnv("CONTRACTOR_ADDRESS");

const milestoneId = BigInt(optionalEnv("MILESTONE_ID", "1")!);
const targetUsdc = optionalEnv("MILESTONE_TARGET_USDC", "1000")!;
const targetAmount = ethers.parseUnits(targetUsdc, 6);

console.log("Creating milestone...");
console.log("Escrow:", escrowAddress);
console.log("Admin:", deployer.address);
console.log("Milestone ID:", milestoneId.toString());
console.log("Beneficiary (contractor):", contractor);
console.log("Target:", targetUsdc, "USDC");

const escrow = await ethers.getContractAt("MilestoneEscrow", escrowAddress);

const existing = await escrow.milestones(milestoneId);

if (existing.status !== 0n) {
    console.log("Milestone already exists, status:", existing.status.toString());
    process.exit(0);
}

const tx = await escrow.createMilestone(milestoneId, contractor, targetAmount);
console.log("Tx sent:", tx.hash);

const receipt = await tx.wait();
console.log("Confirmed in block:", receipt?.blockNumber);

const milestone = await escrow.milestones(milestoneId);
console.log("Status:", milestone.status.toString()); // 1 = Open

patchDeployments({
    milestoneId: Number(milestoneId),
    txs: { createMilestone: tx.hash },
});

console.log("OK: milestone created (Open)");