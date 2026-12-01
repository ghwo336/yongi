// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {TestWallet} from "./mocks/TestWallet.sol";

/// markShipped, markReceived, release, refundUnshipped: 검사 순서와 오류, 기한 경계.
contract EscrowFlowTest is EscrowBase {
    event Shipped(bytes32 indexed errandRef, address indexed by);
    event Received(bytes32 indexed errandRef, address indexed by, uint64 receivedAt);
    event Released(bytes32 indexed errandRef, address indexed seller, uint128 amount);
    event Refunded(bytes32 indexed errandRef, address indexed buyer, uint128 amount);

    // ------------------------------------------------------------ markShipped (1 WrongState, 2 NotParty, 3 ShipDeadlinePassed)
    function test_markShipped_bySeller() public {
        _funded();
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Shipped(REF, seller);
        vm.prank(seller);
        escrow.markShipped(REF);
        assertEq(_status(REF), escrow.STATUS_SHIPPED());
    }

    function test_markShipped_recordsShippedAt() public {
        _funded();
        assertEq(_shippedAt(REF), 0);
        vm.warp(T0 + 5 hours);
        vm.prank(seller);
        escrow.markShipped(REF);
        assertEq(_shippedAt(REF), T0 + 5 hours);
        assertEq(_receivedAt(REF), 0);
    }

    function test_markShipped_byOperator() public {
        _funded();
        vm.prank(operator);
        escrow.markShipped(REF);
        assertEq(_status(REF), escrow.STATUS_SHIPPED());
    }

    function test_markShipped_notSellerNorOperator_NotParty() public {
        _funded();
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markShipped(REF);
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markShipped(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markShipped(REF);
    }

    // 건넬 기한이 지났을 때: 판매자도 운영자도 ShipDeadlinePassed, 권한 없는 쪽은 NotParty 가 먼저
    function test_markShipped_afterDeadline_ShipDeadlinePassed_forSellerAndOperator() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.ShipDeadlinePassed.selector);
        escrow.markShipped(REF);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.ShipDeadlinePassed.selector);
        escrow.markShipped(REF);
    }

    function test_markShipped_unopened_WrongState() public {
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.markShipped(REF);
    }

    function test_markShipped_notFunded_WrongState() public {
        _shipped();
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.markShipped(REF);
    }

    function test_markShipped_shipByBoundary() public {
        _funded();
        uint256 shipBy = T0 + 1 days;
        vm.warp(shipBy + 1);
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.ShipDeadlinePassed.selector);
        escrow.markShipped(REF);
        vm.warp(shipBy);
        vm.prank(seller);
        escrow.markShipped(REF); // shipBy 와 같은 초는 아직 된다
        assertEq(_status(REF), escrow.STATUS_SHIPPED());
    }

    function test_markShipped_checkOrder() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        // 3 보다 2 가 먼저
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markShipped(REF);
        // 2 보다 1 이 먼저
        vm.prank(seller);
        escrow.refundUnshipped(REF);
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.markShipped(REF);
    }

    /// 판매자가 늦게 "건넸어"로 환불을 피할 수 없다: shipBy 가 지나면 누구나 환불시킨다.
    function test_lateShipped_cannotBlockRefund() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }

    // ------------------------------------------------------------ markReceived (1 WrongState, 2 NotParty)
    function test_markReceived_byBuyer_recordsTime() public {
        _shipped();
        vm.warp(T0 + 5);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Received(REF, buyer, uint64(T0 + 5));
        vm.prank(buyer);
        escrow.markReceived(REF);
        assertEq(_status(REF), escrow.STATUS_RECEIVED());
        assertEq(_receivedAt(REF), T0 + 5);
    }

    function test_markReceived_byOperator() public {
        _shipped();
        vm.prank(operator);
        escrow.markReceived(REF);
        assertEq(_status(REF), escrow.STATUS_RECEIVED());
    }

    function test_markReceived_sellerOrStranger_NotParty() public {
        _shipped();
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markReceived(REF);
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markReceived(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markReceived(REF);
    }

    function test_markReceived_wrongStates() public {
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // 안 열림
        escrow.markReceived(REF);
        _funded();
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Funded (건넸어 전에는 받았어 없음)
        escrow.markReceived(REF);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.prank(buyer);
        escrow.markReceived(REF);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Received
        escrow.markReceived(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Disputed
        escrow.markReceived(REF);
    }

    function test_markReceived_checkOrder_stateBeforeAuth() public {
        _funded();
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.markReceived(REF);
    }

    // ------------------------------------------------------------ release (1 WrongState, 2 TooEarly)
    function test_release_afterThreeDays_paysSeller() public {
        _received();
        vm.warp(T0 + 3 days);
        uint256 before = seller.balance;
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Released(REF, seller, PRICE);
        vm.prank(stranger); // 누구나
        escrow.release(REF);
        assertEq(seller.balance, before + PRICE);
        assertEq(address(escrow).balance, 0);
        assertEq(_status(REF), escrow.STATUS_RELEASED());
    }

    function test_release_boundary() public {
        _received(); // receivedAt = T0
        vm.warp(T0 + 3 days - 1);
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.release(REF);
        vm.warp(T0 + 3 days);
        escrow.release(REF);
    }

    function test_release_buyerConfirmedStillWaitsThreeDays() public {
        // 구매자가 직접 "받았어"를 눌러도 이의 기간(3일)은 줄지 않는다 (가장 보수적인 읽기)
        _received();
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.release(REF);
    }

    function test_release_wrongStates() public {
        vm.expectRevert(MarketEscrow.WrongState.selector); // 안 열림
        escrow.release(REF);
        _funded();
        vm.expectRevert(MarketEscrow.WrongState.selector); // Funded
        escrow.release(REF);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.warp(T0 + 10 days);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Shipped (받음 기록 없이는 못 푼다)
        escrow.release(REF);
        vm.prank(operator);
        escrow.markReceived(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.warp(T0 + 20 days);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Disputed (판정 전에는 못 푼다)
        escrow.release(REF);
    }

    function test_release_twice_WrongState() public {
        _received();
        vm.warp(T0 + 3 days);
        escrow.release(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.release(REF);
    }

    function test_release_afterRefund_WrongState() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.release(REF);
    }

    function test_release_sellerRejects_TransferFailed_andStateKept() public {
        TestWallet w = new TestWallet(address(0xBEEF));
        w.setRejectEth(true);
        MarketEscrow.MarketTerms memory t = _terms(REF, PRICE, uint64(T0 + 1 days));
        t.seller = address(w);
        _fund(t);
        vm.prank(operator);
        escrow.markShipped(REF);
        vm.prank(operator);
        escrow.markReceived(REF);
        vm.warp(T0 + 3 days);
        vm.expectRevert(MarketEscrow.TransferFailed.selector);
        escrow.release(REF);
        assertEq(_status(REF), escrow.STATUS_RECEIVED(), "revert undoes the state change");
        assertEq(address(escrow).balance, PRICE);
        // 판매자 지갑이 받을 수 있게 되면 풀린다
        w.setRejectEth(false);
        escrow.release(REF);
        assertEq(address(w).balance, PRICE);
    }

    // ------------------------------------------------------------ refundUnshipped (1 WrongState, 2 TooEarly)
    function test_refundUnshipped_afterShipBy_refundsBuyerThroughRouter() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        uint256 before = buyer.balance;
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Refunded(REF, buyer, PRICE);
        vm.prank(stranger); // 누구나
        escrow.refundUnshipped(REF);
        assertEq(buyer.balance, before + PRICE);
        assertEq(address(escrow).balance, 0);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
        (,,,,, uint8 routerStatus,) = router.payments(REF);
        assertEq(routerStatus, router.STATUS_REFUNDED(), "router record refunded too");
    }

    function test_refundUnshipped_boundary() public {
        _funded();
        vm.warp(T0 + 1 days);
        vm.expectRevert(MarketEscrow.TooEarly.selector); // shipBy 와 같은 초는 아직
        escrow.refundUnshipped(REF);
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
    }

    function test_refundUnshipped_wrongStates() public {
        vm.expectRevert(MarketEscrow.WrongState.selector); // 안 열림
        escrow.refundUnshipped(REF);
        _shipped();
        vm.warp(T0 + 10 days);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Shipped (건넸다고 했으면 환불 아님)
        escrow.refundUnshipped(REF);
        vm.prank(buyer);
        escrow.markReceived(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Received
        escrow.refundUnshipped(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Disputed
        escrow.refundUnshipped(REF);
    }

    function test_refundUnshipped_twice_WrongState() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.refundUnshipped(REF);
    }

    function test_refundUnshipped_buyerWalletRejects_TransferFailed_andStateKept() public {
        TestWallet w = new TestWallet(address(0xBEEF));
        registry.mint(address(w));
        vm.prank(address(w));
        router.enroll();
        vm.deal(address(w), PRICE);
        vm.prank(address(w));
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 1 days, 0);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        w.exec(address(router), PRICE, abi.encodeCall(router.pay, (MARKET, REF, keccak256(abi.encode(t)))));
        escrow.open(t);
        w.setRejectEth(true);
        vm.warp(T0 + 1 days + 1);
        vm.expectRevert(MarketEscrow.TransferFailed.selector);
        escrow.refundUnshipped(REF);
        assertEq(_status(REF), escrow.STATUS_FUNDED());
        assertEq(address(escrow).balance, PRICE);
        w.setRejectEth(false);
        escrow.refundUnshipped(REF);
        assertEq(address(w).balance, PRICE);
    }

    /// 환불은 구매자의 한도 사용량도 라우터 규칙대로 되돌린다 (같은 창 안: 되돌림, 창이 지난 뒤: 되돌릴 것 없음).
    function test_refundUnshipped_restoresRouterUsage_sameWindow() public {
        vm.warp(T0 + 1); // 라우터는 한도를 쓴 같은 초의 결제를 되돌리지 않는다 (앞뒤를 가릴 수 없어서)
        MarketEscrow.MarketTerms memory t = _terms(REF, PRICE, uint64(T0 + 100));
        _fund(t);
        (, uint128 used,) = router.usage(buyer, MARKET);
        assertEq(used, PRICE);
        vm.warp(T0 + 101); // T0 은 1일 창(950400..1036800) 안이다
        escrow.refundUnshipped(REF);
        (, used,) = router.usage(buyer, MARKET);
        assertEq(used, 0);
    }

    function test_refundUnshipped_afterWindowPassed_usageNotGoingNegative() public {
        _funded();
        vm.warp(T0 + 1 days + 1); // 창이 지났다
        escrow.refundUnshipped(REF);
        (, uint128 used,) = router.usage(buyer, MARKET);
        assertEq(used, PRICE, "old window usage is stale and not credited");
    }

    /// 구매자가 멈춤을 걸었거나 서비스가 정지돼도 환불은 된다 (라우터 refund 는 그것들을 보지 않는다).
    function test_refundUnshipped_worksWhilePausedOrServiceInactive() public {
        _funded();
        vm.prank(buyer);
        router.setPaused(true);
        vm.prank(owner);
        router.setServiceActive(MARKET, false);
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }
}
