// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {ErrandRouter} from "../src/ErrandRouter.sol";

/// ErrandRouter 가 에스크로를 payee 로 두고 결제하고, 에스크로가 Router.refund 로 돌려주는 길 전체.
contract EscrowIntegrationTest is EscrowBase {
    event ErrandPaid(
        bytes32 indexed errandRef,
        address indexed payer,
        bytes32 indexed serviceId,
        address payee,
        uint256 amount,
        bytes32 quoteHash
    );
    event ErrandRefunded(bytes32 indexed errandRef, address indexed payer, uint256 amount);

    function test_routerPaysEscrowAsPayee_quoteHashIsTermsHash() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        bytes32 expected = keccak256(abi.encode(t));
        vm.expectEmit(true, true, true, true, address(router));
        emit ErrandPaid(REF, buyer, MARKET, address(escrow), PRICE, expected);
        _pay(t);
        (address payer, bytes32 sid, address payee, uint128 amount,, uint8 status, bytes32 quoteHash) =
            router.payments(REF);
        assertEq(payer, buyer);
        assertEq(sid, MARKET);
        assertEq(payee, address(escrow));
        assertEq(amount, PRICE);
        assertEq(status, router.STATUS_PAID());
        assertEq(quoteHash, expected);
        assertEq(address(router).balance, 0, "router keeps nothing");
        assertEq(address(escrow).balance, PRICE);
        escrow.open(t);
    }

    function test_happyPath_buyerReceives_sellerPaidAfterThreeDays() public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        uint256 buyerStart = buyer.balance;
        _fund(t);
        assertEq(buyer.balance, buyerStart - PRICE);
        vm.warp(T0 + 100);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.warp(T0 + 200);
        vm.prank(buyer);
        escrow.markReceived(REF);
        vm.warp(T0 + 200 + 3 days);
        escrow.release(REF);
        assertEq(seller.balance, PRICE);
        assertEq(buyer.balance, buyerStart - PRICE);
        assertEq(address(escrow).balance, 0);
        assertEq(address(router).balance, 0);
        (,,,,, uint8 routerStatus,) = router.payments(REF);
        assertEq(routerStatus, router.STATUS_PAID(), "router record stays Paid (the money did go to the payee)");
    }

    function test_noShow_escrowRefundsThroughRouter() public {
        uint256 buyerStart = buyer.balance;
        _funded();
        vm.warp(T0 + 1 days + 1);
        vm.expectEmit(true, true, false, true, address(router));
        emit ErrandRefunded(REF, buyer, PRICE);
        escrow.refundUnshipped(REF);
        assertEq(buyer.balance, buyerStart);
        assertEq(address(escrow).balance, 0);
        (,,,,, uint8 routerStatus,) = router.payments(REF);
        assertEq(routerStatus, router.STATUS_REFUNDED());
        // 같은 심부름 키로 다시 결제할 수 없다 (라우터 규칙)
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ErrandExists.selector, REF));
        router.pay{value: PRICE}(MARKET, REF, keccak256(abi.encode(t)));
    }

    function test_disputeToBuyer_refundsViaRouter_usageCredited() public {
        vm.warp(T0 + 1);
        _received();
        (, uint128 used,) = router.usage(buyer, MARKET);
        assertEq(used, PRICE);
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.prank(resolver);
        escrow.resolve(REF, false);
        (, used,) = router.usage(buyer, MARKET);
        assertEq(used, 0, "router gave the usage back");
        (,,,,, uint8 routerStatus,) = router.payments(REF);
        assertEq(routerStatus, router.STATUS_REFUNDED());
    }

    function test_routerLimits_stillApplyToMarketPayments() public {
        // 한도 검사는 라우터 몫이다: 건당 한도를 넘는 결제는 에스크로에 닿지도 못한다
        vm.prank(buyer);
        router.setServiceLimit(MARKET, true, 1000 ether, 500_000 ether, 1 days, 0);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ExceededServicePerTx.selector, 1000 ether, uint256(PRICE)));
        router.pay{value: PRICE}(MARKET, REF, keccak256(abi.encode(t)));
        assertEq(address(escrow).balance, 0);
    }

    function test_serviceInactive_blocksNewPayments_butNotRefunds() public {
        _funded();
        vm.prank(owner);
        router.setServiceActive(MARKET, false);
        MarketEscrow.MarketTerms memory t2 = _terms(keccak256("errand-2"), PRICE, uint64(T0 + 1 days));
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ErrandRouter.ServiceInactive.selector, MARKET));
        router.pay{value: PRICE}(MARKET, t2.errandRef, keccak256(abi.encode(t2)));
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        assertEq(address(escrow).balance, 0);
    }

    /// 에스크로 말고는 라우터 refund 를 부를 수 없다 (payee 만). 에스크로 밖으로 나가는 환불 길은 에스크로 함수뿐이다.
    function test_onlyEscrowFunctionsCanTriggerRouterRefund() public {
        _funded();
        vm.prank(buyer);
        vm.expectRevert(ErrandRouter.NotPayee.selector);
        router.refund{value: PRICE}(REF);
        vm.deal(operator, PRICE);
        vm.prank(operator);
        vm.expectRevert(ErrandRouter.NotPayee.selector);
        router.refund{value: PRICE}(REF);
    }

    function test_manyDeals_independent() public {
        for (uint256 i = 0; i < 5; i++) {
            bytes32 ref = bytes32(i + 1);
            MarketEscrow.MarketTerms memory t = _terms(ref, uint128((i + 1) * 100 ether), uint64(T0 + 1 days));
            _fund(t);
        }
        assertEq(address(escrow).balance, 1500 ether);
        vm.prank(seller);
        escrow.markShipped(bytes32(uint256(2)));
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(bytes32(uint256(1)));
        assertEq(address(escrow).balance, 1400 ether);
        assertEq(_status(bytes32(uint256(2))), escrow.STATUS_SHIPPED());
        assertEq(_status(bytes32(uint256(3))), escrow.STATUS_FUNDED());
    }
}
