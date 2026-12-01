// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";
import {ReentrantPayee} from "./mocks/ReentrantPayee.sol";

/// 금액 경계(0, 1, uint128 최댓값) 퍼징과 재진입.
contract BoundaryTest is RouterBase {
    uint64 internal constant DAY = 1 days;
    uint128 internal constant MAX = type(uint128).max;
    bytes32 internal constant REF = keccak256("errand-1");

    function setUp() public override {
        super.setUp();
        vm.warp(100 * DAY);
    }

    function _grant(uint128 cap, uint128 limit) internal {
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, cap, limit, DAY, 0);
    }

    function _tryPay(uint256 value, bytes32 ref) internal returns (bool ok, bytes memory data) {
        vm.deal(user, value);
        vm.prank(user);
        (ok, data) = address(router).call{value: value}(abi.encodeCall(ErrandRouter.pay, (SERVICE, ref, QUOTE)));
    }

    // ---- 명시 경계
    function test_amount_zero() public {
        _grant(0, MAX);
        (bool ok, bytes memory data) = _tryPay(0, REF);
        assertFalse(ok);
        assertEq(bytes4(data), ErrandRouter.BadAmount.selector);
    }

    function test_amount_one() public {
        _grant(1, 1);
        (bool ok,) = _tryPay(1, REF);
        assertTrue(ok);
        assertEq(payee.balance, 1);
        (bool ok2, bytes memory data) = _tryPay(1, keccak256("again"));
        assertFalse(ok2);
        assertEq(bytes4(data), ErrandRouter.ExceededServicePeriodLimit.selector);
    }

    function test_amount_uint128Max_exactlyAtLimit() public {
        _grant(MAX, MAX);
        (bool ok,) = _tryPay(MAX, REF);
        assertTrue(ok);
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, MAX);
        assertEq(address(router).balance, 0);
    }

    function test_amount_uint128Max_plusOne_isBadAmount() public {
        _grant(0, MAX);
        (bool ok, bytes memory data) = _tryPay(uint256(MAX) + 1, REF);
        assertFalse(ok);
        assertEq(bytes4(data), ErrandRouter.BadAmount.selector);
    }

    function test_usageSum_doesNotOverflowUint128() public {
        _grant(0, MAX);
        (bool ok,) = _tryPay(MAX, REF);
        assertTrue(ok);
        (bool ok2, bytes memory data) = _tryPay(1, keccak256("again"));
        assertFalse(ok2);
        assertEq(bytes4(data), ErrandRouter.ExceededServicePeriodLimit.selector);
        (, uint256 wouldBeUsed, uint256 resetAt) = abi.decode(_args(data), (uint256, uint256, uint256));
        assertEq(wouldBeUsed, uint256(MAX) + 1);
        assertEq(resetAt, ((block.timestamp / DAY) + 1) * DAY);
    }

    function _args(bytes memory data) internal pure returns (bytes memory out) {
        out = new bytes(data.length - 4);
        for (uint256 i = 0; i < out.length; i++) {
            out[i] = data[i + 4];
        }
    }

    // ---- 퍼즈: 독립 모델과 결과가 같다
    function testFuzz_pay_matchesModel(uint256 amount, uint128 cap, uint128 limit) public {
        // 한도와 상한을 가끔 0(정하지 않음)으로 두고, 금액은 대부분 한도 주변으로 맞춘다 (8번에 1번만 uint256 전체)
        if (cap % 3 == 0) cap = 0;
        if (limit % 7 == 0) limit = 0;
        if (amount % 8 != 0) {
            uint256 hi = (cap != 0 && cap < limit ? uint256(cap) : uint256(limit)) + 2;
            amount = bound(amount, 0, hi);
        }
        _grant(cap, limit);
        bytes4 expected;
        if (amount == 0 || amount > MAX) {
            expected = ErrandRouter.BadAmount.selector;
        } else if (cap != 0 && amount > cap) {
            expected = ErrandRouter.ExceededServicePerTx.selector;
        } else if (limit == 0 || amount > limit) {
            expected = ErrandRouter.ExceededServicePeriodLimit.selector;
        }
        uint256 before = payee.balance;
        (bool ok, bytes memory data) = _tryPay(amount, REF);
        if (expected == bytes4(0)) {
            assertTrue(ok);
            assertEq(payee.balance - before, amount);
        } else {
            assertFalse(ok);
            assertEq(bytes4(data), expected);
            assertEq(payee.balance, before);
        }
        assertEq(address(router).balance, 0);
    }

    // 경계 주변 값을 더 자주 시험한다
    function testFuzz_pay_aroundLimits(uint8 pick, int8 delta, uint128 limit) public {
        limit = uint128(bound(limit, 1, MAX - 1));
        _grant(0, limit);
        uint256 amount = uint256(int256(uint256(limit)) + int256(delta));
        if (pick % 3 == 0) amount = uint256(MAX) + uint256(uint8(delta) % 3);
        if (pick % 3 == 1) amount = uint256(uint8(delta) % 3);
        (bool ok, bytes memory data) = _tryPay(amount, REF);
        bool shouldPass = amount > 0 && amount <= MAX && amount <= limit;
        assertEq(ok, shouldPass);
        if (!ok) {
            bytes4 sel = bytes4(data);
            assertTrue(sel == ErrandRouter.BadAmount.selector || sel == ErrandRouter.ExceededServicePeriodLimit.selector);
        }
    }

    // 창 경계 퍼즈: 같은 창 안 합계는 한도를 넘지 못하고, 새 창에서는 다시 채워진다
    function testFuzz_windowRollover(uint8 pickWindow, uint64 start, uint128 limit, uint128 a, uint128 b) public {
        uint64[5] memory windows = [uint64(1), 60, 1 hours, 1 days, 30 days];
        uint64 win = windows[pickWindow % windows.length];
        start = uint64(bound(start, 1, type(uint40).max));
        limit = uint128(bound(limit, 1, MAX / 2));
        a = uint128(bound(a, 1, limit));
        b = uint128(bound(b, 1, limit));
        vm.warp(start);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, limit, win, 0);
        (bool ok,) = _tryPay(a, keccak256("a"));
        assertTrue(ok);
        // 두 결제가 같은 창 안일 때만 합계가 한도를 넘지 못한다 (창이 1초면 같은 블록 초라 같은 창)
        (bool ok2,) = _tryPay(b, keccak256("b"));
        assertEq(ok2, uint256(a) + b <= limit);
        uint256 nextWindow = ((uint256(start) / win) + 1) * win;
        vm.warp(nextWindow);
        (bool ok3,) = _tryPay(limit, keccak256("c"));
        assertTrue(ok3);
    }

    // ---- 재진입
    function _maliciousService(ReentrantPayee mal) internal returns (bytes32 sid) {
        sid = keccak256("malicious");
        vm.prank(owner);
        router.registerService(sid, address(mal));
        vm.prank(user);
        router.setServiceLimit(sid, true, 0, 100 ether, DAY, 0);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 100 ether, DAY, 0);
        // 악성 payee 자신도 등록하고 한도를 정한다. 그래야 재진입 호출이 가드까지 가서 막힌다 (다른 검사에 먼저 걸리지 않는다).
        registry.mint(address(mal));
        vm.startPrank(address(mal));
        router.enroll();
        router.setServiceLimit(sid, true, 0, 100 ether, DAY, 0);
        router.setServiceLimit(SERVICE, true, 0, 100 ether, DAY, 0);
        vm.stopPrank();
    }

    bytes4 internal constant GUARD = bytes4(keccak256("ReentrancyGuardReentrantCall()"));

    function test_reentrancy_payInsidePay_blocked() public {
        ReentrantPayee mal = new ReentrantPayee(router);
        bytes32 sid = _maliciousService(mal);
        mal.arm(ReentrantPayee.Mode.Pay, false, bytes32(0), SERVICE);
        vm.prank(user);
        vm.expectRevert(ErrandRouter.TransferFailed.selector);
        router.pay{value: 5 ether}(sid, REF, QUOTE);
        assertEq(address(router).balance, 0);
        (,,,,, uint8 status,) = router.payments(REF);
        assertEq(status, 0);
    }

    function test_reentrancy_payInsidePay_swallowed_stateStaysSane() public {
        ReentrantPayee mal = new ReentrantPayee(router);
        bytes32 sid = _maliciousService(mal);
        mal.arm(ReentrantPayee.Mode.Pay, true, bytes32(0), SERVICE);
        vm.prank(user);
        router.pay{value: 5 ether}(sid, REF, QUOTE);
        assertFalse(mal.reentered());
        assertEq(mal.lastError(), GUARD);
        assertEq(address(mal).balance, 5 ether);
        assertEq(address(router).balance, 0);
        (,,,,, uint8 status,) = router.payments(keccak256("reenter"));
        assertEq(status, 0);
        (,,,,,, uint128 used,) = router.serviceStatus(user, sid);
        assertEq(used, 5 ether);
    }

    function test_reentrancy_refundInsidePay_blocked() public {
        ReentrantPayee mal = new ReentrantPayee(router);
        bytes32 sid = _maliciousService(mal);
        // 이미 결제 하나를 만들어 두고, 두 번째 결제 중 첫 결제를 환불하려 든다
        vm.prank(user);
        router.pay{value: 1 ether}(sid, keccak256("first"), QUOTE);
        mal.arm(ReentrantPayee.Mode.Refund, true, keccak256("first"), sid);
        vm.prank(user);
        router.pay{value: 1 ether}(sid, keccak256("second"), QUOTE);
        assertFalse(mal.reentered());
        assertEq(mal.lastError(), GUARD);
        (,,,,, uint8 status,) = router.payments(keccak256("first"));
        assertEq(status, 1);
        assertEq(address(router).balance, 0);
    }

    function test_reentrancy_payInsideRefund_blocked() public {
        ReentrantPayee mal = new ReentrantPayee(router);
        bytes32 sid = _maliciousService(mal);
        vm.prank(user);
        router.pay{value: 2 ether}(sid, REF, QUOTE);
        // 환불 돈이 payer(EOA)에게 가는 순간에는 payee 코드가 돌지 않는다. payer 쪽 재진입은 payer 가 컨트랙트일 때다.
        ReentrantPayee payerContract = new ReentrantPayee(router);
        registry.mint(address(payerContract));
        vm.prank(address(payerContract));
        router.enroll();
        vm.prank(address(payerContract));
        router.setServiceLimit(sid, true, 0, 100 ether, DAY, 0);
        vm.deal(address(payerContract), 3 ether);
        vm.prank(address(payerContract));
        router.pay{value: 3 ether}(sid, keccak256("p2"), QUOTE);
        payerContract.arm(ReentrantPayee.Mode.Pay, true, bytes32(0), sid);
        vm.deal(address(mal), 3 ether);
        vm.prank(address(mal));
        router.refund{value: 3 ether}(keccak256("p2"));
        assertFalse(payerContract.reentered());
        assertEq(payerContract.lastError(), GUARD);
        assertEq(address(payerContract).balance, 3 ether);
        assertEq(address(router).balance, 0);
        (,,,,, uint8 status,) = router.payments(keccak256("p2"));
        assertEq(status, 2);
    }

    // enroll 에는 재진입 가드가 없다. 자기 지갑을 등록할 뿐이라 해가 없고, 결제는 그대로 끝난다.
    function test_reentrancy_enrollInsidePay_isHarmless() public {
        ReentrantPayee mal = new ReentrantPayee(router);
        bytes32 sid = _maliciousService(mal);
        mal.arm(ReentrantPayee.Mode.Enroll, true, bytes32(0), sid);
        vm.prank(user);
        router.pay{value: 1 ether}(sid, REF, QUOTE);
        assertTrue(mal.reentered());
        assertTrue(router.enrolled(address(mal)));
        assertEq(address(router).balance, 0);
        (,,,,, uint8 status,) = router.payments(REF);
        assertEq(status, 1);
    }
}
