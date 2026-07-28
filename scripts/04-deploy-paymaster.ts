import { Wallet } from "ethers";
import { network } from "hardhat";
import {
    patchDeployments,
    printEnvSnippet,
    requireDeployedAddress,
} from "./lib/deployments.js";
import { ENTRY_POINT_V07, requireEnv } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const mockUsdc = requireDeployedAddress("mockUsdc", "MOCK_USDC");
const kycRegistry = requireDeployedAddress("kycRegistry", "KYC_REGISTRY");
const escrow = requireDeployedAddress("escrow", "ESCROW");

const backendPrivateKey = requireEnv("BACKEND_SIGNER_PRIVATE_KEY");
const backendSigner = new Wallet(backendPrivateKey).address;

console.log("Deploying SponsorPaymaster...");
console.log("EntryPoint:", ENTRY_POINT_V07);
console.log("Backend signer (verifyingSigner):", backendSigner);
console.log("Paymaster owner (deployer):", deployer.address);

const paymaster = await ethers.deployContract("SponsorPaymaster", [
    ENTRY_POINT_V07,
    backendSigner,
    kycRegistry,
    escrow,
    mockUsdc,
]);

await paymaster.waitForDeployment();
const address = await paymaster.getAddress();
const txHash = paymaster.deploymentTransaction()?.hash;

// sanity checks
if ((await paymaster.verifyingSigner()).toLowerCase() !== backendSigner.toLowerCase()) {
    throw new Error("verifyingSigner mismatch");
}

if ((await paymaster.owner()).toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error("paymaster owner mismatch");
}

if ((await paymaster.entryPoint()).toLowerCase() !== ENTRY_POINT_V07.toLowerCase()) {
    throw new Error("entryPoint mismatch");
}

console.log("SponsorPaymaster deployed:", address);

patchDeployments({
    paymaster: address,
    backendSigner,
    txs: { paymaster: txHash ?? "" },
});

printEnvSnippet({
    PAYMASTER: address,
    BACKEND_SIGNER_ADDRESS: backendSigner,
});