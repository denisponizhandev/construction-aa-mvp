import { Wallet } from "ethers";
import { network } from "hardhat";
import { patchDeployments, printEnvSnippet, requireDeployedAddress } from "./lib/deployments.js";
import { optionalEnv, requireEnv } from "./lib/env.js";

const { ethers } = await network.connect();

const factoryAddress = requireDeployedAddress("accountFactory", "ACCOUNT_FACTORY");
const investorPrivateKey = requireEnv("INVESTOR_PRIVATE_KEY");
const investorOwner = new Wallet(investorPrivateKey).address;
const salt = BigInt(optionalEnv("ACCOUNT_SALT", "0")!);

console.log("Predicting investor smart account...");
console.log("Factory:", factoryAddress);
console.log("Owner (investor EOA):", investorOwner);
console.log("Salt:", salt.toString());

const factory = await ethers.getContractAt("ConstructionAccountFactory", factoryAddress);
// ethers v6: Contract.getAddress() = deployed contract address (no args).
// Use getFunction() to call SimpleAccountFactory.getAddress(owner, salt).
const predicted = await factory.getFunction("getAddress")(investorOwner, salt);
const code = await ethers.provider.getCode(predicted);

console.log("Predicted smart account:", predicted);
console.log("Deployed already:", code !== "0x" ? "yes" : "no (will be created in first UserOp)");

patchDeployments({
    investorSmartAccount: predicted,
    investorOwner,
    accountSalt: salt.toString(),
});

printEnvSnippet({ INVESTOR_SMART_ACCOUNT: predicted });

console.log("OK: use this address in 08-kyc-register and 10-mint-usdc");