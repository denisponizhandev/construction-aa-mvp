import { network } from "hardhat";
import { patchDeployments, requireDeployedAddress } from "./lib/deployments.js";
import { optionalEnv } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

const paymasterAddress = requireDeployedAddress("paymaster", "PAYMASTER");
const depositEth = optionalEnv("PAYMASTER_DEPOSIT_ETH", "0.05")!;
const value = ethers.parseEther(depositEth);

console.log("Funding paymaster deposit on EntryPoint...");
console.log("Paymaster:", paymasterAddress);
console.log("Amount:", depositEth, "ETH");
console.log("From:", deployer.address);

const paymaster = await ethers.getContractAt("SponsorPaymaster", paymasterAddress);

const before = await paymaster.getDeposit();
console.log("Deposit before:", ethers.formatEther(before), "ETH");

const tx = await paymaster.deposit({ value });
console.log("Tx sent:", tx.hash);

const receipt = await tx.wait();
console.log("Confirmed in block:", receipt?.blockNumber);

const after = await paymaster.getDeposit();
console.log("Deposit after:", ethers.formatEther(after), "ETH");

if (after <= before) {
    throw new Error("Paymaster deposit did not increase");
}

patchDeployments({
    txs: { paymasterFund: tx.hash },
});

console.log("OK: paymaster funded");