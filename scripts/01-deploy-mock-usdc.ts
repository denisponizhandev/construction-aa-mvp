import { network } from "hardhat";
import { patchDeployments, printEnvSnippet } from "./lib/deployments.js";
import { ENTRY_POINT_V07 } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

console.log("Deploying MockUSDC...");
console.log("Deployer:", deployer.address);

const mockUsdc = await ethers.deployContract("MockUSDC");
await mockUsdc.waitForDeployment();
const address = await mockUsdc.getAddress();
const txHash = mockUsdc.deploymentTransaction()?.hash;

console.log("MockUSDC deployed:", address);

if (txHash) console.log("Tx:", txHash);

const deployments = patchDeployments({
    chainId: 11155111,
    network: "sepolia",
    entryPoint: ENTRY_POINT_V07,
    deployer: deployer.address,
    mockUsdc: address,
    deployedAt: new Date().toISOString(),
    txs: { mockUsdc: txHash ?? "" },
});

printEnvSnippet({ MOCK_USDC: address });

console.log("Saved:", deployments);