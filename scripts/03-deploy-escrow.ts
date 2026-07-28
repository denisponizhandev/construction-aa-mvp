import { network } from "hardhat";
import {
    patchDeployments,
    printEnvSnippet,
    requireDeployedAddress,
} from "./lib/deployments.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const mockUsdc = requireDeployedAddress("mockUsdc", "MOCK_USDC");

console.log("Deploying MilestoneEscrow...");
console.log("USDC:", mockUsdc);
console.log("Admin (owner):", deployer.address);

const escrow = await ethers.deployContract("MilestoneEscrow", [mockUsdc]);
await escrow.waitForDeployment();
const address = await escrow.getAddress();
const txHash = escrow.deploymentTransaction()?.hash;

const usdcOnChain = await escrow.usdc();

if (usdcOnChain.toLowerCase() !== mockUsdc.toLowerCase()) {
    throw new Error("Escrow USDC mismatch");
}

console.log("MilestoneEscrow deployed:", address);

patchDeployments({
    escrow: address,
    txs: { escrow: txHash ?? "" },
});

printEnvSnippet({ ESCROW: address });