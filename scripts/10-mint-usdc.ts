import { network } from "hardhat";
import { loadDeployments, patchDeployments, requireDeployedAddress } from "./lib/deployments.js";
import { optionalEnv } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const usdcAddress = requireDeployedAddress("mockUsdc", "MOCK_USDC");

const smartAccount =
    loadDeployments().investorSmartAccount?.trim() ||
    optionalEnv("INVESTOR_SMART_ACCOUNT") ||
    "";

if (!smartAccount) {
    throw new Error("INVESTOR_SMART_ACCOUNT missing. Run 09-predict-account first.");
}

const depositUsdc = optionalEnv("DEPOSIT_USDC", optionalEnv("MILESTONE_TARGET_USDC", "1000")!)!;
const amount = ethers.parseUnits(depositUsdc, 6);

console.log("Minting MockUSDC to investor smart account...");
console.log("MockUSDC:", usdcAddress);
console.log("Minter (owner):", deployer.address);
console.log("Recipient (smart account):", smartAccount);
console.log("Amount:", depositUsdc, "USDC");

const usdc = await ethers.getContractAt("MockUSDC", usdcAddress);

const balanceBefore = await usdc.balanceOf(smartAccount);
console.log("Balance before:", ethers.formatUnits(balanceBefore, 6));

const tx = await usdc.mint(smartAccount, amount);
console.log("Tx sent:", tx.hash);

const receipt = await tx.wait();
console.log("Confirmed in block:", receipt?.blockNumber);

const balanceAfter = await usdc.balanceOf(smartAccount);
console.log("Balance after:", ethers.formatUnits(balanceAfter, 6));

if (balanceAfter < amount) {
    throw new Error("Mint failed");
}

patchDeployments({ txs: { mintUsdc: tx.hash } });
console.log("OK: smart account funded with USDC");