import { Wallet } from "ethers";
import { network } from "hardhat";
import { loadDeployments, requireDeployedAddress } from "./lib/deployments.js";
import { optionalEnv, requireEnv } from "./lib/env.js";
import { ENTRY_POINT_V07 } from "./lib/userOp.js";

const { ethers } = await network.connect();

const deployments = loadDeployments();

const usdcAddress = requireDeployedAddress("mockUsdc", "MOCK_USDC");
const registryAddress = requireDeployedAddress("kycRegistry", "KYC_REGISTRY");
const escrowAddress = requireDeployedAddress("escrow", "ESCROW");
const paymasterAddress = requireDeployedAddress("paymaster", "PAYMASTER");
const factoryAddress = requireDeployedAddress("accountFactory", "ACCOUNT_FACTORY");

const milestoneId = BigInt(optionalEnv("MILESTONE_ID", String(deployments.milestoneId ?? 1))!);
const contractor = optionalEnv("CONTRACTOR_ADDRESS", "0x0000000000000000000000000000000000000000")!;

const smartAccount =
    deployments.investorSmartAccount?.trim() ||
    optionalEnv("INVESTOR_SMART_ACCOUNT") ||
    "";

let investorOwner = deployments.investorOwner;
if (!investorOwner) {
    try {
        investorOwner = new Wallet(requireEnv("INVESTOR_PRIVATE_KEY")).address;
    } catch {
        investorOwner = "unknown";
    }
}

console.log("=== Construction AA MVP — Status ===\n");
console.log("Network: Sepolia (11155111)");
console.log("EntryPoint:", ENTRY_POINT_V07);
console.log("Deployer:", deployments.deployer ?? "n/a");
console.log("");

console.log("--- Contracts ---");
console.log("MockUSDC:      ", usdcAddress);
console.log("KycRegistry:   ", registryAddress);
console.log("Escrow:        ", escrowAddress);
console.log("Paymaster:     ", paymasterAddress);
console.log("AccountFactory:", factoryAddress);
console.log("Backend signer:", deployments.backendSigner ?? "n/a");
console.log("");

console.log("--- Investor ---");
console.log("Owner EOA:     ", investorOwner);
console.log("Smart account: ", smartAccount || "not set (run 09)");

if (smartAccount) {
    const code = await ethers.provider.getCode(smartAccount);
    console.log("Account deployed:", code !== "0x" ? "yes" : "no");
}

console.log("");

const registry = await ethers.getContractAt("KycRegistry", registryAddress);

if (smartAccount) {
    const approved = await registry.isApproved(smartAccount);
    const entityId = await registry.kybEntityId(smartAccount);
    console.log("KYC approved:  ", approved);
    console.log("KYB entityId:  ", entityId);
    console.log("");
}

const escrow = await ethers.getContractAt("MilestoneEscrow", escrowAddress);
const milestone = await escrow.milestones(milestoneId);
const statusNames = ["None", "Open", "Funded", "Released"];

console.log("--- Milestone", milestoneId.toString(), "---");
console.log("Beneficiary:   ", milestone.beneficiary);
console.log("Target:        ", ethers.formatUnits(milestone.targetAmount, 6), "USDC");
console.log("Funded:        ", ethers.formatUnits(milestone.fundedAmount, 6), "USDC");
console.log("Status:        ", milestone.status.toString(), `(${statusNames[Number(milestone.status)] ?? "?"})`);
console.log("");

const usdc = await ethers.getContractAt("MockUSDC", usdcAddress);
const escrowBal = await usdc.balanceOf(escrowAddress);
const contractorBal = await usdc.balanceOf(contractor);

console.log("--- USDC balances ---");
if (smartAccount) {
    const accountBal = await usdc.balanceOf(smartAccount);
    console.log("Smart account: ", ethers.formatUnits(accountBal, 6));
}
console.log("Escrow:        ", ethers.formatUnits(escrowBal, 6));
console.log("Contractor:    ", ethers.formatUnits(contractorBal, 6));
console.log("");

const paymaster = await ethers.getContractAt("SponsorPaymaster", paymasterAddress);
const pmDeposit = await paymaster.getDeposit();

console.log("--- Paymaster ---");
console.log("EntryPoint deposit:", ethers.formatEther(pmDeposit), "ETH");
console.log("");

if (deployments.txs) {
    console.log("--- Saved tx hashes ---");
    for (const [k, v] of Object.entries(deployments.txs)) {
        if (v) console.log(`${k}:`, v);
    }
}

console.log("\nOK: status dump complete");