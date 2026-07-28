import { network } from "hardhat";
import { patchDeployments, printEnvSnippet } from "./lib/deployments.js";
import { ENTRY_POINT_V07 } from "./lib/env.js";

const { ethers } = await network.connect();
const [deployer] = await ethers.getSigners();

console.log("Deploying ConstructionAccountFactory...");
console.log("EntryPoint:", ENTRY_POINT_V07);
console.log("Deployer:", deployer.address);
console.log("(Gas-heavy: deploys SimpleAccount implementation inside constructor)");

const factory = await ethers.deployContract("ConstructionAccountFactory", [
    ENTRY_POINT_V07,
]);

await factory.waitForDeployment();
const address = await factory.getAddress();
const txHash = factory.deploymentTransaction()?.hash;

const impl = await factory.accountImplementation();

console.log("Factory deployed:", address);
console.log("SimpleAccount implementation:", impl);

patchDeployments({
    accountFactory: address,
    txs: { accountFactory: txHash ?? "" },
});

printEnvSnippet({ ACCOUNT_FACTORY: address });