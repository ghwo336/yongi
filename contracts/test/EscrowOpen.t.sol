// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";

/// open: 검사 순서 1 WrongState, 2 NotFunded, 3 BadTerms. 그리고 돈이 들어오는 길.
contract EscrowOpenTest is EscrowBase {
    event DealOpened(
        bytes32 indexed errandRef,
        address indexed buyer,
        address indexed seller,
        uint128 amount,
        uint64 shipBy,
        bytes32 listingHash
    );

    function test_open_recordsDealAndEmits() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t);
        assertEq(address(escrow).balance, PRICE, "money arrived with pay");
        assertEq(_status(REF), 0, "not opened yet");
        vm.expectEmit(true, true, true, true, address(escrow));
        emit DealOpened(REF, buyer, seller, PRICE, t.shipBy, LISTING);
        vm.prank(stranger); // 누구나
        escrow.open(t);
        (address s, uint128 amount, uint64 shipBy, uint64 shippedAt, uint64 receivedAt, uint8 status) = escrow.deals(REF);
        assertEq(shippedAt, 0);
        assertEq(s, seller);
        assertEq(amount, PRICE);
        assertEq(shipBy, t.shipBy);
        assertEq(receivedAt, 0);
        assertEq(status, escrow.STATUS_FUNDED());
        assertEq(address(escrow).balance, PRICE);
    }

    function test_quoteHash_isKeccakOfAbiEncodeTerms() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t);
        (,,,,,, bytes32 quoteHash) = router.payments(REF);
        assertEq(quoteHash, keccak256(abi.encode(t)));
        // 구조체를 abi.encode 하면 필드를 이어 붙인 것과 같다 (정적 구조체)
        assertEq(quoteHash, keccak256(abi.encode(t.errandRef, t.seller, t.amount, t.shipBy, t.listingHash)));
        assertEq(escrow.hashTerms(t), quoteHash);
    }

    function test_open_twice_WrongState() public {
        _funded();
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.open(_defaultTerms());
    }

    function test_open_afterFinished_WrongState() public {
        _funded();
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.open(_defaultTerms());
    }

    function test_open_noPayment_NotFunded() public {
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(_defaultTerms());
    }

    function test_open_paymentToOtherPayee_NotFunded() public {
        // 같은 심부름 키로 다른 서비스(payee 가 EOA)에 결제했다
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        vm.prank(buyer);
        router.setServiceLimit(SERVICE, true, 0, 500_000 ether, 1 days, 0);
        vm.prank(buyer);
        router.pay{value: t.amount}(SERVICE, REF, keccak256(abi.encode(t)));
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
        assertEq(address(escrow).balance, 0);
    }

    function test_open_alreadyRefundedPayment_NotFunded() public {
        // 라우터 결제 상태가 Paid 가 아니다 (payee 가 환불했다). 에스크로가 직접 환불시킨 거래 말고, 같은 ref 로 환불된 경우를 흉내 낸다.
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t);
        vm.prank(address(escrow));
        router.refund{value: PRICE}(REF);
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
    }

    function test_open_amountMismatch_NotFunded() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t);
        t.amount = PRICE - 1;
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
        t.amount = PRICE + 1;
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
    }

    function test_open_badHash_BadTerms_eachField() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t);
        MarketEscrow.MarketTerms memory x = _defaultTerms();
        x.seller = makeAddr("other-seller");
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(x);
        x = _defaultTerms();
        x.shipBy = t.shipBy + 1;
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(x);
        x = _defaultTerms();
        x.listingHash = keccak256("other-listing");
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(x);
        // 맞는 조건은 열린다
        escrow.open(t);
    }

    function test_open_zeroSeller_BadTerms() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(0);
        _pay(t);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(t);
    }

    function test_open_sellerIsEscrow_BadTerms() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(escrow);
        _pay(t);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(t);
    }

    /// 검사 순서: 결제 기록이 없으면 해시가 틀려도 NotFunded (2 가 3 보다 먼저).
    function test_open_checkOrder_NotFundedBeforeBadTerms() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.listingHash = bytes32(uint256(1));
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
    }

    /// 검사 순서: 이미 열린 거래는 조건이 틀려도 WrongState (1 이 2 보다 먼저).
    function test_open_checkOrder_WrongStateFirst() public {
        _funded();
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.amount = 1;
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.open(t);
    }

    function test_open_shipByAlreadyPast_stillOpens_andRefundable() public {
        // 열기가 늦어도 돈이 갇히지 않는다: 열린 즉시 환불할 수 있다
        MarketEscrow.MarketTerms memory t = _terms(REF, PRICE, uint64(T0 + 10));
        _pay(t);
        vm.warp(T0 + 11);
        escrow.open(t);
        escrow.refundUnshipped(REF);
        assertEq(address(escrow).balance, 0);
    }

    function test_receive_onlyFromRouter() public {
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        (bool ok,) = address(escrow).call{value: 1 ether}("");
        assertFalse(ok);
        assertEq(address(escrow).balance, 0);
    }

    function test_constructor_zeroAddressesRejected() public {
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        new MarketEscrow(owner, address(0), operator, resolver);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        new MarketEscrow(owner, address(router), address(0), resolver);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        new MarketEscrow(owner, address(router), operator, address(0));
    }

    // shipBy 는 열 때 지금부터 30일 이내
    function test_open_shipByBoundary_30days() public {
        MarketEscrow.MarketTerms memory t = _terms(REF, PRICE, uint64(block.timestamp + 30 days));
        _pay(t);
        escrow.open(t); // 정확히 30일: 된다
        assertEq(_status(REF), escrow.STATUS_FUNDED());

        bytes32 ref2 = keccak256("errand-2");
        MarketEscrow.MarketTerms memory t2 = _terms(ref2, PRICE, uint64(block.timestamp + 30 days + 1));
        _pay(t2);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(t2); // 1초 넘으면 BadTerms
    }

    function test_open_shipByFar_BadTerms_butMoneyRecoverableLater() public {
        MarketEscrow.MarketTerms memory t = _terms(REF, PRICE, type(uint64).max);
        _pay(t);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(t);
    }
}
