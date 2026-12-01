// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";
import {RejectingPayee} from "./mocks/RejectingPayee.sol";

/// 환불 시험 (payee 가 EOA 인 경우와 컨트랙트인 경우).
contract RefundTest is RouterBase {
    uint64 internal constant DAY = 1 days;
    bytes32 internal constant REF = keccak256("errand-1");

    function setUp() public override {
        super.setUp();
        vm.warp(100 * DAY);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 100 ether, DAY, 0);
        vm.deal(payee, 100 ether);
        vm.prank(user);
        router.pay{value: 10 ether}(SERVICE, REF, QUOTE);
    }

    function test_refund_ok_goesToPayer_only() public {
        uint256 userBefore = user.balance;
        uint256 payeeBefore = payee.balance;
        vm.expectEmit(true, true, false, true, address(router));
        emit ErrandRouter.ErrandRefunded(REF, user, 10 ether);
        vm.prank(payee);
        router.refund{value: 10 ether}(REF);
        assertEq(user.balance - userBefore, 10 ether);
        assertEq(payeeBefore - payee.balance, 10 ether);
        assertEq(address(router).balance, 0);
        (,,,,, uint8 status,) = router.payments(REF);
        assertEq(status, 2);
    }

    function test_refund_onlyPayee() public {
        vm.deal(stranger, 10 ether);
        vm.prank(stranger);
        vm.expectRevert(ErrandRouter.NotPayee.selector);
        router.refund{value: 10 ether}(REF);
        // payer 본인도, 소유자도 못 한다
        vm.deal(owner, 10 ether);
        vm.prank(owner);
        vm.expectRevert(ErrandRouter.NotPayee.selector);
        router.refund{value: 10 ether}(REF);
        vm.prank(user);
        vm.expectRevert(ErrandRouter.NotPayee.selector);
        router.refund{value: 10 ether}(REF);
    }

    // 검사 순서: NotPaid, NotPayee, BadAmount
    function test_refund_order_notPaid_beforeNotPayee() public {
        vm.deal(stranger, 10 ether);
        vm.prank(stranger);
        vm.expectRevert(ErrandRouter.NotPaid.selector);
        router.refund{value: 1}(keccak256("none"));
        // 이미 환불된 것도 남이 부르면 NotPaid
        vm.prank(payee);
        router.refund{value: 10 ether}(REF);
        vm.prank(stranger);
        vm.expectRevert(ErrandRouter.NotPaid.selector);
        router.refund{value: 1}(REF);
    }

    function test_refund_order_notPayee_beforeBadAmount() public {
        vm.deal(stranger, 10 ether);
        vm.prank(stranger);
        vm.expectRevert(ErrandRouter.NotPayee.selector);
        router.refund{value: 1}(REF); // 남이 틀린 금액으로: NotPayee 가 먼저
    }

    function test_refund_sameAmountOnly() public {
        vm.startPrank(payee);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        router.refund{value: 10 ether - 1}(REF);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        router.refund{value: 10 ether + 1}(REF);
        vm.expectRevert(ErrandRouter.BadAmount.selector);
        router.refund(REF);
        vm.stopPrank();
    }

    function test_refund_notPaid_unknownRef() public {
        vm.prank(payee);
        vm.expectRevert(ErrandRouter.NotPaid.selector);
        router.refund{value: 1 ether}(keccak256("none"));
    }

    function test_refund_onlyOnce() public {
        vm.startPrank(payee);
        router.refund{value: 10 ether}(REF);
        vm.expectRevert(ErrandRouter.NotPaid.selector);
        router.refund{value: 10 ether}(REF);
        vm.stopPrank();
    }

    function test_refund_afterRefund_payAgainSameRef_blocked() public {
        vm.prank(payee);
        router.refund{value: 10 ether}(REF);
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ErrandExists.selector, REF));
        router.pay{value: 1 ether}(SERVICE, REF, QUOTE);
    }

    function test_refund_restoresUsage_sameWindow() public {
        vm.warp(block.timestamp + 1); // 한도를 쓴 초와 결제한 초가 같으면 돌려주지 않는다 (아래 시험)
        vm.prank(user);
        router.pay{value: 1 ether}(SERVICE, keccak256("later"), QUOTE);
        vm.prank(payee);
        router.refund{value: 1 ether}(keccak256("later"));
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 10 ether); // 11 에서 1 만큼 돌려받았다
    }

    // 창 길이를 바꾼 같은 초의 결제는 돌려주지 않는다 (보수적)
    function test_refund_sameSecondAsWindowSet_doesNotRestore() public {
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 10 ether);
        vm.prank(payee);
        router.refund{value: 10 ether}(REF);
        (,,,,,, used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 10 ether);
    }

    function test_refund_doesNotRestoreUsage_otherWindow() public {
        vm.warp(block.timestamp + DAY);
        vm.prank(user);
        router.pay{value: 5 ether}(SERVICE, keccak256("b"), QUOTE);
        vm.prank(payee);
        router.refund{value: 10 ether}(REF); // 지난 창의 결제
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 5 ether);
    }

    function test_refund_afterServiceStopped_stillWorks() public {
        vm.prank(owner);
        router.setServiceActive(SERVICE, false);
        vm.prank(payee);
        router.refund{value: 10 ether}(REF);
    }

    function test_refund_payerRejects_reverts_andStaysPaid() public {
        // payer 가 돈을 못 받는 컨트랙트면 환불 전체가 되돌아간다
        RejectingPayee rejecting = new RejectingPayee();
        address bad = address(rejecting);
        registry.mint(bad);
        vm.prank(bad);
        router.enroll();
        vm.prank(bad);
        router.setServiceLimit(SERVICE, true, 0, 100 ether, DAY, 0);
        vm.deal(bad, 10 ether);
        vm.prank(bad);
        router.pay{value: 1 ether}(SERVICE, keccak256("bad"), QUOTE);
        vm.prank(payee);
        vm.expectRevert(ErrandRouter.TransferFailed.selector);
        router.refund{value: 1 ether}(keccak256("bad"));
        (,,,,, uint8 status,) = router.payments(keccak256("bad"));
        assertEq(status, 1);
    }

    function test_pay_payeeRejects_revertsAll() public {
        RejectingPayee rejecting = new RejectingPayee();
        bytes32 sid = keccak256("rejecting-service");
        vm.prank(owner);
        router.registerService(sid, address(rejecting));
        vm.prank(user);
        router.setServiceLimit(sid, true, 0, 100 ether, DAY, 0);
        vm.prank(user);
        vm.expectRevert(ErrandRouter.TransferFailed.selector);
        router.pay{value: 1 ether}(sid, keccak256("x"), QUOTE);
        (,,,,, uint8 status,) = router.payments(keccak256("x"));
        assertEq(status, 0);
        (,,,,,, uint128 used,) = router.serviceStatus(user, sid);
        assertEq(used, 0);
    }

    // 회귀: 창 길이를 바꾼 뒤 옛 결제를 환불해도 새 창 사용량이 줄지 않는다 (불변식 5)
    function test_refund_afterWindowChange_doesNotReduceNewWindowUsage() public {
        bytes32 first = keccak256("first");
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 10 ether, 1 hours, 0);
        vm.prank(user);
        router.pay{value: 10 ether}(SERVICE, first, QUOTE);
        vm.warp(block.timestamp + 10);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 10 ether, 1 days, 0);
        vm.warp(block.timestamp + 10);
        vm.prank(user);
        router.pay{value: 10 ether}(SERVICE, keccak256("second"), QUOTE);
        vm.prank(payee);
        router.refund{value: 10 ether}(first);
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 10 ether);
        uint256 resetAt = ((block.timestamp / 1 days) + 1) * 1 days;
        vm.prank(user);
        vm.expectRevert(
            abi.encodeWithSelector(ErrandRouter.ExceededServicePeriodLimit.selector, 10 ether, 20 ether, resetAt)
        );
        router.pay{value: 10 ether}(SERVICE, keccak256("third"), QUOTE);
    }

    // 회귀 (08b9aef): 같은 초에 결제 p1, 창 길이 바꾸기, 결제 p2, p1 환불. 새 창 사용량은 줄지 않는다.
    function test_refund_sameSecond_payChangeWindowPayRefund_keepsUsage() public {
        vm.warp(block.timestamp + 1 hours); // setUp 의 결제와 다른 초에서 시작
        bytes32 p1 = keccak256("p1");
        bytes32 p2 = keccak256("p2");
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 10 ether, 1 hours, 0);
        vm.warp(block.timestamp + 5);
        // 모두 같은 초
        vm.prank(user);
        router.pay{value: 6 ether}(SERVICE, p1, QUOTE);
        vm.prank(user);
        router.setServiceLimit(SERVICE, true, 0, 10 ether, 1 days, 0);
        vm.prank(user);
        router.pay{value: 6 ether}(SERVICE, p2, QUOTE);
        vm.prank(payee);
        router.refund{value: 6 ether}(p1);
        (,,,,,, uint128 used,) = router.serviceStatus(user, SERVICE);
        assertEq(used, 6 ether);
        // 사용량이 줄었다면 5 ether 가 들어갔을 것이다
        uint256 resetAt = ((block.timestamp / 1 days) + 1) * 1 days;
        vm.prank(user);
        vm.expectRevert(
            abi.encodeWithSelector(ErrandRouter.ExceededServicePeriodLimit.selector, 10 ether, 11 ether, resetAt)
        );
        router.pay{value: 5 ether}(SERVICE, keccak256("p3"), QUOTE);
    }
}
