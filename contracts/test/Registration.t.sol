// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";

contract RouterV2 is ErrandRouter {
    function version() external pure returns (uint256) {
        return 2;
    }
}

contract RegistrationTest is RouterBase {
    function test_enroll_withIdentity() public {
        address fresh = makeAddr("fresh");
        registry.mint(fresh);
        vm.expectEmit(true, false, false, false, address(router));
        emit ErrandRouter.Enrolled(fresh);
        vm.prank(fresh);
        router.enroll();
        assertTrue(router.enrolled(fresh));
    }

    function test_enroll_noIdentity_reverts() public {
        vm.prank(stranger);
        vm.expectRevert(ErrandRouter.NoAgentIdentity.selector);
        router.enroll();
        assertFalse(router.enrolled(stranger));
    }

    function test_enroll_registryNotSet_reverts() public {
        ErrandRouter impl = new ErrandRouter();
        ErrandRouter bare = ErrandRouter(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(ErrandRouter.initialize, (owner))))
        );
        vm.prank(user);
        vm.expectRevert(ErrandRouter.RegistryNotSet.selector);
        bare.enroll();
    }

    function test_registerService_ownerOnly() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, stranger));
        router.registerService(OTHER_SERVICE, payee);

        vm.expectEmit(true, false, false, true, address(router));
        emit ErrandRouter.ServiceRegistered(OTHER_SERVICE, payee);
        vm.prank(owner);
        router.registerService(OTHER_SERVICE, payee);
        (address p, bool active) = router.services(OTHER_SERVICE);
        assertEq(p, payee);
        assertTrue(active);
    }

    function test_setServiceActive_ownerOnly() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, stranger));
        router.setServiceActive(SERVICE, false);

        vm.prank(owner);
        router.setServiceActive(SERVICE, false);
        (, bool active) = router.services(SERVICE);
        assertFalse(active);
    }

    function test_setIdentityRegistry_ownerOnly() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, stranger));
        router.setIdentityRegistry(address(1));
    }

    // 업그레이드 권한
    function test_upgrade_ownerOnly() public {
        RouterV2 v2 = new RouterV2();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, stranger));
        router.upgradeToAndCall(address(v2), "");

        vm.prank(owner);
        router.upgradeToAndCall(address(v2), "");
        assertEq(RouterV2(address(router)).version(), 2);
        // 상태가 그대로
        assertTrue(router.enrolled(user));
        (address p,) = router.services(SERVICE);
        assertEq(p, payee);
    }

    function test_implementation_cannotBeInitialized() public {
        ErrandRouter impl = new ErrandRouter();
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        impl.initialize(stranger);
    }

    function test_initialize_onlyOnce() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        router.initialize(stranger);
    }
}
