// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @title Credit calculations shared by booking and cancellation
library BookingMath {
    /// @return The number of credits for `quantity` seats at `price` each
    function cost(uint256 quantity, uint256 price) internal pure returns (uint256) {
        return quantity * price;
    }
}
