// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";

contract LimitsTest is RouterBase {
    uint64 internal constant DAY = 1 days;

    function _limits(address who, bytes32 sid)
        internal
        view
        returns (bool enabled, uint128 perTx, uint128 period, uint64 win, uint64 exp)
    {
        return router.userServices(who, sid);
    }

    // "0 값" 표: windowSec 0 + periodLimit > 0 은 BadWindow, periodLimit 0 이면 windowSec 0 허용
    function test_setServiceLimit_windowZero_periodPositive_reverts() public {
        vm.prank(user);
        vm.expectRevert(ErrandRouter.BadWindow.selector);
        router.setServiceLimit(SERVICE, true, 0, 1, 0, 0);
    }

    function test_setServiceLimit_windowZero_periodZero_ok() public {
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 0, 0, 0);
        (bool e,,, uint64 w,) = _limits(user, SERVICE);
        assertTrue(e);
        assertEq(w, 0);
    }

    function test_setServiceLimit_windowPositive_periodPositive_ok() public {
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 5, 100, DAY, 0);
        (bool e, uint128 cap, uint128 lim, uint64 w, uint64 exp) = _limits(user, SERVICE);
        assertTrue(e);
        assertEq(cap, 5);
        assertEq(lim, 100);
        assertEq(w, DAY);
        assertEq(exp, 0);
    }

    function test_setServiceLimit_windowPositive_periodZero_ok() public {
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 0, DAY, 0);
        (,, uint128 lim, uint64 w,) = _limits(user, SERVICE);
        assertEq(lim, 0);
        assertEq(w, DAY);
    }

    function test_setServiceLimit_emits() public {
        vm.expectEmit(true, true, false, true, address(router));
        emit ErrandRouter.ServiceLimitSet(user, SERVICE, true, 1, 2, 3, 4);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 1, 2, 3, 4);
    }

    function test_unset_service_is_all_zero() public view {
        (bool e, uint128 cap, uint128 lim, uint64 w, uint64 exp) = _limits(user, SERVICE);
        assertFalse(e);
        assertEq(cap, 0);
        assertEq(lim, 0);
        assertEq(w, 0);
        assertEq(exp, 0);
    }

    function test_setServiceEnabled_toggles_only_own() public {
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 5, 100, DAY, 0);
        vm.prank(user);
        router.setServiceEnabled(SERVICE, false);
        (bool e, uint128 cap, uint128 lim,,) = _limits(user, SERVICE);
        assertFalse(e);
        assertEq(cap, 5);
        assertEq(lim, 100);
        // 다른 사용자는 그대로
        (bool e2,,,,) = _limits(user2, SERVICE);
        assertFalse(e2);
    }

    function test_setPaused_own_wallet_only() public {
        vm.expectEmit(true, false, false, true, address(router));
        emit ErrandRouter.Paused(user, true);
        vm.prank(user);
        router.setPaused(true);
        assertTrue(router.paused(user));
        assertFalse(router.paused(user2));
        vm.prank(user);
        router.setPaused(false);
        assertFalse(router.paused(user));
    }

    function test_serviceStatus_closedByDefault() public view {
        (bool active, bool e,,, uint64 w,, uint128 used, uint64 resetAt) = router.serviceStatus(user, SERVICE);
        assertTrue(active);
        assertFalse(e);
        assertEq(w, 0);
        assertEq(used, 0);
        assertEq(resetAt, 0);
    }

    function test_serviceStatus_resetAt() public {
        vm.warp(10 * DAY + 5);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 100, DAY, 0);
        (,,,,,, uint128 used, uint64 resetAt) = router.serviceStatus(user, SERVICE);
        assertEq(used, 0);
        assertEq(resetAt, 11 * DAY);
    }

    function test_owner_cannot_touch_user_limits() public {
        // 소유자에게는 사용자 한도, 켜짐, 멈춤을 쓰는 함수가 없다. 소유자 이름으로 불러도 소유자 자기 칸만 바뀐다.
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 5, 100, DAY, 0);
        vm.startPrank(owner);
        router.setServiceLimit(SERVICE, false, 1, 1, 1, 1);
        router.setServiceEnabled(OTHER_SERVICE, true);
        router.setPaused(true);
        vm.stopPrank();
        (bool e, uint128 cap, uint128 lim, uint64 w, uint64 exp) = _limits(user, SERVICE);
        assertTrue(e);
        assertEq(cap, 5);
        assertEq(lim, 100);
        assertEq(w, DAY);
        assertEq(exp, 0);
        assertFalse(router.paused(user));
    }

    function test_serviceStatus_activeReflectsOperator() public {
        vm.prank(owner);
        router.setServiceActive(SERVICE, false);
        (bool active,,,,,,,) = router.serviceStatus(user, SERVICE);
        assertFalse(active);
        (bool unregistered,,,,,,,) = router.serviceStatus(user, OTHER_SERVICE);
        assertFalse(unregistered);
    }

    function test_serviceStatus_fullShape() public {
        vm.warp(10 * DAY + 5);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 7, 100, DAY, 20 * DAY);
        (
            bool active,
            bool enabled,
            uint128 perTxCap,
            uint128 periodLimit,
            uint64 windowSec,
            uint64 expiresAt,
            uint128 used,
            uint64 resetAt
        ) = router.serviceStatus(user, SERVICE);
        assertTrue(active);
        assertTrue(enabled);
        assertEq(perTxCap, 7);
        assertEq(periodLimit, 100);
        assertEq(windowSec, DAY);
        assertEq(expiresAt, 20 * DAY);
        assertEq(used, 0);
        assertEq(resetAt, 11 * DAY);
    }

    function test_setServiceActive_unregistered_reverts() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceInactive.selector, OTHER_SERVICE));
        router.setServiceActive(OTHER_SERVICE, true);
        (bool active,,,,,,,) = router.serviceStatus(user, OTHER_SERVICE);
        assertFalse(active);
    }
}
