import { network } from "hardhat";
import { ENTRY_POINT_V07, requireEnv } from "./lib/env.js";

const PIMLICO_URL = `https://api.pimlico.io/v2/11155111/rpc?apikey=${requireEnv("PIMLICO_API_KEY")}`;

async function jsonRpc<T>(url: string, method: string, params: unknown[] = []): Promise<T> {
    const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });

    const json = (await res.json()) as { result?: T; error?: { message: string } };
    
    if (json.error) throw new Error(`${method}: ${json.error.message}`);
    
    return json.result as T;
}

const { ethers } = await network.connect();

const [deployer] = await ethers.getSigners();

const balance = await ethers.provider.getBalance(deployer.address);
const chainId = (await ethers.provider.getNetwork()).chainId;

console.log("Deployer:", deployer.address);
console.log("Balance:", ethers.formatEther(balance), "ETH");
console.log("Chain ID:", chainId.toString());

if (chainId !== 11155111n) {
    throw new Error(`Expected Sepolia (11155111), got ${chainId}`);
}

if (balance < ethers.parseEther("0.05")) {
    console.warn("WARNING: balance < 0.05 ETH — not enough for factory + paymaster deposit");
}

const code = await ethers.provider.getCode(ENTRY_POINT_V07);

if (code === "0x") {
    throw new Error(`No contract at EntryPoint ${ENTRY_POINT_V07}`);
}

console.log("EntryPoint bytecode OK:", ENTRY_POINT_V07);

const supported = await jsonRpc<string[]>(PIMLICO_URL, "eth_supportedEntryPoints");

console.log("Pimlico supported EntryPoints:", supported);

if (!supported.map((a) => a.toLowerCase()).includes(ENTRY_POINT_V07.toLowerCase())) {
    throw new Error("Pimlico does not list EntryPoint v0.7 — check API key or network connection");
}

console.log("OK: environment ready for deploy");