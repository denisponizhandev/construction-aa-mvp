import { network } from "hardhat";
import { patchDeployments, printEnvSnippet } from "./lib/deployments.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

console.log("Deploying KycRegistry...");
console.log("Owner will be deployer:", deployer.address);

const registry = await ethers.deployContract("KycRegistry");
await registry.waitForDeployment();
const address = await registry.getAddress();
const txHash = registry.deploymentTransaction()?.hash;

const owner = await registry.owner();

if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error(`Unexpected owner: ${owner}`);
}

console.log("KycRegistry deployed:", address);

patchDeployments({
    kycRegistry: address,
    txs: { kycRegistry: txHash ?? "" },
});

printEnvSnippet({ KYC_REGISTRY: address });