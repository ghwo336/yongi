// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {TestWallet} from "./mocks/TestWallet.sol";

/// refundUnopened: 열지 못한 돈의 출구 (1 WrongState, 2 NotFunded, 3 TooEarly).
contract EscrowUnopenedTest is EscrowBase {
    event Refunded(bytes32 indexed errandRef, address indexed buyer, uint128 amount);

    uint256 internal constant SEVEN = 7 days;

    /// 조건 해시가 어긋나 open 이 영영 안 되는 결제를 만든다.
    function _stuckPayment() internal returns (MarketEscrow.MarketTerms memory t) {
        t = _defaultTerms();
        vm.prank(buyer);
        router.pay{value: t.amount}(MARKET, t.errandRef, keccak256("not the terms hash"));
    }

    function test_refundUnopened_afterSevenDays_toOriginalBuyer() public {
        MarketEscrow.MarketTerms memory t = _stuckPayment();
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(t);
        assertEq(address(escrow).balance, PRICE);
        uint256 before = buyer.balance;
        vm.warp(T0 + SEVEN + 1);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Refunded(REF, buyer, PRICE);
        vm.prank(stranger); // 누구나
        escrow.refundUnopened(REF);
        assertEq(buyer.balance, before + PRICE);
        assertEq(address(escrow).balance, 0);
        (,,,,, uint8 rs,) = router.payments(REF);
        assertEq(rs, router.STATUS_REFUNDED());
        assertEq(_status(REF), 0, "escrow never opened it");
    }

    function test_refundUnopened_boundary() public {
        _stuckPayment();
        vm.warp(T0 + SEVEN); // 7일 딱: 아직
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.refundUnopened(REF);
        vm.warp(T0 + SEVEN - 1);
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.refundUnopened(REF);
        vm.warp(T0 + SEVEN + 1);
        escrow.refundUnopened(REF);
    }

    function test_refundUnopened_restoresBuyerUsage() public {
        // 창을 30일로 해 두면 7일 뒤에도 결제와 같은 창이라 Router 가 사용량을 되돌린다
        vm.prank(buyer);
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 30 days, 0);
        vm.warp(T0 + 1); // 창 길이를 바꾼 초와 결제 초가 같으면 되돌리지 않는다 (Router 규칙)
        _stuckPayment();
        (,,,,,, uint128 usedBefore,) = router.serviceStatus(buyer, MARKET);
        assertEq(usedBefore, PRICE);
        vm.warp(T0 + 1 + SEVEN + 1);
        escrow.refundUnopened(REF);
        (,,,,,, uint128 usedAfter,) = router.serviceStatus(buyer, MARKET);
        assertEq(usedAfter, 0);
    }

    function test_refundUnopened_openedDeal_WrongState() public {
        _funded();
        vm.warp(T0 + SEVEN + 1);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.refundUnopened(REF);
        assertEq(_status(REF), escrow.STATUS_FUNDED());
    }

    function test_refundUnopened_noPayment_NotFunded() public {
        vm.warp(T0 + SEVEN + 1);
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.refundUnopened(keccak256("never paid"));
    }

    function test_refundUnopened_paymentToOtherPayee_NotFunded() public {
        bytes32 other = keccak256("other-service");
        vm.prank(owner);
        router.registerService(other, makeAddr("shop"));
        vm.prank(buyer);
        router.setServiceLimit(other, true, 0, 500_000 ether, 1 days, 0);
        vm.prank(buyer);
        router.pay{value: 1 ether}(other, REF, bytes32(0));
        vm.warp(T0 + SEVEN + 1);
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.refundUnopened(REF);
    }

    function test_refundUnopened_twice_NotFunded_andOpenAfterRefund_NotFunded() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t); // 올바른 조건으로 결제했지만 아무도 열지 않았다
        vm.warp(T0 + SEVEN + 1);
        escrow.refundUnopened(REF);
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.refundUnopened(REF);
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
        assertEq(address(escrow).balance, 0);
    }

    function test_refundUnopened_checkOrder() public {
        // 1 이 2 보다 먼저: 열린 거래는 (7일 전이라도) WrongState
        _funded();
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.refundUnopened(REF);
        // 2 가 3 보다 먼저: 결제 없는 ref 는 시간과 무관하게 NotFunded
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.refundUnopened(keccak256("never paid"));
    }

    function test_refundUnopened_buyerRejectsEth_TransferFailed() public {
        TestWallet w = new TestWallet(makeAddr("signer"));
        registry.mint(address(w));
        vm.prank(address(w));
        router.enroll();
        vm.deal(address(w), PRICE);
        vm.prank(address(w));
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 1 days, 0);
        w.exec(address(router), PRICE, abi.encodeCall(router.pay, (MARKET, REF, bytes32(0))));
        w.setRejectEth(true);
        vm.warp(T0 + SEVEN + 1);
        vm.expectRevert(MarketEscrow.TransferFailed.selector);
        escrow.refundUnopened(REF);
        assertEq(address(escrow).balance, PRICE, "money stays for a later try");
        w.setRejectEth(false);
        escrow.refundUnopened(REF);
        assertEq(address(w).balance, PRICE);
    }

    // 열기가 영영 안 되는 다른 경우: 너무 먼 shipBy
    function test_refundUnopened_farShipBy_moneyNotTrapped() public {
        MarketEscrow.MarketTerms memory t = _terms(REF, PRICE, type(uint64).max);
        _pay(t);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(t);
        vm.warp(T0 + SEVEN + 1);
        uint256 before = buyer.balance;
        escrow.refundUnopened(REF);
        assertEq(buyer.balance, before + PRICE);
    }
}
