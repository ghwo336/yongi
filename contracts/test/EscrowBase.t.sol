// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {RouterBase} from "./Base.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";

/// 에스크로 테스트의 바탕: 프록시 뒤 라우터, 서비스 market 의 payee = 에스크로, 구매자(user)는 market 한도가 켜져 있다.
abstract contract EscrowBase is RouterBase {
    bytes32 internal constant MARKET = keccak256("market");
    bytes32 internal constant REF = keccak256("errand-1");
    bytes32 internal constant LISTING = keccak256("listing-1");
    uint128 internal constant PRICE = 50_000 ether;
    uint256 internal constant T0 = 1_000_000;
    uint256 internal constant DAY = 1 days;
    uint64 internal constant DEADLINE = uint64(T0 + 365 days); // 합의 서명 기한 (시간 시험이 닿지 않는 먼 값)

    MarketEscrow internal escrow;
    address internal operator = makeAddr("operator");
    address internal resolver = makeAddr("resolver");
    address internal seller = makeAddr("seller");
    address internal buyer; // = user (라우터 바탕의 등록된 사용자)

    function setUp() public virtual override {
        super.setUp();
        vm.warp(T0);
        buyer = user;
        escrow = new MarketEscrow(owner, address(router), operator, resolver);
        vm.prank(owner);
        router.registerService(MARKET, address(escrow));
        vm.prank(buyer);
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 1 days, 0);
    }

    function _terms(bytes32 ref, uint128 amount, uint64 shipBy) internal view returns (MarketEscrow.MarketTerms memory) {
        return MarketEscrow.MarketTerms({errandRef: ref, seller: seller, amount: amount, shipBy: shipBy, listingHash: LISTING});
    }

    function _defaultTerms() internal view returns (MarketEscrow.MarketTerms memory) {
        return _terms(REF, PRICE, uint64(T0 + 1 days));
    }

    /// 구매자가 라우터로 결제만 한다 (에스크로는 아직 안 열렸다).
    function _pay(MarketEscrow.MarketTerms memory t) internal {
        vm.prank(buyer);
        router.pay{value: t.amount}(MARKET, t.errandRef, keccak256(abi.encode(t)));
    }

    function _fund(MarketEscrow.MarketTerms memory t) internal {
        _pay(t);
        vm.prank(stranger);
        escrow.open(t);
    }

    /// 기본 조건으로 결제하고 연다.
    function _funded() internal returns (MarketEscrow.MarketTerms memory t) {
        t = _defaultTerms();
        _fund(t);
    }

    function _shipped() internal returns (MarketEscrow.MarketTerms memory t) {
        t = _funded();
        vm.prank(seller);
        escrow.markShipped(REF);
    }

    /// 받음 처리까지 (받은 시각은 지금).
    function _received() internal returns (MarketEscrow.MarketTerms memory t) {
        t = _shipped();
        vm.prank(buyer);
        escrow.markReceived(REF);
    }

    function _disputed() internal returns (MarketEscrow.MarketTerms memory t) {
        t = _received();
        vm.prank(buyer);
        escrow.dispute(REF);
    }

    function _status(bytes32 ref) internal view returns (uint8 s) {
        (,,,,, s) = escrow.deals(ref);
    }

    function _receivedAt(bytes32 ref) internal view returns (uint64 r) {
        (,,,, r,) = escrow.deals(ref);
    }

    function _shippedAt(bytes32 ref) internal view returns (uint64 r) {
        (,,, r,,) = escrow.deals(ref);
    }
}
