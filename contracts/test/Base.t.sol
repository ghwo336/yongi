// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ErrandRouter} from "../src/ErrandRouter.sol";
import {MockIdentityRegistry} from "./mocks/MockIdentityRegistry.sol";

/// 모든 라우터 테스트의 바탕: 프록시 뒤 라우터, 소유자, 등록된 사용자 하나, 서비스 하나(EOA payee).
abstract contract RouterBase is Test {
    bytes32 internal constant SERVICE = keccak256("order-mock");
    bytes32 internal constant OTHER_SERVICE = keccak256("reservation-mock");
    bytes32 internal constant QUOTE = keccak256("quote");

    ErrandRouter internal router;
    MockIdentityRegistry internal registry;

    address internal owner = makeAddr("owner");
    address internal user = makeAddr("user");
    address internal user2 = makeAddr("user2");
    address internal payee = makeAddr("payee");
    address internal stranger = makeAddr("stranger");

    function setUp() public virtual {
        ErrandRouter impl = new ErrandRouter();
        router = ErrandRouter(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(ErrandRouter.initialize, (owner))))
        );
        registry = new MockIdentityRegistry();
        vm.prank(owner);
        router.setIdentityRegistry(address(registry));
        vm.prank(owner);
        router.registerService(SERVICE, payee);
        _enroll(user);
        _enroll(user2);
        vm.deal(user, 1_000_000 ether);
        vm.deal(user2, 1_000_000 ether);
    }

    function _enroll(address who) internal {
        registry.mint(who);
        vm.prank(who);
        router.enroll();
    }
}
