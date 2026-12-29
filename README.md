# Workshop Booking - Blockchain Practices, Assignment 2

Student ID: 242213

| Parameter | Formula | Value |
|---|---|---|
| n | last two digits of the ID | 13 |
| C (capacity) | 10 + (n mod 6) | 11 |
| P (price per seat) | 1 + (n mod 4) | 2 |

## Setup

Requires Node.js 22 or later. Exact dependency versions are pinned in `package-lock.json`.

```shell
npm ci
npx hardhat compile
npx hardhat test nodejs
npx hardhat test nodejs --coverage
npx hardhat run scripts/deploy.ts
npx hardhat run scripts/compare-gas.ts
```

Main tools: Hardhat 3, Solidity 0.8.39, OpenZeppelin Contracts 5.4.0.

## Contents

- `contracts/WorkshopBooking.sol` - baseline contract
- `contracts/WorkshopBookingImmutable.sol` - same contract with an immutable price, for the gas comparison
- `contracts/BookingMath.sol` - cost calculation library
- `test/WorkshopBooking.ts` - scenarios T1-T10, run against both contracts
- `scripts/deploy.ts` - local deployment, then grant, book and cancel
- `scripts/compare-gas.ts` - gas of deployment and first book(1) for both versions
- `evidence/` - saved test, coverage and deployment output
- `docs/` - Part A design
