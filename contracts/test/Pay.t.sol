// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";

/// pay 검사 순서(위키 1 ~ 9)마다 실패 경우와, "0 값" 표의 칸마다 시험.
contract PayTest is RouterBase {
    uint64 internal constant DAY = 1 days;
    bytes32 internal constant REF = keccak256("errand-1");

    function setUp() public override {
        super.setUp();
        vm.warp(100 * DAY);
        _grant(user, SERVICE, 0, 1000 ether, DAY, 0);
    }

    function _grant(address who, bytes32 sid, uint128 cap, uint128 limit, uint64 win, uint64 exp) internal {
        vm.prank(who);
        router.setServiceLimit(sid, true, cap, limit, win, exp);
    }

    function _pay(address who, uint256 value, bytes32 ref) internal {
        vm.prank(who);
        router.pay{value: value}(SERVICE, ref, QUOTE);
    }

    // ---- 정상
    function test_pay_ok_sendsToPayee_andRecords() public {
        uint256 before = payee.balance;
        vm.expectEmit(true, true, true, true, address(router));
        emit ErrandRouter.ErrandPaid(REF, user, SERVICE, payee, 10 ether, QUOTE);
        _pay(user, 10 ether, REF);
        assertEq(payee.balance - before, 10 ether);
        assertEq(address(router).balance, 0);
        (address payer, bytes32 sid, address p, uint128 amount, uint64 paidAt, uint8 status, bytes32 q) =
            router.payments(REF);
        assertEq(payer, user);
        assertEq(sid, SERVICE);
        assertEq(p, payee);
        assertEq(amount, 10 ether);
        assertEq(paidAt, block.timestamp);
        assertEq(status, 1);
        assertEq(q, QUOTE);
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 10 ether);
    }

    // ---- 검사 순서: 1 paused
    function test_pay_1_walletPaused() public {
        vm.prank(user);
        router.setPaused(true);
        vm.expectRevert(ErrandRouter.WalletPaused.selector);
        _pay(user, 1 ether, REF);
    }

    // 2 enrolled (멈춤이 먼저)
    function test_pay_2_notEnrolled() public {
        vm.deal(stranger, 10 ether);
        vm.expectRevert(ErrandRouter.NotEnrolled.selector);
        _pay(stranger, 1 ether, REF);
    }

    function test_pay_order_pausedBeforeNotEnrolled() public {
        vm.deal(stranger, 10 ether);
        vm.prank(stranger);
        router.setPaused(true);
        vm.expectRevert(ErrandRouter.WalletPaused.selector);
        _pay(stranger, 1 ether, REF);
    }

    // 3 서비스 정지, 등록 안 됨
    function test_pay_3_serviceInactive_stopped() public {
        vm.prank(owner);
        router.setServiceActive(SERVICE, false);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceInactive.selector, SERVICE));
        _pay(user, 1 ether, REF);
    }

    function test_pay_3_serviceInactive_unregistered() public {
        _grant(user, OTHER_SERVICE, 0, 100 ether, DAY, 0);
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceInactive.selector, OTHER_SERVICE));
        router.pay{value: 1 ether}(OTHER_SERVICE, REF, QUOTE);
    }

    function test_pay_3_serviceInactive_activeFlagWithoutPayee() public {
        // 소유자가 등록 없이 켬 표시만 해도 payee 가 없으면 돈이 나가지 않는다
        vm.prank(owner);
        router.setServiceActive(OTHER_SERVICE, true);
        _grant(user, OTHER_SERVICE, 0, 100 ether, DAY, 0);
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceInactive.selector, OTHER_SERVICE));
        router.pay{value: 1 ether}(OTHER_SERVICE, REF, QUOTE);
    }

    // 4 사용자 서비스 꺼짐
    function test_pay_4_serviceDisabled() public {
        vm.prank(user);
        router.setServiceEnabled(SERVICE, false);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceDisabled.selector, SERVICE));
        _pay(user, 1 ether, REF);
    }

    function test_pay_4_neverGranted_isDisabled() public {
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceDisabled.selector, SERVICE));
        _pay(user2, 1 ether, REF);
    }

    // 5 만료. expiresAt 0 이면 끝나는 날 없음, 아니면 그 시각부터 쓸 수 없음
    function test_pay_5_expiresAt_zero_neverExpires() public {
        vm.warp(100000 * DAY);
        _pay(user, 1 ether, REF);
    }

    function test_pay_5_expiresAt_nonzero_boundary() public {
        uint64 exp = uint64(block.timestamp + 100);
        _grant(user, SERVICE, 0, 1000 ether, DAY, exp);
        vm.warp(exp - 1);
        _pay(user, 1 ether, keccak256("a"));
        vm.warp(exp);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceExpired.selector, SERVICE, uint256(exp)));
        _pay(user, 1 ether, keccak256("b"));
    }

    // 6 금액
    function test_pay_6_badAmount_zero() public {
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        _pay(user, 0, REF);
    }

    function test_pay_6_badAmount_aboveUint128() public {
        uint256 big = uint256(type(uint128).max) + 1;
        vm.deal(user, big);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        _pay(user, big, REF);
    }

    // 7 perTxCap: 0이면 제한 없음(기간 한도만), 아니면 그 값까지
    function test_pay_7_perTxCap_zero_noLimit() public {
        _grant(user, SERVICE, 0, 1000 ether, DAY, 0);
        _pay(user, 1000 ether, REF);
    }

    function test_pay_7_perTxCap_nonzero() public {
        _grant(user, SERVICE, 5 ether, 1000 ether, DAY, 0);
        _pay(user, 5 ether, keccak256("at-cap"));
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ExceededServicePerTx.selector, 5 ether, 5 ether + 1));
        _pay(user, 5 ether + 1, REF);
    }

    // 8 periodLimit: 0이면 기본 닫힘 (창을 계산하지 않고 (0, 금액, 0)), 아니면 창마다 합계 그 값까지
    function test_pay_8_periodLimit_zero_closed() public {
        _grant(user, SERVICE, 0, 0, 0, 0);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ExceededServicePeriodLimit.selector, 0, 1 ether, 0));
        _pay(user, 1 ether, REF);
    }

    function test_pay_8_periodLimit_zero_withWindow_stillClosed() public {
        _grant(user, SERVICE, 0, 0, DAY, 0);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ExceededServicePeriodLimit.selector, 0, 1 ether, 0));
        _pay(user, 1 ether, REF);
    }

    function test_pay_8_periodLimit_nonzero_sumInWindow() public {
        _grant(user, SERVICE, 0, 10 ether, DAY, 0);
        _pay(user, 6 ether, keccak256("a"));
        uint256 resetAt = ((block.timestamp / DAY) + 1) * DAY;
        vm.expectRevert(
            abi.encodeWithSelector(ErrandRouter.ExceededServicePeriodLimit.selector, 10 ether, 11 ether, resetAt)
        );
        _pay(user, 5 ether, keccak256("b"));
        _pay(user, 4 ether, keccak256("c")); // 합계가 딱 한도
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 10 ether);
    }

    // 창 경계: 창 끝 1초 전은 같은 창, 끝은 새 창
    function test_pay_8_windowBoundary() public {
        vm.warp(50 * DAY + 100);
        _grant(user, SERVICE, 0, 10 ether, DAY, 0);
        _pay(user, 10 ether, keccak256("a"));
        vm.warp(51 * DAY - 1);
        uint256 resetAt = 51 * DAY;
        vm.expectRevert(
            abi.encodeWithSelector(ErrandRouter.ExceededServicePeriodLimit.selector, 10 ether, 10 ether + 1, resetAt)
        );
        _pay(user, 1, keccak256("b"));
        vm.warp(51 * DAY);
        _pay(user, 10 ether, keccak256("c"));
    }

    // 9 같은 errandRef
    function test_pay_9_errandExists() public {
        _pay(user, 1 ether, REF);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ErrandExists.selector, REF));
        _pay(user, 1 ether, REF);
        // 다른 사용자가 같은 ref 로 덮을 수도 없다
        _grant(user2, SERVICE, 0, 1000 ether, DAY, 0);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ErrandExists.selector, REF));
        _pay(user2, 1 ether, REF);
    }

    // 검사 순서 사이의 우선순위 몇 개
    function test_pay_order_5_beforeBadAmount() public {
        uint64 exp = uint64(block.timestamp + 1);
        _grant(user, SERVICE, 0, 1000 ether, DAY, exp);
        vm.warp(exp);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceExpired.selector, SERVICE, uint256(exp)));
        _pay(user, 0, REF);
    }

    function test_pay_order_perTx_beforePeriod() public {
        _grant(user, SERVICE, 1 ether, 1 ether, DAY, 0);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ExceededServicePerTx.selector, 1 ether, 2 ether));
        _pay(user, 2 ether, REF);
    }

    function test_pay_order_period_beforeErrandExists() public {
        _pay(user, 1 ether, REF);
        _grant(user, SERVICE, 0, 1 ether, DAY, 0);
        vm.prank(user);
        (bool ok, bytes memory data) =
            address(router).call{value: 1 ether}(abi.encodeCall(ErrandRouter.pay, (SERVICE, REF, QUOTE)));
        assertFalse(ok);
        assertEq(bytes4(data), ErrandRouter.ExceededServicePeriodLimit.selector);
    }


    // 이웃한 검사의 우선순위 (앞 검사가 뒤 검사보다 먼저 걸린다)
    function test_pay_order_2_beforeServiceInactive() public {
        vm.deal(stranger, 10 ether);
        vm.expectRevert(ErrandRouter.NotEnrolled.selector);
        vm.prank(stranger);
        router.pay{value: 1 ether}(OTHER_SERVICE, REF, QUOTE);
    }

    function test_pay_order_3_beforeServiceDisabled() public {
        // 서비스가 정지이고 사용자도 꺼 둠: 정지가 먼저
        vm.prank(owner);
        router.setServiceActive(SERVICE, false);
        vm.prank(user);
        router.setServiceEnabled(SERVICE, false);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceInactive.selector, SERVICE));
        _pay(user, 1 ether, REF);
    }

    function test_pay_order_4_beforeServiceExpired() public {
        uint64 exp = uint64(block.timestamp + 1);
        vm.prank(user);
        router.setServiceLimit(SERVICE, false, 0, 1000 ether, DAY, exp);
        vm.warp(exp);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceDisabled.selector, SERVICE));
        _pay(user, 1 ether, REF);
    }

    function test_pay_order_6_beforePerTx() public {
        _grant(user, SERVICE, 1 ether, 1000 ether, DAY, 0);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        _pay(user, 0, REF);
        uint256 big = uint256(type(uint128).max) + 1;
        vm.deal(user, big);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        _pay(user, big, REF);
    }

    function test_pay_order_6_beforePeriodZero() public {
        _grant(user, SERVICE, 0, 0, 0, 0);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        _pay(user, 0, REF);
    }

    // 사용량은 사용자와 서비스별로 따로
    function test_usage_isPerUserAndPerService() public {
        _grant(user2, SERVICE, 0, 10 ether, DAY, 0);
        _pay(user, 7 ether, keccak256("a"));
        _pay(user2, 7 ether, keccak256("b"));
        (,,,,,, uint128 u1,) = router.serviceStatus(user, SERVICE);
        (,,,,,, uint128 u2,) = router.serviceStatus(user2, SERVICE);
        assertEq(u1, 7 ether);
        assertEq(u2, 7 ether);
    }

    // windowSec 이 바뀌면 사용량은 새 창으로
    function test_windowSecChange_resetsUsage() public {
        _pay(user, 900 ether, keccak256("a"));
        _grant(user, SERVICE, 0, 1000 ether, 7 * DAY, 0);
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 0);
        _pay(user, 1000 ether, keccak256("b"));
    }

    // 같은 windowSec 으로 한도만 다시 쓰면 사용량 유지
    function test_sameWindow_keepsUsage() public {
        _pay(user, 900 ether, keccak256("a"));
        _grant(user, SERVICE, 0, 1000 ether, DAY, 0);
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 900 ether);
    }
}
