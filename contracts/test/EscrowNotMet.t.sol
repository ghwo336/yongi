// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {TestWallet} from "./mocks/TestWallet.sol";

/// Y-40 판매자 "못 만났어": reschedule(다시 잡기), cancelBySeller(거래 접기). 돈은 구매자 쪽으로만 간다.
contract EscrowNotMetTest is EscrowBase {
    event Rescheduled(bytes32 indexed errandRef, uint64 oldShipBy, uint64 newShipBy, uint8 count);
    event CancelledBySeller(bytes32 indexed errandRef, address indexed by);
    event Refunded(bytes32 indexed errandRef, address indexed buyer, uint128 amount);

    function _shipBy(bytes32 ref) internal view returns (uint64 s) {
        (,, s,,,) = escrow.deals(ref);
    }

    // ------------------------------------------------------------ reschedule
    function test_reschedule_happy_movesNoMoney() public {
        _funded();
        uint256 escrowBal = address(escrow).balance;
        uint256 sellerBal = seller.balance;
        uint256 opBal = operator.balance;
        uint256 buyerBal = buyer.balance;
        vm.expectEmit(true, false, false, true, address(escrow));
        emit Rescheduled(REF, uint64(T0 + 1 days), uint64(T0 + 3 days), 1);
        vm.prank(operator);
        escrow.reschedule(REF, uint64(T0 + 3 days));
        assertEq(_shipBy(REF), T0 + 3 days);
        assertEq(escrow.rescheduleCount(REF), 1);
        assertEq(_status(REF), escrow.STATUS_FUNDED());
        assertEq(address(escrow).balance, escrowBal);
        assertEq(seller.balance, sellerBal);
        assertEq(operator.balance, opBal);
        assertEq(buyer.balance, buyerBal);
    }

    function test_reschedule_notOperator_NotParty() public {
        _funded();
        address[4] memory who = [seller, buyer, stranger, resolver];
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(who[i]);
            vm.expectRevert(MarketEscrow.NotParty.selector);
            escrow.reschedule(REF, uint64(T0 + 3 days));
        }
        vm.prank(owner);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.reschedule(REF, uint64(T0 + 3 days));
    }

    function test_reschedule_wrongState() public {
        // 열리지 않음
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.reschedule(REF, uint64(T0 + 3 days));
        // 건넴, 환불
        _shipped();
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.reschedule(REF, uint64(T0 + 3 days));
    }

    function test_reschedule_afterRefund_WrongState() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.reschedule(REF, uint64(T0 + 3 days));
    }

    function test_reschedule_newShipByNotLater_BadTerms() public {
        _funded();
        vm.startPrank(operator);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.reschedule(REF, uint64(T0 + 1 days)); // 같음
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.reschedule(REF, uint64(T0 + 1 days - 1)); // 앞
        escrow.reschedule(REF, uint64(T0 + 1 days + 1)); // 바로 뒤는 된다
        vm.stopPrank();
    }

    function test_reschedule_over30Days_BadTerms_boundaryOk() public {
        _funded();
        vm.startPrank(operator);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.reschedule(REF, uint64(T0 + 30 days + 1));
        escrow.reschedule(REF, uint64(T0 + 30 days));
        vm.stopPrank();
        assertEq(_shipBy(REF), T0 + 30 days);
    }

    function test_reschedule_countLimit() public {
        _funded();
        vm.startPrank(operator);
        escrow.reschedule(REF, uint64(T0 + 2 days));
        escrow.reschedule(REF, uint64(T0 + 3 days));
        assertEq(escrow.rescheduleCount(REF), escrow.MAX_RESCHEDULES());
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.reschedule(REF, uint64(T0 + 4 days));
        vm.stopPrank();
        assertEq(_shipBy(REF), T0 + 3 days);
    }

    function test_reschedule_countIsPerDeal() public {
        _funded();
        MarketEscrow.MarketTerms memory t2 = _terms(keccak256("errand-2"), PRICE, uint64(T0 + 1 days));
        _fund(t2);
        vm.startPrank(operator);
        escrow.reschedule(REF, uint64(T0 + 2 days));
        escrow.reschedule(REF, uint64(T0 + 3 days));
        escrow.reschedule(t2.errandRef, uint64(T0 + 2 days));
        vm.stopPrank();
        assertEq(escrow.rescheduleCount(t2.errandRef), 1);
    }

    /// 기한이 지났어도 아직 Funded 면 미룰 수 있다. 새 기한은 지금보다 뒤여야 한다.
    function test_reschedule_afterShipBy_stillFunded_ok_ifNewShipByInFuture() public {
        _funded();
        vm.warp(T0 + 2 days);
        vm.startPrank(operator);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.reschedule(REF, uint64(T0 + 2 days)); // 지금과 같음 = 바로 환불 가능
        escrow.reschedule(REF, uint64(T0 + 2 days + 1));
        vm.stopPrank();
        // 미룬 뒤에는 새 기한까지 누구도 환불시킬 수 없다
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.refundUnshipped(REF);
    }

    /// 기한이 지난 지 48시간까지만 미룰 수 있다 (경계 포함). 그 뒤에는 되살리지 못한다.
    function test_reschedule_lateLimit_48hAfterShipBy() public {
        _funded(); // shipBy = T0 + 1 day
        vm.warp(T0 + 1 days + 48 hours);
        vm.prank(operator);
        escrow.reschedule(REF, uint64(T0 + 5 days));
        assertEq(_shipBy(REF), T0 + 5 days);
    }

    function test_reschedule_lateLimit_tooLate_BadTerms_refundStillOpen() public {
        _funded();
        vm.warp(T0 + 1 days + 48 hours + 1);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.reschedule(REF, uint64(T0 + 5 days));
        escrow.refundUnshipped(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }

    /// 경주: 기한이 지난 뒤 누가 먼저 환불하면 reschedule 은 WrongState, 돈은 구매자에게 돌아가 있다.
    function test_reschedule_raceWithRefundUnshipped_refundWins() public {
        _funded();
        uint256 buyerBefore = buyer.balance;
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.reschedule(REF, uint64(T0 + 5 days));
        assertEq(buyer.balance, buyerBefore + PRICE);
    }

    function test_reschedule_extendsDeadlineForMarkShipped_andBlocksRefund() public {
        _funded();
        vm.prank(operator);
        escrow.reschedule(REF, uint64(T0 + 3 days));
        vm.warp(T0 + 2 days);
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.refundUnshipped(REF);
        vm.prank(seller);
        escrow.markShipped(REF);
        assertEq(_status(REF), escrow.STATUS_SHIPPED());
    }

    function test_reschedule_thenDeadlineAgain_refundable() public {
        _funded();
        vm.prank(operator);
        escrow.reschedule(REF, uint64(T0 + 3 days));
        vm.warp(T0 + 3 days + 1);
        escrow.refundUnshipped(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }

    // ------------------------------------------------------------ cancelBySeller
    function test_cancelBySeller_bySeller_refundsBuyerInFull() public {
        _funded();
        uint256 buyerBal = buyer.balance;
        uint256 sellerBal = seller.balance;
        uint256 opBal = operator.balance;
        vm.expectEmit(true, true, false, true, address(escrow));
        emit CancelledBySeller(REF, seller);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Refunded(REF, buyer, PRICE);
        vm.prank(seller);
        escrow.cancelBySeller(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
        assertEq(buyer.balance, buyerBal + PRICE);
        assertEq(seller.balance, sellerBal);
        assertEq(operator.balance, opBal);
        assertEq(address(escrow).balance, 0);
    }

    function test_cancelBySeller_byOperator_refundsBuyer_notOperator() public {
        _funded();
        uint256 buyerBal = buyer.balance;
        uint256 opBal = operator.balance;
        vm.prank(operator);
        escrow.cancelBySeller(REF);
        assertEq(buyer.balance, buyerBal + PRICE);
        assertEq(operator.balance, opBal);
        assertEq(seller.balance, 0);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }

    function test_cancelBySeller_beforeAndAfterShipBy_ok() public {
        _funded();
        vm.warp(T0 + 1 days + 5);
        vm.prank(seller);
        escrow.cancelBySeller(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }

    function test_cancelBySeller_afterReschedule_ok() public {
        _funded();
        vm.prank(operator);
        escrow.reschedule(REF, uint64(T0 + 3 days));
        vm.prank(seller);
        escrow.cancelBySeller(REF);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
    }

    function test_cancelBySeller_notParty() public {
        _funded();
        address[4] memory who = [buyer, stranger, resolver, owner];
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(who[i]);
            vm.expectRevert(MarketEscrow.NotParty.selector);
            escrow.cancelBySeller(REF);
        }
        assertEq(_status(REF), escrow.STATUS_FUNDED());
    }

    function test_cancelBySeller_wrongState() public {
        // 열리지 않음
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.cancelBySeller(REF);
        // 건넴 이후
        _shipped();
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.cancelBySeller(REF);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.cancelBySeller(REF);
    }

    function test_cancelBySeller_twice_WrongState() public {
        _funded();
        vm.prank(seller);
        escrow.cancelBySeller(REF);
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.cancelBySeller(REF);
    }

    function test_cancelBySeller_afterReceived_andDisputed_WrongState() public {
        _received();
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.cancelBySeller(REF);
    }

    function test_cancelBySeller_sellerContractReenters_blocked() public {
        TestWallet w = new TestWallet(address(0xBEEF));
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(w);
        _fund(t);
        w.arm(address(escrow), abi.encodeCall(escrow.cancelBySeller, (REF)), true);
        uint256 buyerBal = buyer.balance;
        vm.prank(address(w));
        escrow.cancelBySeller(REF);
        // 판매자 지갑은 돈을 받지 못했고 구매자만 받았다
        assertEq(address(w).balance, 0);
        assertEq(buyer.balance, buyerBal + PRICE);
    }
}
