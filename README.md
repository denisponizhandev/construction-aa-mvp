# Construction AA MVP

End-to-end **ERC-4337 (Account Abstraction)** demo on **Sepolia**: a construction-fintech-style flow where a **KYC-approved investor smart account** makes a **gasless USDC deposit** into a **milestone escrow**, and an admin later **releases funds to a contractor**.

No frontend - the full lifecycle is driven by **Hardhat scripts** and documented contract addresses.

---

## What this project demonstrates

| Topic | How it is covered |
|-------|-------------------|
| ERC-4337 smart wallet | `SimpleAccount` via `ConstructionAccountFactory` (AA v0.7 package) |
| Custom paymaster | `SponsorPaymaster` - KYC allowlist + backend signature + callData policy |
| Gasless UX | Paymaster ETH deposit on EntryPoint + Pimlico bundler |
| Stablecoin payments | `MockUSDC` (6 decimals) |
| Milestone escrow | `MilestoneEscrow` - deposit → release |
| KYC/KYB (MVP) | Off-chain assumption + on-chain `KycRegistry` + paymaster gate |
| Backend policy | `BACKEND_SIGNER` signs paymaster approval before UserOp is submitted |

**Demo story:** investor passes KYC → counterfactual smart account is registered → USDC is minted to that address → one UserOp creates the account and runs `approve + deposit` (gas paid by paymaster) → admin releases USDC to contractor.

---

## Architecture

```mermaid
flowchart TB
    subgraph scripts [Hardhat scripts]
        S[Build UserOp + signatures]
    end

    subgraph offchain [Off-chain]
        P[Pimlico bundler]
        R[Sepolia RPC]
    end

    subgraph onchain [Sepolia contracts]
        EP[EntryPoint v0.7 canonical]
        F[ConstructionAccountFactory]
        A[SimpleAccount per investor]
        PM[SponsorPaymaster]
        KYC[KycRegistry]
        E[MilestoneEscrow]
        U[MockUSDC]
    end

    S --> P
    S --> R
    P --> EP
    EP --> A
    EP --> PM
    A --> U
    A --> E
    PM --> KYC
    PM --> E
    F --> A
```

**UserOp pipeline (script `11`):**

1. Bundler receives signed UserOp (Pimlico).
2. EntryPoint validates **investor signature** on the smart account.
3. **SponsorPaymaster** validates: KYC registry, allowed callData (`approve` + `deposit`), backend ECDSA.
4. Smart account executes `executeBatch`: `USDC.approve(escrow)` + `escrow.deposit(milestoneId, amount)`.
5. Gas is paid from the paymaster’s EntryPoint deposit.

---

## Contracts

### Deployed (in `contracts/`)

| Contract | Purpose |
|----------|---------|
| **MockUSDC** | Test ERC-20 with 6 decimals. Owner can `mint(to, amount)`. |
| **KycRegistry** | On-chain allowlist: `registerInvestor(smartAccount, entityId)` marks accounts approved after off-chain KYC. |
| **MilestoneEscrow** | Holds USDC per milestone. Admin `createMilestone` → investor `deposit` → admin `release` to beneficiary. |
| **SponsorPaymaster** | Extends AA `BasePaymaster`. Sponsors gas only if: sender is KYC-approved, callData is `approve(escrow)` and/or `deposit(...)`, backend signed paymaster hash. |
| **ConstructionAccountFactory** | Extends AA `SimpleAccountFactory`. Deploys `SimpleAccount` implementation in constructor; `createAccount(owner, salt)` for UserOp `initCode`. |

### Used but not deployed (canonical / npm)

| Component | Source |
|-----------|--------|
| **EntryPoint v0.7** | Canonical address on Sepolia - **do not deploy** |
| **SimpleAccount** | Implementation inside factory (from `@account-abstraction/contracts@0.7.0`) |

**Canonical EntryPoint (Sepolia v0.7):**  
`0x0000000071727De22E5E9d8BAf0edAc6f37da032`

---

## Key roles (wallets)

| Role | Env variable | Responsibilities |
|------|--------------|------------------|
| **Deployer / admin** | `SEPOLIA_PRIVATE_KEY` | Deploy contracts, create milestones, release funds, mint USDC, KYC register, fund paymaster |
| **Investor (EOA owner)** | `INVESTOR_PRIVATE_KEY` | Signs UserOps for their SimpleAccount |
| **Backend policy signer** | `BACKEND_SIGNER_PRIVATE_KEY` | Signs paymaster sponsorship hash (separate from deployer) |
| **Contractor** | `CONTRACTOR_ADDRESS` | Milestone beneficiary (address only; no key required for MVP) |

---

## Prerequisites

- **Node.js** 22+
- **Sepolia ETH** on deployer (~0.15–0.3 ETH recommended; factory deploy is gas-heavy)
- **Alchemy / Infura** Sepolia RPC URL
- **Pimlico** API key ([dashboard](https://dashboard.pimlico.io))
- Four EOAs (or three + contractor address)

```bash
npm install
npx hardhat compile --build-profile production
```

---

## Environment variables

Copy `.env.example` to `.env`. Hardhat reads `SEPOLIA_RPC_URL` and `SEPOLIA_PRIVATE_KEY` via `dotenv` (see `hardhat.config.ts`) or `npx hardhat keystore set ...`.

### Network & keys

| Variable | Required | Description |
|----------|----------|-------------|
| `SEPOLIA_RPC_URL` | Yes | HTTPS Sepolia RPC (Alchemy, Infura, etc.) |
| `SEPOLIA_PRIVATE_KEY` | Yes | Deployer/admin private key |
| `PIMLICO_API_KEY` | Yes | Pimlico bundler API key |
| `ENTRY_POINT_ADDRESS` | Yes | Canonical EntryPoint v0.7 (default above) |
| `INVESTOR_PRIVATE_KEY` | Yes (flow) | EOA that owns the SimpleAccount |
| `INVESTOR_ADDRESS` | Optional | Investor EOA address (reference only) |
| `BACKEND_SIGNER_PRIVATE_KEY` | Yes (flow) | Paymaster policy signer - **not** the deployer |
| `BACKEND_ADDRESS` | Optional | Backend signer address (reference only) |

### Deployed addresses (filled by deploy scripts)

| Variable | Set by |
|----------|--------|
| `MOCK_USDC` | `01-deploy-mock-usdc.ts` |
| `KYC_REGISTRY` | `02-deploy-kyc-registry.ts` |
| `ESCROW` | `03-deploy-escrow.ts` |
| `PAYMASTER` | `04-deploy-paymaster.ts` |
| `ACCOUNT_FACTORY` | `05-deploy-account-factory.ts` |

Scripts also persist addresses in `deployments/sepolia.json`.

### Flow configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `PAYMASTER_DEPOSIT_ETH` | `0.05` | ETH sent to `paymaster.deposit()` on EntryPoint |
| `CONTRACTOR_ADDRESS` | - | Milestone beneficiary |
| `MILESTONE_ID` | `1` | Milestone identifier |
| `MILESTONE_TARGET_USDC` | `1000` | Target amount in USDC (human units) |
| `DEPOSIT_USDC` | same as target | Amount investor deposits via UserOp |
| `ACCOUNT_SALT` | `0` | CREATE2 salt for SimpleAccount |
| `KYB_ENTITY_ID` | - | `bytes32` - **must be `0x` + exactly 64 hex chars** (32 bytes), e.g. `0x6b79...0000` |
| `INVESTOR_SMART_ACCOUNT` | - | Counterfactual account from `09-predict-account.ts` |

---

## Deploy order

Run once per environment. All commands use `--network sepolia`.

```bash
# 0. Verify RPC, EntryPoint, Pimlico
npx hardhat run scripts/00-check-entrypoint.ts --network sepolia

# 1. Deploy contracts (order matters)
npx hardhat run scripts/01-deploy-mock-usdc.ts --network sepolia
npx hardhat run scripts/02-deploy-kyc-registry.ts --network sepolia
npx hardhat run scripts/03-deploy-escrow.ts --network sepolia
npx hardhat run scripts/04-deploy-paymaster.ts --network sepolia
npx hardhat run scripts/05-deploy-account-factory.ts --network sepolia

# 2. Fund paymaster on EntryPoint
npx hardhat run scripts/06-fund-paymaster.ts --network sepolia
```

**Deploy dependency chain:**

```
MockUSDC
  → KycRegistry
  → MilestoneEscrow(usdc)
  → SponsorPaymaster(entryPoint, backendSigner, registry, escrow, usdc)
  → ConstructionAccountFactory(entryPoint)
  → paymaster.deposit{value: ETH}()
```

### Expected deploy output

Each deploy script prints the contract address and an `--- Append to .env ---` block. After `06`, paymaster EntryPoint deposit should increase (script logs before/after ETH balance).

---

## Demo flow (post-deploy)

```bash
# Configure milestone (admin EOA tx)
npx hardhat run scripts/07-create-milestone.ts --network sepolia

# Predict counterfactual smart account - MUST run before KYC + mint
npx hardhat run scripts/09-predict-account.ts --network sepolia

# Register smart account in KYC registry (not the factory address!)
npx hardhat run scripts/08-kyc-register.ts --network sepolia

# Mint USDC to smart account (not investor EOA)
npx hardhat run scripts/10-mint-usdc.ts --network sepolia

# Main demo: gasless UserOp via Pimlico
npx hardhat run scripts/11-investor-deposit-gasless.ts --network sepolia

# Admin release to contractor
npx hardhat run scripts/12-release-milestone.ts --network sepolia

# Verify released state
npx hardhat run scripts/13-status.ts --network sepolia
```

> **Important:** Run `09` before `08` and `10`. KYC and USDC mint must target the **predicted smart account**, not the factory or investor EOA.

---

## Expected output by stage

### `00-check-entrypoint.ts`

- Deployer address and Sepolia ETH balance  
- `EntryPoint bytecode OK`  
- Pimlico lists EntryPoint v0.7  
- `OK: environment ready for deploy`

### `07-create-milestone.ts`

- Milestone ID, contractor, target USDC  
- Tx hash  
- Status `1` (= Open)

### `09-predict-account.ts`

- Factory, owner EOA, salt  
- **Predicted smart account** (different from factory address)  
- `Deployed already: no` before first UserOp  
- `INVESTOR_SMART_ACCOUNT=0x...` snippet for `.env`

### `08-kyc-register.ts`

- Registry, smart account, KYB entityId  
- Tx hash  
- `OK: investor smart account is KYC-approved on-chain`

### `10-mint-usdc.ts`

- Mint amount to smart account  
- Balance after ≥ deposit amount

### `11-investor-deposit-gasless.ts`

- `Account deployed: false`, `initCode length: 88 bytes` (first run)  
- `KYC approved for smart account: true`  
- `Estimating gas (round 1)...` (may run 2 rounds until stable)  
- `UserOpHash: 0x...`  
- `eth_sendUserOperation result: 0x...`  
- `Included: SUCCESS`  
- Etherscan link  
- `Milestone status: 2 (2 = Funded)`  
- `Funded amount: 1000.0 USDC`  
- `OK: gasless deposit complete`

### `12-release-milestone.ts`

- Status before `2` (Funded)  
- Tx hash  
- Status after `3` (Released)  
- Contractor USDC balance increased

### `13-status.ts` (after full flow)

| Field | Expected |
|-------|----------|
| `Account deployed` | `yes` |
| `KYC approved` | `true` |
| Milestone status | `3 (Released)` |
| Smart account USDC | `0.0` |
| Escrow USDC | `0.0` |
| Contractor USDC | `1000.0` (or your `DEPOSIT_USDC`) |
| Paymaster EntryPoint deposit | > 0 ETH (remaining after sponsorship) |

---

## Example Sepolia deployment

Reference addresses from a successful run:

| Contract | Address |
|----------|---------|
| EntryPoint v0.7 | `0x0000000071727De22E5E9d8BAf0edAc6f37da032` |
| MockUSDC | `0x983Cf8f9C642Dd442dfB16810541fB5d2B3b24cc` |
| KycRegistry | `0x359522c93BDc327cC7239bBac84f6cFb41A8645d` |
| MilestoneEscrow | `0x213003562479b5250400d1455538138E1956B013` |
| SponsorPaymaster | `0xb4A77F78Ff546Fed2FFDEcf6BC805B998EC8edF5` |
| ConstructionAccountFactory | `0x202b0473494Cf4B2CA57A94045B4A4fd3AA5Aea3` |
| Investor smart account | `0xC320E12AEc4B4284E5D5C0FBE592F7E2Ee7F18D4` |
| Backend signer | `0xc81Dd97EB102eB875ff44c89DBcac17AF3eD32d4` |

Example txs:

- Gasless deposit (bundler tx): [0x756bb83d…](https://sepolia.etherscan.io/tx/0x756bb83d37b80fbcc8fa9d10548c15190330a4229837bd123fc6f9c51861bc3b)  
- Release: [0xd3697a72…](https://sepolia.etherscan.io/tx/0xd3697a72f9bdc358377dbdaa1d03de0b3aa79f63dd77f229de156ea70022b62e)

---

## Project layout

```
construction-aa-mvp/
├── contracts/           # Custom Solidity
├── scripts/
│   ├── 00–06            # Setup + deploy + fund paymaster
│   ├── 07–11            # Demo flow
│   ├── 12–13            # Release + status
│   └── lib/             # deployments, env, pimlico, userOp helpers
├── deployments/
│   └── sepolia.json     # Addresses + tx hashes (auto-updated)
├── hardhat.config.ts
├── .env.example
└── README.md
```

---

## Troubleshooting

| Symptom | Likely cause |
|---------|----------------|
| `Configuration Variable "SEPOLIA_RPC_URL" not found` | Missing `.env` or keystore; ensure `import "dotenv/config"` in `hardhat.config.ts` |
| `incorrect data length` on `KYB_ENTITY_ID` | `bytes32` must be **66** characters (`0x` + 64 hex digits) |
| Predicted account = factory address | Use `factory.getFunction("getAddress")(owner, salt)` - not `factory.getAddress()` (ethers v6 naming collision) |
| `AA23` / `ECDSAInvalidSignature` on estimate | Dummy signatures revert in OZ ECDSA; script `11` signs with backend + investor before estimate |
| Paymaster rejects UserOp | KYC on wrong address, mint to EOA, or callData not approve+deposit batch |
| `initCode length: 0` but account not deployed | `INVESTOR_SMART_ACCOUNT` points to factory (has bytecode) instead of predicted account |

---

## Stack

- **Hardhat 3** (ESM, TypeScript)
- **ethers v6**
- **@account-abstraction/contracts 0.7.0** (EntryPoint v0.7 / Pimlico compatible)
- **Pimlico** bundler (`eth_sendUserOperation`, `eth_estimateUserOperationGas`)
- **OpenZeppelin 5.x**

---

## License

ISC (see `package.json`).
