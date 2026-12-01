// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {TestWallet} from "./mocks/TestWallet.sol";

/// dispute, resolve, settleByBoth.
contract EscrowDisputeTest is EscrowBase {
    event Disputed(bytes32 indexed errandRef, address indexed by);
    event Resolved(bytes32 indexed errandRef, address indexed by, bool toSeller);
    event Released(bytes32 indexed errandRef, address indexed seller, uint128 amount);
    event Refunded(bytes32 indexed errandRef, address indexed buyer, uint128 amount);
    event Settled(bytes32 indexed errandRef, bool toSeller);

    uint256 internal buyerPk;
    uint256 internal sellerPk;

    /// 서명이 필요한 시험을 위해 구매자와 판매자를 키가 있는 주소로 바꾼다.
    function setUp() public override {
        super.setUp();
        (buyer, buyerPk) = makeAddrAndKey("buyer-key");
        (seller, sellerPk) = makeAddrAndKey("seller-key");
        _enroll(buyer);
        vm.deal(buyer, 1_000_000 ether);
        vm.prank(buyer);
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 1 days, 0);
    }

    function _sign(uint256 pk, bytes32 ref, bool toSeller) internal view returns (bytes memory) {
        return _signDl(pk, ref, toSeller, DEADLINE);
    }

    function _signDl(uint256 pk, bytes32 ref, bool toSeller, uint64 deadline) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, escrow.settleDigest(ref, toSeller, deadline));
        return abi.encodePacked(r, s, v);
    }

    // ------------------------------------------------------------ dispute (1 WrongState, 2 NotParty, 3 TooLate)
    function test_dispute_fromReceived_byBuyer() public {
        _received();
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Disputed(REF, buyer);
        vm.prank(buyer);
        escrow.dispute(REF);
        assertEq(_status(REF), escrow.STATUS_DISPUTED());
        assertEq(address(escrow).balance, PRICE, "money stays locked");
    }

    function test_dispute_fromShipped_byBuyerAndOperator() public {
        _shipped();
        vm.prank(buyer);
        escrow.dispute(REF); // "못 받았어"
        assertEq(_status(REF), escrow.STATUS_DISPUTED());

        bytes32 ref2 = keccak256("errand-2");
        MarketEscrow.MarketTerms memory t = _terms(ref2, PRICE, uint64(T0 + 1 days));
        _fund(t);
        vm.prank(seller);
        escrow.markShipped(ref2);
        vm.prank(operator);
        escrow.dispute(ref2);
        assertEq(_status(ref2), escrow.STATUS_DISPUTED());
    }

    function test_dispute_notBuyerNorOperator_NotParty() public {
        _received();
        vm.prank(seller);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.dispute(REF);
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.dispute(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.dispute(REF);
    }

    function test_dispute_wrongStates() public {
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // 안 열림
        escrow.dispute(REF);
        _funded();
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Funded: 건넸어 전에는 이의 없음 (노쇼는 환불 길)
        escrow.dispute(REF);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Disputed
        escrow.dispute(REF);
    }

    function test_dispute_afterRelease_WrongState() public {
        _received();
        vm.warp(T0 + 3 days);
        escrow.release(REF);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.dispute(REF);
    }

    function test_dispute_receivedWindowBoundary() public {
        _received(); // receivedAt = T0
        vm.warp(T0 + 3 days - 1);
        vm.prank(buyer);
        escrow.dispute(REF); // 3일 1초 전: 된다
        assertEq(_status(REF), escrow.STATUS_DISPUTED());
    }

    function test_dispute_receivedWindowClosed_TooLate() public {
        _received();
        vm.warp(T0 + 3 days); // 3일째 초: 닫힘 (이때부터 release 가 열린다)
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.dispute(REF);
        vm.warp(T0 + 3 days + 1);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.dispute(REF);
    }

    // Shipped 의 이의 기한은 건넨 시각 + 3일 (shipBy 가 아니다)
    function test_dispute_shippedWindow_untilShippedAtPlusThreeDays() public {
        _funded(); // shipBy = T0 + 1 day
        vm.warp(T0 + 10 hours);
        vm.prank(seller);
        escrow.markShipped(REF);
        assertEq(_shippedAt(REF), T0 + 10 hours);
        vm.warp(T0 + 10 hours + 3 days - 1);
        vm.prank(buyer);
        escrow.dispute(REF);
        assertEq(_status(REF), escrow.STATUS_DISPUTED());
    }

    function test_dispute_shippedWindowClosed_TooLate() public {
        _funded();
        vm.warp(T0 + 10 hours);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.warp(T0 + 10 hours + 3 days);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.dispute(REF);
        vm.warp(T0 + 10 hours + 3 days + 1);
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.dispute(REF);
    }

    // 일찍 건네면 shipBy 가 한참 남아 있어도 기한은 건넨 시각부터 센다
    function test_dispute_shippedEarly_windowFromShippedAt_notShipBy() public {
        _shipped(); // shippedAt = T0, shipBy = T0 + 1 day
        vm.warp(T0 + 3 days);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.TooLate.selector); // shipBy + 3일 기준이면 아직 열려 있을 시각
        escrow.dispute(REF);
    }

    /// release 와 dispute 는 같은 초에 둘 다 열리지 않고, 어느 초에도 둘 다 막히지 않는다 (받은 시각 기준).
    function test_release_and_dispute_windowsAreComplementary() public {
        _received();
        uint256 edge = T0 + 3 days;
        vm.warp(edge - 1);
        vm.expectRevert(MarketEscrow.TooEarly.selector);
        escrow.release(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        // 새 거래로 경계 이후 확인
        bytes32 ref2 = keccak256("errand-2");
        MarketEscrow.MarketTerms memory t = _terms(ref2, PRICE, uint64(T0 + 4 days));
        _fund(t);
        vm.prank(seller);
        escrow.markShipped(ref2);
        vm.prank(buyer);
        escrow.markReceived(ref2); // receivedAt = edge - 1
        vm.warp(edge - 1 + 3 days);
        vm.prank(buyer);
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.dispute(ref2);
        escrow.release(ref2);
    }

    function test_dispute_checkOrder() public {
        _received();
        vm.warp(T0 + 3 days + 1);
        vm.prank(stranger); // 3 보다 2 가 먼저
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.dispute(REF);
        escrow.release(REF);
        vm.prank(stranger); // 2 보다 1 이 먼저
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.dispute(REF);
    }

    // ------------------------------------------------------------ resolve (1 NotResolver, 2 WrongState)
    function test_resolve_toSeller() public {
        _disputed();
        uint256 before = seller.balance;
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Resolved(REF, resolver, true);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Released(REF, seller, PRICE);
        vm.prank(resolver);
        escrow.resolve(REF, true);
        assertEq(seller.balance, before + PRICE);
        assertEq(address(escrow).balance, 0);
        assertEq(_status(REF), escrow.STATUS_RELEASED());
    }

    function test_resolve_toBuyer_throughRouterRefund() public {
        _disputed();
        uint256 before = buyer.balance;
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Resolved(REF, resolver, false);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Refunded(REF, buyer, PRICE);
        vm.prank(resolver);
        escrow.resolve(REF, false);
        assertEq(buyer.balance, before + PRICE);
        assertEq(address(escrow).balance, 0);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
        (,,,,, uint8 routerStatus,) = router.payments(REF);
        assertEq(routerStatus, router.STATUS_REFUNDED());
    }

    function test_resolve_notResolver_NotResolver() public {
        _disputed();
        address[5] memory callers = [owner, operator, buyer, seller, stranger];
        for (uint256 i = 0; i < callers.length; i++) {
            vm.prank(callers[i]);
            vm.expectRevert(MarketEscrow.NotResolver.selector);
            escrow.resolve(REF, i % 2 == 0);
        }
        assertEq(_status(REF), escrow.STATUS_DISPUTED());
    }

    function test_resolve_wrongStates() public {
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.WrongState.selector); // 안 열림
        escrow.resolve(REF, true);
        _funded();
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Funded
        escrow.resolve(REF, false);
        vm.prank(seller);
        escrow.markShipped(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Shipped
        escrow.resolve(REF, true);
        vm.prank(buyer);
        escrow.markReceived(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.WrongState.selector); // Received
        escrow.resolve(REF, true);
    }

    function test_resolve_twice_WrongState() public {
        _disputed();
        vm.prank(resolver);
        escrow.resolve(REF, true);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.resolve(REF, false);
    }

    function test_resolve_checkOrder_NotResolverBeforeWrongState() public {
        _funded();
        vm.prank(stranger);
        vm.expectRevert(MarketEscrow.NotResolver.selector);
        escrow.resolve(REF, true);
    }

    function test_resolve_sellerRejects_TransferFailed() public {
        TestWallet w = new TestWallet(address(0xBEEF));
        w.setRejectEth(true);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(w);
        _fund(t);
        vm.prank(operator);
        escrow.markShipped(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.TransferFailed.selector);
        escrow.resolve(REF, true);
        assertEq(_status(REF), escrow.STATUS_DISPUTED());
        // 구매자 쪽 판정은 판매자 지갑과 무관하다
        vm.prank(resolver);
        escrow.resolve(REF, false);
    }

    // ------------------------------------------------------------ settleByBoth
    function test_settle_toSeller_fromEveryOpenState() public {
        bytes32[4] memory refs = [keccak256("s1"), keccak256("s2"), keccak256("s3"), keccak256("s4")];
        for (uint256 i = 0; i < 4; i++) {
            MarketEscrow.MarketTerms memory t = _terms(refs[i], PRICE, uint64(T0 + 1 days));
            _fund(t);
            if (i >= 1) {
                vm.prank(seller);
                escrow.markShipped(refs[i]);
            }
            if (i >= 2) {
                vm.prank(buyer);
                escrow.markReceived(refs[i]);
            }
            if (i >= 3) {
                vm.prank(buyer);
                escrow.dispute(refs[i]);
            }
            uint256 before = seller.balance;
            escrow.settleByBoth(refs[i], true, DEADLINE, _sign(buyerPk, refs[i], true), _sign(sellerPk, refs[i], true));
            assertEq(seller.balance, before + PRICE);
            assertEq(_status(refs[i]), escrow.STATUS_RELEASED());
        }
        assertEq(address(escrow).balance, 0);
    }

    function test_settle_toBuyer() public {
        _funded();
        uint256 before = buyer.balance;
        vm.prank(stranger); // 누구나 제출
        escrow.settleByBoth(REF, false, DEADLINE, _sign(buyerPk, REF, false), _sign(sellerPk, REF, false));
        assertEq(buyer.balance, before + PRICE);
        assertEq(_status(REF), escrow.STATUS_REFUNDED());
        (,,,,, uint8 routerStatus,) = router.payments(REF);
        assertEq(routerStatus, router.STATUS_REFUNDED());
    }

    function test_settle_missingOrWrongSignature_BadSignature() public {
        _funded();
        bytes memory good = _sign(buyerPk, REF, true);
        bytes memory goodS = _sign(sellerPk, REF, true);
        // 판매자 서명 없음
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, good, "");
        // 구매자 서명 없음
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, "", goodS);
        // 서명 자리를 바꿈
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, goodS, good);
        // 구매자가 두 번 서명
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, good, good);
        // 방향이 다른 서명: 합의한 쪽과 다르게 제출할 수 없다
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, false, DEADLINE, good, goodS);
        // 제3자 키의 서명
        (, uint256 otherPk) = makeAddrAndKey("other");
        bytes memory thirdParty = _sign(otherPk, REF, true);
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, good, thirdParty);
        // 다른 거래의 서명
        bytes memory otherDeal = _sign(buyerPk, keccak256("x"), true);
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, otherDeal, goodS);
        assertEq(_status(REF), escrow.STATUS_FUNDED());
        assertEq(address(escrow).balance, PRICE);
    }

    function test_settle_operatorOrResolverCannotSignForParties() public {
        _funded();
        (address op, uint256 opPk) = makeAddrAndKey("op-key");
        vm.prank(owner);
        escrow.setOperator(op);
        bytes memory forged = _sign(opPk, REF, true);
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, forged, forged);
    }

    function test_settle_wrongStates() public {
        vm.expectRevert(MarketEscrow.WrongState.selector); // 안 열림
        escrow.settleByBoth(REF, true, DEADLINE, "", "");
        _funded();
        bytes memory b = _sign(buyerPk, REF, true);
        bytes memory s = _sign(sellerPk, REF, true);
        escrow.settleByBoth(REF, true, DEADLINE, b, s);
        vm.expectRevert(MarketEscrow.WrongState.selector); // 끝난 거래: 같은 서명을 다시 쓸 수 없다
        escrow.settleByBoth(REF, true, DEADLINE, b, s);
        // 환불로 끝난 거래도
        bytes32 ref2 = keccak256("errand-2");
        _fund(_terms(ref2, PRICE, uint64(T0 + 1 days)));
        bytes memory b2 = _sign(buyerPk, ref2, false);
        bytes memory s2 = _sign(sellerPk, ref2, false);
        escrow.settleByBoth(ref2, false, DEADLINE, b2, s2);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.settleByBoth(ref2, false, DEADLINE, b2, s2);
    }

    function test_settle_checkOrder_WrongStateBeforeSignatures() public {
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.settleByBoth(REF, true, DEADLINE, hex"01", hex"02");
    }

    function test_settle_smartWalletBuyer_erc1271() public {
        // 구매자가 스마트 지갑(파우치 모양)이다. 서명은 지갑의 signer 키가 한다.
        (address signer, uint256 signerPk) = makeAddrAndKey("wallet-signer");
        TestWallet w = new TestWallet(signer);
        registry.mint(address(w));
        vm.prank(address(w));
        router.enroll();
        vm.deal(address(w), PRICE);
        vm.prank(address(w));
        router.setServiceLimit(MARKET, true, 0, 500_000 ether, 1 days, 0);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        w.exec(address(router), PRICE, abi.encodeCall(router.pay, (MARKET, REF, keccak256(abi.encode(t)))));
        escrow.open(t);
        escrow.settleByBoth(REF, false, DEADLINE, _sign(signerPk, REF, false), _sign(sellerPk, REF, false));
        assertEq(address(w).balance, PRICE);
    }

    function test_settle_sellerRejects_TransferFailed() public {
        TestWallet w = new TestWallet(sellerPkAddr());
        w.setRejectEth(true);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(w);
        _fund(t);
        bytes memory b = _sign(buyerPk, REF, true);
        bytes memory s = _sign(sellerPk, REF, true);
        vm.expectRevert(MarketEscrow.TransferFailed.selector);
        escrow.settleByBoth(REF, true, DEADLINE, b, s);
        assertEq(_status(REF), escrow.STATUS_FUNDED());
    }

    function sellerPkAddr() internal view returns (address) {
        return vm.addr(sellerPk);
    }

    // ------------------------------------------------------------ settleByBoth 기한과 서명 (1 WrongState, 2 TooLate, 3 구매자 BadSignature, 4 판매자 BadSignature)
    function test_settle_deadlineBoundary() public {
        _funded();
        uint64 dl = uint64(block.timestamp + 100);
        vm.warp(dl); // 기한과 같은 초는 아직 된다
        escrow.settleByBoth(REF, true, dl, _signDl(buyerPk, REF, true, dl), _signDl(sellerPk, REF, true, dl));
        assertEq(_status(REF), escrow.STATUS_RELEASED());
    }

    function test_settle_deadlinePassed_TooLate() public {
        _funded();
        uint64 dl = uint64(block.timestamp + 100);
        bytes memory sb = _signDl(buyerPk, REF, true, dl);
        bytes memory ss = _signDl(sellerPk, REF, true, dl);
        vm.warp(uint256(dl) + 1);
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.settleByBoth(REF, true, dl, sb, ss);
        assertEq(_status(REF), escrow.STATUS_FUNDED());
        assertEq(address(escrow).balance, PRICE);
    }

    function test_settle_checkOrder_WrongState_before_TooLate_before_BadSignature() public {
        // 1 이 2 보다 먼저: 안 열린 거래 + 지난 기한
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.settleByBoth(REF, true, uint64(block.timestamp - 1), "", "");
        _funded();
        // 2 가 3 보다 먼저: 지난 기한 + 엉터리 서명
        vm.expectRevert(MarketEscrow.TooLate.selector);
        escrow.settleByBoth(REF, true, uint64(block.timestamp - 1), hex"01", hex"02");
        // 3 구매자 서명이 4 판매자 서명보다 먼저 (둘 다 틀려도 BadSignature 이므로 구매자만 틀린 경우와 판매자만 틀린 경우를 따로)
        bytes memory sb = _sign(buyerPk, REF, true);
        bytes memory ss = _sign(sellerPk, REF, true);
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, "", ss);
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, DEADLINE, sb, "");
    }

    // 서명은 기한에 묶여 있다: 다른 기한으로 제출할 수 없다
    function test_settle_signatureBoundToDeadline() public {
        _funded();
        uint64 dl1 = uint64(block.timestamp + 100);
        uint64 dl2 = uint64(block.timestamp + 10_000);
        bytes memory sb = _signDl(buyerPk, REF, true, dl1);
        bytes memory ss = _signDl(sellerPk, REF, true, dl1);
        vm.expectRevert(MarketEscrow.BadSignature.selector);
        escrow.settleByBoth(REF, true, dl2, sb, ss);
        escrow.settleByBoth(REF, true, dl1, sb, ss);
    }

    function test_settle_emitsSettledAndPayout() public {
        _funded();
        vm.expectEmit(true, false, false, true, address(escrow));
        emit Settled(REF, false);
        escrow.settleByBoth(REF, false, DEADLINE, _sign(buyerPk, REF, false), _sign(sellerPk, REF, false));
    }

    /// 컨트랙트와 따로, 원시 필드로 EIP-712 다이제스트를 직접 만들어 settleDigest 와 비교한다.
    function test_settleDigest_matchesIndependentEip712() public view {
        bytes32 typehash = keccak256("Settle(bytes32 errandRef,bool toSeller,uint64 deadline)");
        bytes32 domainTypehash = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
        bytes32 domainSeparator = keccak256(
            abi.encode(domainTypehash, keccak256(bytes("MarketEscrow")), keccak256(bytes("1")), block.chainid, address(escrow))
        );
        bool[2] memory dirs = [true, false];
        uint64[3] memory dls = [uint64(0), uint64(1_234_567), type(uint64).max];
        for (uint256 i = 0; i < 2; i++) {
            for (uint256 j = 0; j < 3; j++) {
                bytes32 structHash = keccak256(abi.encode(typehash, REF, dirs[i], dls[j]));
                bytes32 expected = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
                assertEq(escrow.settleDigest(REF, dirs[i], dls[j]), expected);
            }
        }
    }

    function test_settle_domainIsMarketEscrowV1() public view {
        (, string memory name, string memory version,, address verifying,,) = escrow.eip712Domain();
        assertEq(name, "MarketEscrow");
        assertEq(version, "1");
        assertEq(verifying, address(escrow));
        assertEq(escrow.SETTLE_TYPEHASH(), keccak256("Settle(bytes32 errandRef,bool toSeller,uint64 deadline)"));
    }

    function test_settle_smartWalletSeller_erc1271() public {
        (address signer, uint256 signerPk) = makeAddrAndKey("seller-wallet-signer");
        TestWallet w = new TestWallet(signer);
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(w);
        _fund(t);
        uint256 before = address(w).balance;
        escrow.settleByBoth(REF, true, DEADLINE, _sign(buyerPk, REF, true), _sign(signerPk, REF, true));
        assertEq(address(w).balance, before + PRICE);
    }
}
