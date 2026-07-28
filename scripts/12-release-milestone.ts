import { network } from "hardhat";
import { patchDeployments, requireDeployedAddress } from "./lib/deployments.js";
import { optionalEnv, requireEnv } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const escrowAddress = requireDeployedAddress("escrow", "ESCROW");
const contractor = requireEnv("CONTRACTOR_ADDRESS");
const milestoneId = BigInt(optionalEnv("MILESTONE_ID", "1")!);

console.log("Releasing milestone...");
console.log("Escrow:", escrowAddress);
console.log("Admin:", deployer.address);
console.log("Milestone ID:", milestoneId.toString());
console.log("Contractor:", contractor);

const escrow = await ethers.getContractAt("MilestoneEscrow", escrowAddress);
const usdcAddress = await escrow.usdc();
const usdc = await ethers.getContractAt("MockUSDC", usdcAddress);

const milestone = await escrow.milestones(milestoneId);
console.log("Status before:", milestone.status.toString()); // expect 2 = Funded

if (milestone.status !== 2n) {
    throw new Error(`Expected Funded (2), got ${milestone.status}`);
}

const contractorBalanceBefore = await usdc.balanceOf(contractor);
console.log("Contractor USDC before:", ethers.formatUnits(contractorBalanceBefore, 6));

const tx = await escrow.release(milestoneId);
console.log("Tx sent:", tx.hash);

const receipt = await tx.wait();
console.log("Confirmed in block:", receipt?.blockNumber);

const milestoneAfter = await escrow.milestones(milestoneId);
const contractorBalanceAfter = await usdc.balanceOf(contractor);

console.log("Status after:", milestoneAfter.status.toString()); // 3 = Released
console.log("Contractor USDC after:", ethers.formatUnits(contractorBalanceAfter, 6));

if (milestoneAfter.status !== 3n) {
    throw new Error("Release failed - status not Released");
}

patchDeployments({ txs: { releaseMilestone: tx.hash } });
console.log("OK: milestone released, contractor paid");