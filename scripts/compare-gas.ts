import { network } from "hardhat";

const C = 11n;
const P = 2n;

async function measure(name: "WorkshopBooking" | "WorkshopBookingImmutable") {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const [owner, studentA] = await viem.getWalletClients();

  const { contract, deploymentTransaction } =
    await viem.sendDeploymentTransaction(name, [C, P]);
  const deployReceipt = await publicClient.waitForTransactionReceipt({
    hash: deploymentTransaction.hash,
  });

  await contract.write.grantCredits([studentA.account.address, 3n * P], {
    account: owner.account,
  });

  const bookHash = await contract.write.book([1n], {
    account: studentA.account,
  });
  const bookReceipt = await publicClient.waitForTransactionReceipt({
    hash: bookHash,
  });

  return { deploy: deployReceipt.gasUsed, book: bookReceipt.gasUsed };
}

const baseline = await measure("WorkshopBooking");
const immutable = await measure("WorkshopBookingImmutable");
console.log({ baseline, immutable });

const difference = immutable.book - baseline.book;
const percent = (Number(difference) / Number(baseline.book)) * 100;
console.log("book(1) difference:", difference, "gas,", percent.toFixed(2), "%");