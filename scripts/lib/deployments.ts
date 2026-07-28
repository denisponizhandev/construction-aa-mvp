import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type SepoliaDeployments = {
    chainId: number;
    network: "sepolia";
    entryPoint: string;
    deployer?: string;
    mockUsdc?: string;
    kycRegistry?: string;
    escrow?: string;
    paymaster?: string;
    accountFactory?: string;
    backendSigner?: string;
    deployedAt?: string;
    txs?: Record<string, string>;
    investorSmartAccount?: string;
    milestoneId?: number;
    investorOwner?: string;
    accountSalt?: string;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEPLOYMENTS_DIR = join(__dirname, "..", "..", "deployments");
const DEPLOYMENTS_FILE = join(DEPLOYMENTS_DIR, "sepolia.json");

export function loadDeployments(): SepoliaDeployments {
    if (!existsSync(DEPLOYMENTS_FILE)) {

        return {
            chainId: 11155111,
            network: "sepolia",
            entryPoint: process.env.ENTRY_POINT_ADDRESS ?? "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
        };
    }

    return JSON.parse(readFileSync(DEPLOYMENTS_FILE, "utf8")) as SepoliaDeployments;
}

export function saveDeployments(data: SepoliaDeployments): void {
    mkdirSync(DEPLOYMENTS_DIR, { recursive: true });
    writeFileSync(DEPLOYMENTS_FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

export function patchDeployments(patch: Partial<SepoliaDeployments>): SepoliaDeployments {
    const current = loadDeployments();
    const next = { ...current, ...patch };
    
    saveDeployments(next);
    
    return next;
}

export function requireDeployedAddress(
    key: keyof Pick<
        SepoliaDeployments,
        "mockUsdc" | "kycRegistry" | "escrow" | "paymaster" | "accountFactory"
    >,
    envName: string
): string {
    const fromFile = loadDeployments()[key];
    const fromEnv = process.env[envName]?.trim();
    const address = fromFile ?? fromEnv;
    
    if (!address) {
        throw new Error(`Missing ${String(key)}. Run previous deploy script or set ${envName} in .env`);
    }

    return address;
}

export function printEnvSnippet(values: Record<string, string>): void {
    console.log("\n--- Append to .env ---");
    
    for (const [k, v] of Object.entries(values)) {
        console.log(`${k}=${v}`);
    }
    
    console.log("---\n");
}