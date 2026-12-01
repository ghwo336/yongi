// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// 테스트 전용 8004 레지스트리 (balanceOf만).
contract MockIdentityRegistry {
    mapping(address => uint256) public balanceOf;

    function mint(address to) external {
        balanceOf[to] += 1;
    }
}
