import {
    AbiCoder,
    concat,
    Contract,
    getBytes,
    hashMessage,
    JsonRpcProvider,
    Signature,
    SigningKey,
    toBeHex,
    Wallet,
    zeroPadValue,
} from "ethers";
import { network } from "hardhat";
import {
    loadDeployments,
    patchDeployments,
    requireDeployedAddress,
} from "./lib/deployments.js";
import { optionalEnv, requireEnv } from "./lib/env.js";
import { pimlicoRpc } from "./lib/pimlico.js";
import {
    buildExecuteBatchCalldata,
    buildInitCode,
    buildPaymasterAndData,
    ENTRY_POINT_V07,
    pack128Pair,
    toBundlerRpcUserOp,
    toPackedUserOpArg,
    type PackedUserOp,
} from "./lib/userOp.js";

const { ethers } = await network.connect();

// --- addresses ---
const factoryAddress = requireDeployedAddress("accountFactory", "ACCOUNT_FACTORY");
const usdcAddress = requireDeployedAddress("mockUsdc", "MOCK_USDC");
const escrowAddress = requireDeployedAddress("escrow", "ESCROW");
const paymasterAddress = requireDeployedAddress("paymaster", "PAYMASTER");

const deployments = loadDeployments();
const smartAccount =
    deployments.investorSmartAccount?.trim() ||
    optionalEnv("INVESTOR_SMART_ACCOUNT") ||
    "";
if (!smartAccount) throw new Error("Run 09-predict-account first");

const investorPrivateKey = requireEnv("INVESTOR_PRIVATE_KEY");
const backendPrivateKey = requireEnv("BACKEND_SIGNER_PRIVATE_KEY");
const investorOwner = new Wallet(investorPrivateKey).address;

const milestoneId = BigInt(optionalEnv("MILESTONE_ID", "1")!);
const depositUsdc = optionalEnv("DEPOSIT_USDC", optionalEnv("MILESTONE_TARGET_USDC", "1000")!)!;
const depositAmount = ethers.parseUnits(depositUsdc, 6);
const salt = BigInt(deployments.accountSalt ?? optionalEnv("ACCOUNT_SALT", "0")!);

console.log("=== Gasless investor deposit (ERC-4337) ===");
console.log("Smart account:", smartAccount);
console.log("Investor owner EOA:", investorOwner);
console.log("Milestone:", milestoneId.toString());
console.log("Deposit:", depositUsdc, "USDC");

// --- contracts ---
const factory = await ethers.getContractAt("ConstructionAccountFactory", factoryAddress);
const paymaster = await ethers.getContractAt("SponsorPaymaster", paymasterAddress);
const entryPoint = await ethers.getContractAt(
    [
        "function getNonce(address sender, uint192 key) view returns (uint256)",
        "function getUserOpHash((address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes) userOp) view returns (bytes32)",
    ],
    ENTRY_POINT_V07
);

// --- initCode: only if account not deployed ---
const deployedCode = await ethers.provider.getCode(smartAccount);
const initCode =
    deployedCode === "0x"
        ? buildInitCode(factoryAddress, investorOwner, salt)
        : "0x";

console.log("Account deployed:", deployedCode !== "0x");
console.log("initCode length:", (initCode.length - 2) / 2, "bytes");

// --- callData: approve + deposit ---
const callData = buildExecuteBatchCalldata(
    usdcAddress,
    escrowAddress,
    milestoneId,
    depositAmount
);

// --- nonce ---
const nonce = await entryPoint.getNonce(smartAccount, 0);
console.log("Nonce:", nonce.toString());

// --- gas prices from Pimlico ---
type GasPriceResult = {
    slow: { maxFeePerGas: string; maxPriorityFeePerGas: string };
    standard: { maxFeePerGas: string; maxPriorityFeePerGas: string };
    fast: { maxFeePerGas: string; maxPriorityFeePerGas: string };
};

const gasPrice = await pimlicoRpc<GasPriceResult>("pimlico_getUserOperationGasPrice", []);
const maxFeePerGas = BigInt(gasPrice.standard.maxFeePerGas);
const maxPriorityFeePerGas = BigInt(gasPrice.standard.maxPriorityFeePerGas);

console.log("Gas price (standard):", gasPrice.standard);

// --- paymaster policy timestamps ---
const now = Math.floor(Date.now() / 1000);
const validUntil = now + 3600;
const validAfter = 0;

const paymasterVerificationGas = 150_000n;
const paymasterPostOpGas = 0n;

function signEthMessage(privateKey: string, digest32: string): string {
    const signingKey = new SigningKey(privateKey);
    const sig = signingKey.sign(hashMessage(getBytes(digest32)));
    return Signature.from(sig).serialized;
}

function buildPackedUserOp(params: {
    signature: string;
    paymasterAndData: string;
    callGasLimit: bigint;
    verificationGasLimit: bigint;
    preVerificationGas: bigint;
}): PackedUserOp {
    return {
        sender: smartAccount,
        nonce,
        initCode,
        callData,
        accountGasLimits: pack128Pair(params.verificationGasLimit, params.callGasLimit),
        preVerificationGas: params.preVerificationGas,
        gasFees: pack128Pair(maxPriorityFeePerGas, maxFeePerGas),
        paymasterAndData: params.paymasterAndData,
        signature: params.signature,
    };
}

// Pimlico bundler RPC expects unpacked v0.7 fields (factory, maxFeePerGas, ...).
// EntryPoint.getUserOpHash / paymaster.getHash expect packed on-chain struct.

const registryAddress = requireDeployedAddress("kycRegistry", "KYC_REGISTRY");
const registry = await ethers.getContractAt("KycRegistry", registryAddress);
const kycApproved = await registry.isApproved(smartAccount);

console.log("KYC approved for smart account:", kycApproved);

if (!kycApproved) {
    throw new Error("Smart account not KYC-approved. Re-run 08-kyc-register with correct address.");
}

type EstimateResult = {
    callGasLimit: string;
    verificationGasLimit: string;
    preVerificationGas: string;
    paymasterVerificationGasLimit?: string;
    paymasterPostOpGasLimit?: string;
};

async function buildSignedUserOp(params: {
    callGasLimit: bigint;
    verificationGasLimit: bigint;
    preVerificationGas: bigint;
    pmVerificationGas: bigint;
}): Promise<PackedUserOp> {
    let paymasterAndData = buildPaymasterAndData({
        paymaster: paymasterAddress,
        verificationGasLimit: params.pmVerificationGas,
        postOpGasLimit: paymasterPostOpGas,
        validUntil,
        validAfter,
    });

    const opForBackendSig = buildPackedUserOp({
        signature: "0x",
        paymasterAndData,
        callGasLimit: params.callGasLimit,
        verificationGasLimit: params.verificationGasLimit,
        preVerificationGas: params.preVerificationGas,
    });

    const paymasterHash = await paymaster.getHash(
        toPackedUserOpArg(opForBackendSig),
        validUntil,
        validAfter
    );
    const backendSig = signEthMessage(backendPrivateKey, paymasterHash);

    paymasterAndData = buildPaymasterAndData({
        paymaster: paymasterAddress,
        verificationGasLimit: params.pmVerificationGas,
        postOpGasLimit: paymasterPostOpGas,
        validUntil,
        validAfter,
        signature: backendSig,
    });

    const opForInvestorSig = buildPackedUserOp({
        signature: "0x",
        paymasterAndData,
        callGasLimit: params.callGasLimit,
        verificationGasLimit: params.verificationGasLimit,
        preVerificationGas: params.preVerificationGas,
    });

    const userOpHash = await entryPoint.getUserOpHash(toPackedUserOpArg(opForInvestorSig));
    const investorSig = signEthMessage(investorPrivateKey, userOpHash);

    return buildPackedUserOp({
        signature: investorSig,
        paymasterAndData,
        callGasLimit: params.callGasLimit,
        verificationGasLimit: params.verificationGasLimit,
        preVerificationGas: params.preVerificationGas,
    });
}

// OZ ECDSA.recover reverts on malformed signatures (e.g. 0x00..00).
// Pimlico simulation requires valid backend + investor signatures even for estimate.
let callGasLimit = 300_000n;
let verificationGasLimit = 300_000n;
let preVerificationGas = 100_000n;
let pmVerificationGas = paymasterVerificationGas;

for (let round = 0; round < 3; round++) {
    const signedDraft = await buildSignedUserOp({
        callGasLimit,
        verificationGasLimit,
        preVerificationGas,
        pmVerificationGas,
    });

    console.log(`Estimating gas (round ${round + 1})...`);

    const estimate = await pimlicoRpc<EstimateResult>("eth_estimateUserOperationGas", [
        toBundlerRpcUserOp(signedDraft),
        ENTRY_POINT_V07,
    ]);

    const nextCallGasLimit = BigInt(estimate.callGasLimit);
    const nextVerificationGasLimit = BigInt(estimate.verificationGasLimit);
    const nextPreVerificationGas = BigInt(estimate.preVerificationGas);
    const nextPmVerificationGas = estimate.paymasterVerificationGasLimit
        ? BigInt(estimate.paymasterVerificationGasLimit)
        : pmVerificationGas;

    console.log("Estimated gas:", estimate);

    const stable =
        round > 0 &&
        nextCallGasLimit === callGasLimit &&
        nextVerificationGasLimit === verificationGasLimit &&
        nextPreVerificationGas === preVerificationGas &&
        nextPmVerificationGas === pmVerificationGas;

    callGasLimit = nextCallGasLimit;
    verificationGasLimit = nextVerificationGasLimit;
    preVerificationGas = nextPreVerificationGas;
    pmVerificationGas = nextPmVerificationGas;

    if (stable) break;
}

const finalOp = await buildSignedUserOp({
    callGasLimit,
    verificationGasLimit,
    preVerificationGas,
    pmVerificationGas,
});

const userOpHash = await entryPoint.getUserOpHash(toPackedUserOpArg(finalOp));
console.log("UserOpHash:", userOpHash);

// --- 4) send UserOp ---
const sendResult = await pimlicoRpc<string>("eth_sendUserOperation", [
    toBundlerRpcUserOp(finalOp),
    ENTRY_POINT_V07,
]);

console.log("eth_sendUserOperation result (userOpHash):", sendResult);

// --- 5) wait for receipt ---
console.log("Waiting for inclusion...");

let receipt: {
    userOpHash: string;
    entryPoint: string;
    sender: string;
    nonce: string;
    actualGasCost: string;
    success: boolean;
    receipt: { transactionHash: string; blockNumber: string };
} | null = null;

for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    receipt = await pimlicoRpc<typeof receipt>("eth_getUserOperationReceipt", [sendResult]);
    if (receipt) break;
    process.stdout.write(".");
}

console.log("");

if (!receipt) {
    throw new Error("Timeout waiting for UserOperation receipt");
}

console.log("Included:", receipt.success ? "SUCCESS" : "FAILED");
console.log("Tx hash:", receipt.receipt.transactionHash);
console.log("Block:", receipt.receipt.blockNumber);
console.log("Explorer:", `https://sepolia.etherscan.io/tx/${receipt.receipt.transactionHash}`);

if (!receipt.success) {
    throw new Error("UserOperation reverted on-chain");
}

// --- 6) verify escrow state ---
const escrow = await ethers.getContractAt("MilestoneEscrow", escrowAddress);
const milestone = await escrow.milestones(milestoneId);

console.log("Milestone status:", milestone.status.toString(), "(2 = Funded)");
console.log("Funded amount:", ethers.formatUnits(milestone.fundedAmount, 6), "USDC");

patchDeployments({
    txs: { investorDepositUserOp: receipt.receipt.transactionHash },
});

console.log("OK: gasless deposit complete");