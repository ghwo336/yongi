// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// 8004 신원 레지스트리. enroll이 balanceOf(address) > 0만 본다.
interface IIdentityRegistry {
    function balanceOf(address owner) external view returns (uint256);
}
