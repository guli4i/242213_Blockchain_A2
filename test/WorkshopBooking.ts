import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import {
  getAddress,
  maxUint256,
  zeroAddress,
  type Address,
  type ContractErrorName,
} from "viem";

// Personal parameters for student ID 242213 (n = 13)
const C = 11n; // capacity: 10 + (13 mod 6)
const P = 2n; // price per seat: 1 + (13 mod 4)

// Every contract listed here runs through the same T1-T10 scenarios.
const CONTRACTS = ["WorkshopBooking", "WorkshopBookingImmutable"] as const;

const { viem, networkHelpers } = await network.create();
const [owner, studentA, studentB] = await viem.getWalletClients();
const A = getAddress(studentA.account.address);
const B = getAddress(studentB.account.address);
const asA = { account: studentA.account };
const asB = { account: studentB.account };

for (const contractName of CONTRACTS) {
  describe(contractName, () => {
    async function deployFresh() {
      return viem.deployContract(contractName, [C, P]);
    }

    // Each test starts from a fresh deployment (snapshot restored by loadFixture).
    const fresh = () => networkHelpers.loadFixture(deployFresh);
    type Booking = Awaited<ReturnType<typeof fresh>>;

    async function readState(booking: Booking) {
      return {
        creditsA: await booking.read.credits([A]),
        seatsA: await booking.read.seats([A]),
        creditsB: await booking.read.credits([B]),
        seatsB: await booking.read.seats([B]),
        totalBooked: await booking.read.totalBooked(),
        available: await booking.read.availableSeats(),
      };
    }

    // Checks the expected balances and the rules that must always hold.
    async function assertState(
      booking: Booking,
      expected: { creditsA?: bigint; seatsA?: bigint; creditsB?: bigint; seatsB?: bigint },
    ) {
      const { creditsA = 0n, seatsA = 0n, creditsB = 0n, seatsB = 0n } = expected;
      const totalBooked = seatsA + seatsB;
      assert.ok(totalBooked <= C, "totalBooked must not exceed capacity");
      assert.deepEqual(await readState(booking), {
        creditsA,
        seatsA,
        creditsB,
        seatsB,
        totalBooked,
        available: C - totalBooked,
      });
    }

    // The call must revert with the given error and leave all state unchanged.
    async function assertRejected(
      booking: Booking,
      call: () => Promise<`0x${string}`>,
      errorName: ContractErrorName<Booking["abi"]>,
      errorArgs: [] | [Address] | [bigint, bigint] = [],
    ) {
      const before = await readState(booking);
      await viem.assertions.revertWithCustomErrorWithArgs(
        call(),
        booking,
        errorName,
        errorArgs,
      );
      assert.deepEqual(await readState(booking), before);
    }

    const grant = (booking: Booking, student: Address, amount: bigint) =>
      booking.write.grantCredits([student, amount]);

    describe("T1 Constructor", () => {
      it("sets owner, capacity and price and starts with no bookings", async () => {
        const booking = await fresh();
        assert.equal(await booking.read.owner(), getAddress(owner.account.address));
        assert.equal(await booking.read.capacity(), C);
        assert.equal(await booking.read.unitPrice(), P);
        await assertState(booking, {});
      });

      it("rejects zero capacity", async () => {
        const booking = await fresh();
        await viem.assertions.revertWithCustomError(
          viem.deployContract(contractName, [0n, P]),
          booking,
          "ZeroCapacity",
        );
      });

      it("rejects zero price", async () => {
        const booking = await fresh();
        await viem.assertions.revertWithCustomError(
          viem.deployContract(contractName, [C, 0n]),
          booking,
          "ZeroPrice",
        );
      });
    });

    describe("T2 Grant succeeds", () => {
      it("adds credits to student A and emits CreditsGranted", async () => {
        const booking = await fresh();
        await viem.assertions.emitWithArgs(
          grant(booking, A, 3n * P),
          booking,
          "CreditsGranted",
          [A, 3n * P],
        );
        await assertState(booking, { creditsA: 3n * P });

        // A second grant adds to the balance instead of replacing it.
        await grant(booking, A, P);
        await assertState(booking, { creditsA: 4n * P });
      });
    });

    describe("T3 Grant rejects", () => {
      it("rejects a grant from a non-owner", async () => {
        const booking = await fresh();
        await assertRejected(
          booking,
          () => booking.write.grantCredits([A, P], asA),
          "OwnableUnauthorizedAccount",
          [A],
        );
      });

      it("rejects a grant to the zero address", async () => {
        const booking = await fresh();
        await assertRejected(
          booking,
          () => grant(booking, zeroAddress, P),
          "ZeroAddressStudent",
        );
        assert.equal(await booking.read.credits([zeroAddress]), 0n);
      });

      it("rejects a grant of zero credits", async () => {
        const booking = await fresh();
        await assertRejected(booking, () => grant(booking, A, 0n), "ZeroAmount");
      });
    });

    describe("T4 First booking", () => {
      it("charges A, updates all counts and emits SeatsBooked", async () => {
        const booking = await fresh();
        await grant(booking, A, 3n * P);
        await viem.assertions.emitWithArgs(
          booking.write.book([2n], asA),
          booking,
          "SeatsBooked",
          [A, 2n, 2n * P],
        );
        await assertState(booking, { creditsA: P, seatsA: 2n });
      });
    });

    describe("T5 Repeat booking", () => {
      it("accumulates A's seats and leaves student B unchanged", async () => {
        const booking = await fresh();
        await grant(booking, A, 5n * P);
        await grant(booking, B, 4n * P);
        await booking.write.book([1n], asB);

        await booking.write.book([2n], asA);
        await viem.assertions.emitWithArgs(
          booking.write.book([1n], asA),
          booking,
          "SeatsBooked",
          [A, 1n, P],
        );
        await assertState(booking, {
          creditsA: 2n * P,
          seatsA: 3n,
          creditsB: 3n * P,
          seatsB: 1n,
        });
      });
    });

    describe("T6 Zero booking", () => {
      it("rejects book(0)", async () => {
        const booking = await fresh();
        await grant(booking, A, 3n * P);
        await assertRejected(
          booking,
          () => booking.write.book([0n], asA),
          "ZeroQuantity",
        );
      });
    });

    describe("T7 Credit limit", () => {
      it("rejects a booking one credit short while seats are available", async () => {
        const booking = await fresh();
        await grant(booking, A, 2n * P - 1n);
        assert.ok((await booking.read.availableSeats()) >= 2n);
        await assertRejected(
          booking,
          () => booking.write.book([2n], asA),
          "NotEnoughCredits",
          [2n * P, 2n * P - 1n],
        );
      });
    });

    describe("T8 Capacity limit", () => {
      it("rejects one seat above the remaining capacity despite enough credits", async () => {
        const booking = await fresh();
        await grant(booking, A, C * P);
        await grant(booking, B, C * P);
        await booking.write.book([4n], asA);
        await assertRejected(
          booking,
          () => booking.write.book([C - 3n], asB),
          "NotEnoughCapacity",
          [C - 3n, C - 4n],
        );

        // Exactly the remaining capacity is still allowed.
        await booking.write.book([C - 4n], asB);
        await assertState(booking, {
          creditsA: (C - 4n) * P,
          seatsA: 4n,
          creditsB: 4n * P,
          seatsB: C - 4n,
        });
      });

      it("rejects a huge quantity with the capacity error, not an overflow", async () => {
        const booking = await fresh();
        await grant(booking, A, P);
        await assertRejected(
          booking,
          () => booking.write.book([maxUint256], asA),
          "NotEnoughCapacity",
          [maxUint256, C],
        );
      });
    });

    describe("T9 Partial cancellation", () => {
      it("refunds one of two seats, updates all counts and emits SeatsCancelled", async () => {
        const booking = await fresh();
        await grant(booking, A, 3n * P);
        await booking.write.book([2n], asA);
        await viem.assertions.emitWithArgs(
          booking.write.cancel([1n], asA),
          booking,
          "SeatsCancelled",
          [A, 1n, P],
        );
        await assertState(booking, { creditsA: 2n * P, seatsA: 1n });
      });
    });

    describe("T10 Cancel rejects", () => {
      async function withBookingByA() {
        const booking = await fresh();
        await grant(booking, A, 3n * P);
        await booking.write.book([2n], asA);
        return booking;
      }

      it("rejects cancel(0)", async () => {
        const booking = await withBookingByA();
        await assertRejected(
          booking,
          () => booking.write.cancel([0n], asA),
          "ZeroQuantity",
        );
      });

      it("rejects cancelling more seats than the caller booked", async () => {
        const booking = await withBookingByA();
        await assertRejected(
          booking,
          () => booking.write.cancel([3n], asA),
          "NotEnoughSeats",
          [3n, 2n],
        );
      });

      it("rejects cancellation by an account with no booking", async () => {
        const booking = await withBookingByA();
        await assertRejected(
          booking,
          () => booking.write.cancel([1n], asB),
          "NotEnoughSeats",
          [1n, 0n],
        );
      });
    });
  });
}
