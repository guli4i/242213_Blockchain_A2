// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {BookingMath} from "./BookingMath.sol";

/// @title Seat booking for a university workshop, paid with practice credits
/// @notice Credits are plain numbers in this contract, not a token or real money.
contract WorkshopBookingImmutable is Ownable {
    // Gas comparison version: only unitPrice differs from WorkshopBooking.
    uint256 public capacity;
    uint256 public immutable unitPrice;
    uint256 public totalBooked;

    mapping(address => uint256) public credits;
    mapping(address => uint256) public seats;

    event CreditsGranted(address indexed student, uint256 amount);
    event SeatsBooked(address indexed student, uint256 quantity, uint256 totalCost);
    event SeatsCancelled(address indexed student, uint256 quantity, uint256 refund);

    error ZeroCapacity();
    error ZeroPrice();
    error ZeroAddressStudent();
    error ZeroAmount();
    error ZeroQuantity();
    error NotEnoughCapacity(uint256 requested, uint256 available);
    error NotEnoughCredits(uint256 required, uint256 balance);
    error NotEnoughSeats(uint256 requested, uint256 booked);

    modifier positiveQuantity(uint256 quantity) {
        if (quantity == 0) revert ZeroQuantity();
        _;
    }

    constructor(uint256 C, uint256 P) Ownable(msg.sender) {
        if (C == 0) revert ZeroCapacity();
        if (P == 0) revert ZeroPrice();
        capacity = C;
        unitPrice = P;
    }

    /// @notice Owner adds credits to a student's balance.
    function grantCredits(address student, uint256 amount) external onlyOwner {
        if (student == address(0)) revert ZeroAddressStudent();
        if (amount == 0) revert ZeroAmount();

        credits[student] += amount;

        emit CreditsGranted(student, amount);
    }

    /// @notice Caller books seats for themselves.
    function book(uint256 quantity) external positiveQuantity(quantity) {
        // Capacity is checked first, so quantity is bounded before it is multiplied.
        uint256 available = availableSeats();
        if (quantity > available) revert NotEnoughCapacity(quantity, available);

        uint256 totalCost = BookingMath.cost(quantity, unitPrice);
        uint256 balance = credits[msg.sender];
        if (totalCost > balance) revert NotEnoughCredits(totalCost, balance);

        credits[msg.sender] = balance - totalCost;
        seats[msg.sender] += quantity;
        totalBooked += quantity;

        emit SeatsBooked(msg.sender, quantity, totalCost);
    }

    /// @notice Caller cancels their own seats and gets the full price back.
    function cancel(uint256 quantity) external positiveQuantity(quantity) {
        uint256 booked = seats[msg.sender];
        if (quantity > booked) revert NotEnoughSeats(quantity, booked);

        uint256 refund = BookingMath.cost(quantity, unitPrice);

        seats[msg.sender] = booked - quantity;
        totalBooked -= quantity;
        credits[msg.sender] += refund;

        emit SeatsCancelled(msg.sender, quantity, refund);
    }

    /// @notice Seats that can still be booked.
    function availableSeats() public view returns (uint256) {
        return capacity - totalBooked;
    }
}
