import { AbiCoder, concat, getBytes, hashMessage, Interface, toBeHex, zeroPadValue } from "ethers";

export const ENTRY_POINT_V07 = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";

export type PackedUserOp = {
    sender: string;
    nonce: bigint;
    initCode: string;
    callData: string;
    accountGasLimits: string;
    preVerificationGas: bigint;
    gasFees: string;
    paymasterAndData: string;
    signature: string;
};

export function unpack128Pair(packed: string): [bigint, bigint] {
    const hex = packed.startsWith("0x") ? packed.slice(2) : packed;
    const high = BigInt(`0x${hex.slice(0, 32)}`);
    const low = BigInt(`0x${hex.slice(32, 64)}`);
    return [high, low];
}

export function splitInitCode(initCode: string): { factory?: string; factoryData?: string } {
    if (!initCode || initCode === "0x") {
        return {};
    }

    return {
        factory: initCode.slice(0, 42),
        factoryData: initCode.length > 42 ? initCode.slice(42) : "0x",
    };
}

export function splitPaymasterAndData(paymasterAndData: string): {
    paymaster: string;
    paymasterVerificationGasLimit: bigint;
    paymasterPostOpGasLimit: bigint;
    paymasterData: string;
} | null {
    if (!paymasterAndData || paymasterAndData === "0x") {
        return null;
    }

    const body = paymasterAndData.slice(2);
    if (body.length < 104) {
        throw new Error("paymasterAndData too short");
    }

    const [paymasterVerificationGasLimit, paymasterPostOpGasLimit] = unpack128Pair(
        `0x${body.slice(40, 104)}`
    );

    return {
        paymaster: `0x${body.slice(0, 40)}`,
        paymasterVerificationGasLimit,
        paymasterPostOpGasLimit,
        paymasterData: `0x${body.slice(104)}`,
    };
}

/** Unpacked v0.7 format for Pimlico bundler RPC (estimate/send). */
export function toBundlerRpcUserOp(op: PackedUserOp): Record<string, string> {
    const [verificationGasLimit, callGasLimit] = unpack128Pair(op.accountGasLimits);
    const [maxPriorityFeePerGas, maxFeePerGas] = unpack128Pair(op.gasFees);
    const { factory, factoryData } = splitInitCode(op.initCode);
    const paymaster = splitPaymasterAndData(op.paymasterAndData);

    const rpc: Record<string, string> = {
        sender: op.sender,
        nonce: toBeHex(op.nonce),
        callData: op.callData,
        callGasLimit: toBeHex(callGasLimit),
        verificationGasLimit: toBeHex(verificationGasLimit),
        preVerificationGas: toBeHex(op.preVerificationGas),
        maxFeePerGas: toBeHex(maxFeePerGas),
        maxPriorityFeePerGas: toBeHex(maxPriorityFeePerGas),
        signature: op.signature,
    };

    if (factory) {
        rpc.factory = factory;
        rpc.factoryData = factoryData ?? "0x";
    }

    if (paymaster) {
        rpc.paymaster = paymaster.paymaster;
        rpc.paymasterVerificationGasLimit = toBeHex(paymaster.paymasterVerificationGasLimit);
        rpc.paymasterPostOpGasLimit = toBeHex(paymaster.paymasterPostOpGasLimit);
        rpc.paymasterData = paymaster.paymasterData;
    }

    return rpc;
}

export function pack128Pair(high: bigint, low: bigint): string {
    return concat([
        zeroPadValue(toBeHex(high), 16),
        zeroPadValue(toBeHex(low), 16),
    ]);
}

export function buildInitCode(factory: string, owner: string, salt: bigint): string {
    const factoryIface = new Interface([
        "function createAccount(address owner, uint256 salt) returns (address)",
    ]);

    return concat([factory, factoryIface.encodeFunctionData("createAccount", [owner, salt])]);
}

export function buildExecuteBatchCalldata(
    usdc: string,
    escrow: string,
    milestoneId: bigint,
    amount: bigint
): string {
    const erc20Iface = new Interface(["function approve(address spender, uint256 amount)"]);
    const escrowIface = new Interface(["function deposit(uint256 milestoneId, uint256 amount)"]);
    const accountIface = new Interface([
        "function executeBatch(address[] dest, uint256[] value, bytes[] func)",
    ]);

    const approveCalldata = erc20Iface.encodeFunctionData("approve", [escrow, amount]);
    const depositCalldata = escrowIface.encodeFunctionData("deposit", [milestoneId, amount]);

    return accountIface.encodeFunctionData("executeBatch", [
        [usdc, escrow],
        [],
        [approveCalldata, depositCalldata],
    ]);
}

export function buildPaymasterAndData(params: {
    paymaster: string;
    verificationGasLimit: bigint;
    postOpGasLimit: bigint;
    validUntil: number;
    validAfter: number;
    signature?: string;
}): string {
    const coder = AbiCoder.defaultAbiCoder();
    const timestamps = coder.encode(["uint48", "uint48"], [params.validUntil, params.validAfter]);

    const head = concat([
        params.paymaster,
        zeroPadValue(toBeHex(params.verificationGasLimit), 16),
        zeroPadValue(toBeHex(params.postOpGasLimit), 16),
        timestamps,
    ]);

    if (!params.signature || params.signature === "0x") {
        return head;
    }

    return concat([head, params.signature]);
}

export function toPackedUserOpArg(op: PackedUserOp): [
    string,
    bigint,
    string,
    string,
    string,
    bigint,
    string,
    string,
    string,
] {
    return [
        op.sender,
        op.nonce,
        op.initCode,
        op.callData,
        op.accountGasLimits,
        op.preVerificationGas,
        op.gasFees,
        op.paymasterAndData,
        op.signature,
    ];
}