import { writeFile } from "node:fs/promises";

import { network } from "hardhat";
import { parseEventLogs, type Hash } from "viem";

// Personal parameters for student ID 242213 (n = 13)
const C = 11n;
const P = 2n;

// A fresh in-memory local chain with test accounts only.
const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [owner, studentA] = await viem.getWalletClients();
const asA = { account: studentA.account };

// 1. Deploy and keep the deployment receipt.
const { contract: booking, deploymentTransaction } =
  await viem.sendDeploymentTransaction("WorkshopBooking", [C, P]);
const deployReceipt = await publicClient.waitForTransactionReceipt({
  hash: deploymentTransaction.hash,
});

// Reading state uses eth_call, so it creates no transaction.
async function readState() {
  return {
    creditsA: await booking.read.credits([studentA.account.address]),
    seatsA: await booking.read.seats([studentA.account.address]),
    totalBooked: await booking.read.totalBooked(),
    availableSeats: await booking.read.availableSeats(),
  };
}

const deployment = {
  chainId: await publicClient.getChainId(),
  contractAddress: booking.address,
  owner: await booking.read.owner(),
  studentA: studentA.account.address,
  constructorArguments: { C, P },
  state: await readState(),
  receipt: deployReceipt,
};

console.log("Chain ID:        ", deployment.chainId);
console.log("Contract address:", deployment.contractAddress);
console.log("Owner:           ", deployment.owner);
console.log("Student A:       ", deployment.studentA);
console.log("Constructor args:", `C = ${C}, P = ${P}`);
console.log("Deployment tx:   ", deployReceipt.transactionHash);
console.log("Status, gasUsed: ", deployReceipt.status, deployReceipt.gasUsed);
console.log("State:           ", deployment.state);

// 2. Run each operation and record its receipt, events and the state after it.
const steps: object[] = [];

async function record(name: string, hash: Hash) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${name} failed`);

  const events = parseEventLogs({ abi: booking.abi, logs: receipt.logs }).map(
    ({ eventName, args }) => ({ eventName, args }),
  );
  const state = await readState();
  steps.push({ name, events, state, receipt });

  console.log(`\n${name}`);
  console.log("  tx:     ", hash);
  console.log("  gasUsed:", receipt.gasUsed);
  for (const event of events) console.log("  event:  ", event.eventName, event.args);
  console.log("  state:  ", state);
}

await record(
  `Owner: grantCredits(A, ${3n * P})`,
  await booking.write.grantCredits([studentA.account.address, 3n * P], {
    account: owner.account,
  }),
);
await record("Student A: book(2)", await booking.write.book([2n], asA));
await record("Student A: cancel(1)", await booking.write.cancel([1n], asA));

// 3. Save the full receipts as evidence (bigint values become strings).
await writeFile(
  "evidence/deployment-trace.json",
  JSON.stringify(
    { deployment, steps },
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
    2,
  ) + "\n",
);
console.log("\nSaved evidence/deployment-trace.json");
