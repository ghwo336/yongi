// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";

/// 금액과 시간 경계 fuzz.
contract EscrowFuzzTest is EscrowBase {
    uint64 internal constant WIN = 3 days;

    function _tryRelease(bytes32 ref) internal returns (bool ok) {
        try escrow.release(ref) {
            ok = true;
        } catch {}
    }

    function _tryDispute(bytes32 ref) internal returns (bool ok) {
        vm.prank(buyer);
        try escrow.dispute(ref) {
            ok = true;
        } catch {}
    }

    // ------------------------------------------------------------ 금액
    function testFuzz_amount_releasePath(uint128 amount) public {
        amount = uint128(bound(amount, 1, 500_000 ether));
        MarketEscrow.MarketTerms memory t = _terms(REF, amount, uint64(T0 + 1 days));
        _fund(t);
        assertEq(address(escrow).balance, amount);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.prank(buyer);
        escrow.markReceived(REF);
        vm.warp(T0 + 3 days);
        uint256 before = seller.balance;
        escrow.release(REF);
        assertEq(seller.balance, before + amount);
        assertEq(address(escrow).balance, 0);
    }

    function testFuzz_amount_refundPath(uint128 amount) public {
        amount = uint128(bound(amount, 1, 500_000 ether));
        _fund(_terms(REF, amount, uint64(T0 + 1 days)));
        vm.warp(T0 + 1 days + 1);
        uint256 before = buyer.balance;
        escrow.refundUnshipped(REF);
        assertEq(buyer.balance, before + amount);
        assertEq(address(escrow).balance, 0);
    }

    function testFuzz_amount_mismatchIsNotFunded(uint128 amount, uint128 claimed) public {
        amount = uint128(bound(amount, 1, 500_000 ether));
        vm.assume(claimed != amount);
        MarketEscrow.MarketTerms memory t = _terms(REF, amount, uint64(T0 + 1 days));
        _pay(t);
        t.amount = claimed;
        vm.expectRevert(MarketEscrow.NotFunded.selector);
        escrow.open(t);
    }

    /// 판정은 금액을 바꾸지 못한다: 어느 쪽이든 정확히 묶인 금액이 나간다.
    function testFuzz_resolve_exactAmountEitherDirection(uint128 amount, bool toSeller) public {
        amount = uint128(bound(amount, 1, 500_000 ether));
        _fund(_terms(REF, amount, uint64(T0 + 1 days)));
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        uint256 sellerBefore = seller.balance;
        uint256 buyerBefore = buyer.balance;
        vm.prank(resolver);
        escrow.resolve(REF, toSeller);
        assertEq(seller.balance, sellerBefore + (toSeller ? amount : 0));
        assertEq(buyer.balance, buyerBefore + (toSeller ? 0 : amount));
        assertEq(address(escrow).balance, 0);
    }

    /// 조건의 어느 칸이든 하나라도 다르면 열리지 않는다.
    function testFuzz_open_anyFieldChangedIsBadTerms(address s2, uint64 shipBy2, bytes32 listing2) public {
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        _pay(t);
        vm.assume(s2 != t.seller || shipBy2 != t.shipBy || listing2 != t.listingHash);
        vm.assume(s2 != address(0) && s2 != address(escrow));
        MarketEscrow.MarketTerms memory x = _terms(REF, PRICE, shipBy2);
        x.seller = s2;
        x.listingHash = listing2;
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.open(x);
    }

    // ------------------------------------------------------------ shipBy 경계
    /// shipBy 이전(같은 초 포함)에는 건넸어만, 이후에는 환불만 된다. 둘이 동시에 열리는 초는 없다.
    function testFuzz_shipByEdge(uint64 offset, uint64 at) public {
        offset = uint64(bound(offset, 1, 30 days));
        at = uint64(bound(at, 0, 60 days));
        _fund(_terms(REF, PRICE, uint64(T0 + offset)));
        vm.warp(T0 + at);
        bool shipOk;
        vm.prank(seller);
        try escrow.markShipped(REF) {
            shipOk = true;
        } catch {}
        if (shipOk) {
            assertLe(T0 + at, T0 + offset, "shipped only up to shipBy");
            vm.expectRevert(MarketEscrow.WrongState.selector);
            escrow.refundUnshipped(REF);
        } else {
            assertGt(T0 + at, T0 + offset, "shipping refused only after shipBy");
            escrow.refundUnshipped(REF);
            assertEq(_status(REF), escrow.STATUS_REFUNDED());
        }
    }

    // ------------------------------------------------------------ 받은 시각 + 3일 경계
    /// 받은 뒤 3일 안(경계 앞)에는 이의만, 그 뒤에는 release 만. 어느 초에도 둘 다 되거나 둘 다 안 되는 일이 없다.
    function testFuzz_receivedWindowEdge(uint64 recvDelay, uint64 after_) public {
        recvDelay = uint64(bound(recvDelay, 0, 1 days)); // 건넨 뒤 받음까지
        after_ = uint64(bound(after_, 0, 10 days)); // 받은 뒤 지난 시간
        _fund(_terms(REF, PRICE, uint64(T0 + 1 days)));
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.warp(T0 + recvDelay);
        vm.prank(buyer);
        escrow.markReceived(REF);
        uint256 receivedAt = _receivedAt(REF);
        assertEq(receivedAt, T0 + recvDelay);
        vm.warp(receivedAt + after_);
        uint256 snap = vm.snapshotState();
        bool canRelease = _tryRelease(REF);
        vm.revertToState(snap);
        bool canDispute = _tryDispute(REF);
        assertTrue(canRelease != canDispute, "exactly one of release and dispute is open");
        assertEq(canRelease, after_ >= WIN, "release opens at receivedAt + 3 days");
        assertEq(canDispute, after_ < WIN, "dispute closes at receivedAt + 3 days");
    }

    /// 건넨 상태에서의 이의는 건넨 시각 + 3일 전까지.
    function testFuzz_shippedDisputeEdge(uint64 offset, uint64 at) public {
        offset = uint64(bound(offset, 1, 10 days));
        at = uint64(bound(at, 0, 20 days));
        _fund(_terms(REF, PRICE, uint64(T0 + offset)));
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.warp(T0 + at);
        assertEq(_tryDispute(REF), T0 + at < T0 + WIN); // 건넨 시각은 T0
    }

    /// 이의가 열려 있는 한 풀리지 않는다: Disputed 는 시간이 지나도 release 가 안 된다.
    function testFuzz_disputedNeverReleasedByTime(uint64 later) public {
        _received();
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.warp(T0 + bound(later, 0, 3650 days));
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.release(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.refundUnshipped(REF);
        assertEq(address(escrow).balance, PRICE);
    }

    /// 건넸어 뒤에는 시간이 아무리 지나도 판매자 몰래 환불되지 않는다 (환불은 Funded 만).
    function testFuzz_shippedNeverRefundedByTime(uint64 later) public {
        _shipped();
        vm.warp(T0 + bound(later, 0, 3650 days));
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.refundUnshipped(REF);
    }

    // ------------------------------------------------------------ 합의 서명
    function _sign(uint256 pk, bool toSeller) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, escrow.settleDigest(REF, toSeller, DEADLINE));
        return abi.encodePacked(r, s, v);
    }

    function testFuzz_settle_directionBound(bool toSeller, bool submitOpposite) public {
        (address b, uint256 bPk) = makeAddrAndKey("fz-buyer");
        (address sl, uint256 sPk) = makeAddrAndKey("fz-seller");
        _enroll(b);
        vm.deal(b, 1_000_000 ether);
        vm.prank(b);
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 1 days, 0);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = sl;
        vm.prank(b);
        router.pay{value: t.amount}(MARKET, REF, keccak256(abi.encode(t)));
        escrow.open(t);
        bytes memory sb = _sign(bPk, toSeller);
        bytes memory ss = _sign(sPk, toSeller);
        if (submitOpposite) {
            vm.expectRevert(MarketEscrow.BadSignature.selector);
            escrow.settleByBoth(REF, !toSeller, DEADLINE, sb, ss);
        } else {
            uint256 sellerBefore = sl.balance;
            uint256 buyerBefore = b.balance;
            escrow.settleByBoth(REF, toSeller, DEADLINE, sb, ss);
            assertEq(sl.balance, sellerBefore + (toSeller ? PRICE : 0));
            assertEq(b.balance, buyerBefore + (toSeller ? 0 : PRICE));
        }
    }
}
