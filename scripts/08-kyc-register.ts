import { network } from "hardhat";
import {
    loadDeployments,
    patchDeployments,
    requireDeployedAddress,
} from "./lib/deployments.js";
import { optionalEnv, requireEnv } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const registryAddress = requireDeployedAddress("kycRegistry", "KYC_REGISTRY");

const smartAccount =
    loadDeployments().investorSmartAccount?.trim() ||
    optionalEnv("INVESTOR_SMART_ACCOUNT") ||
    "";

if (!smartAccount) {
    throw new Error("INVESTOR_SMART_ACCOUNT missing. Run 09-predict-account first.");
}

const entityId = requireEnv("KYB_ENTITY_ID");

console.log("Registering investor in KycRegistry...");
console.log("Registry:", registryAddress);
console.log("Admin:", deployer.address);
console.log("Smart account:", smartAccount);
console.log("KYB entityId:", entityId);

const registry = await ethers.getContractAt("KycRegistry", registryAddress);

const approvedBefore = await registry.isApproved(smartAccount);
if (approvedBefore) {
    console.log("Already approved - skip");
    process.exit(0);
}

const tx = await registry.registerInvestor(smartAccount, entityId);
console.log("Tx sent:", tx.hash);

const receipt = await tx.wait();
console.log("Confirmed in block:", receipt?.blockNumber);

const approved = await registry.isApproved(smartAccount);
if (!approved) throw new Error("Registration failed");

patchDeployments({ txs: { kycRegister: tx.hash } });
console.log("OK: investor smart account is KYC-approved on-chain");