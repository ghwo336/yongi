// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EscrowBase} from "./EscrowBase.t.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {TestWallet} from "./mocks/TestWallet.sol";

/// 소유자 함수(열쇠 갈아 끼우기), 소유자 한계, 재진입.
contract EscrowAdminTest is EscrowBase {
    // ------------------------------------------------------------ 소유자
    function test_setOperator_setResolver_onlyOwner() public {
        address n = makeAddr("new");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        escrow.setOperator(n);
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, operator));
        escrow.setOperator(n);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, resolver));
        escrow.setResolver(n);
        vm.startPrank(owner);
        escrow.setOperator(n);
        escrow.setResolver(n);
        vm.stopPrank();
        assertEq(escrow.operator(), n);
        assertEq(escrow.resolver(), n);
    }

    function test_setOperator_setResolver_zeroRejected() public {
        vm.startPrank(owner);
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.setOperator(address(0));
        vm.expectRevert(MarketEscrow.BadTerms.selector);
        escrow.setResolver(address(0));
        vm.stopPrank();
    }

    function test_rotatedKeys_oldOperatorAndResolverLoseAccess() public {
        _shipped();
        address n = makeAddr("new");
        vm.startPrank(owner);
        escrow.setOperator(n);
        escrow.setResolver(n);
        vm.stopPrank();
        vm.prank(operator);
        vm.expectRevert(MarketEscrow.NotParty.selector);
        escrow.markReceived(REF);
        vm.prank(n);
        escrow.markReceived(REF);
        vm.prank(n);
        escrow.dispute(REF);
        vm.prank(resolver);
        vm.expectRevert(MarketEscrow.NotResolver.selector);
        escrow.resolve(REF, true);
    }

    function test_ownership_twoStep_andRenounceBlocked() public {
        address n = makeAddr("n");
        vm.prank(owner);
        escrow.transferOwnership(n);
        assertEq(escrow.owner(), owner);
        vm.prank(n);
        escrow.acceptOwnership();
        assertEq(escrow.owner(), n);
        vm.prank(n);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        escrow.renounceOwnership();
    }

    /// 소유자는 돈에 닿지 못한다: 소유자가 할 수 있는 어떤 호출도 판정이나 상태 이동을 대신하지 못한다.
    function test_owner_cannotMoveMoneyOrDecide() public {
        _disputed();
        vm.startPrank(owner);
        vm.expectRevert(MarketEscrow.NotResolver.selector);
        escrow.resolve(REF, true);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.release(REF);
        vm.expectRevert(MarketEscrow.WrongState.selector);
        escrow.refundUnshipped(REF);
        vm.stopPrank();
        assertEq(address(escrow).balance, PRICE);
        assertEq(owner.balance, 0);
    }

    // ------------------------------------------------------------ 재진입 (악성 판매자 지갑, 악성 구매자 지갑)
    function _evilSeller() internal returns (TestWallet w, MarketEscrow.MarketTerms memory t) {
        w = new TestWallet(address(0xBEEF));
        t = _defaultTerms();
        t.seller = address(w);
        _fund(t);
        vm.prank(operator);
        escrow.markShipped(REF);
        vm.prank(operator);
        escrow.markReceived(REF);
    }

    function test_reentrancy_sellerReentersRelease_blocked() public {
        (TestWallet w,) = _evilSeller();
        w.arm(address(escrow), abi.encodeCall(escrow.release, (REF)), true);
        vm.warp(T0 + 3 days);
        escrow.release(REF);
        assertTrue(w.hookRan());
        assertFalse(w.hookOk(), "reentry blocked");
        assertEq(w.hookError(), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        assertEq(address(w).balance, PRICE, "paid exactly once");
        assertEq(address(escrow).balance, 0);
    }

    function test_reentrancy_sellerReentersOtherFunctions_blocked() public {
        bytes[5] memory calls = [
            abi.encodeCall(escrow.refundUnshipped, (REF)),
            abi.encodeCall(escrow.resolve, (REF, true)),
            abi.encodeCall(escrow.settleByBoth, (REF, true, DEADLINE, bytes(""), bytes(""))),
            abi.encodeCall(escrow.dispute, (REF)),
            abi.encodeCall(escrow.markReceived, (REF))
        ];
        for (uint256 i = 0; i < calls.length; i++) {
            bytes32 ref = bytes32(uint256(100 + i));
            TestWallet w = new TestWallet(address(0xBEEF));
            MarketEscrow.MarketTerms memory t = _terms(ref, PRICE, uint64(block.timestamp + 1 days));
            t.seller = address(w);
            _fund(t);
            vm.prank(operator);
            escrow.markShipped(ref);
            vm.prank(operator);
            escrow.markReceived(ref);
            // 호출 데이터는 REF 를 가리키지만 이 거래의 ref 로 바꿔 넣는다
            bytes memory data = calls[i];
            assembly {
                mstore(add(data, 36), ref)
            }
            w.arm(address(escrow), data, true);
            vm.warp(block.timestamp + 3 days);
            escrow.release(ref);
            assertTrue(w.hookRan(), "hook ran");
            assertFalse(w.hookOk(), "no reentry success");
            assertEq(address(w).balance, PRICE, "paid once");
            assertEq(_status(ref), escrow.STATUS_RELEASED());
        }
        assertEq(address(escrow).balance, 0);
    }

    function test_reentrancy_sellerReentersResolve() public {
        TestWallet w = new TestWallet(address(0xBEEF));
        MarketEscrow.MarketTerms memory t = _defaultTerms();
        t.seller = address(w);
        _fund(t);
        vm.prank(operator);
        escrow.markShipped(REF);
        vm.prank(buyer);
        escrow.dispute(REF);
        w.arm(address(escrow), abi.encodeCall(escrow.resolve, (REF, true)), true);
        vm.prank(resolver);
        escrow.resolve(REF, true);
        assertFalse(w.hookOk());
        assertEq(address(w).balance, PRICE);
    }

    function test_reentrancy_sellerReenterNotSwallowed_wholeCallReverts() public {
        (TestWallet w,) = _evilSeller();
        w.arm(address(escrow), abi.encodeCall(escrow.release, (REF)), false);
        vm.warp(T0 + 3 days);
        vm.expectRevert(MarketEscrow.TransferFailed.selector);
        escrow.release(REF);
        assertEq(_status(REF), escrow.STATUS_RECEIVED());
        assertEq(address(escrow).balance, PRICE);
    }

    function test_reentrancy_buyerWalletReentersDuringRefund_blocked() public {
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
        // 환불 돈을 받는 순간 에스크로를 다시 부른다 (환불 한 번 더, 풀기)
        w.arm(address(escrow), abi.encodeCall(escrow.refundUnshipped, (REF)), true);
        vm.warp(T0 + 1 days + 1);
        escrow.refundUnshipped(REF);
        assertTrue(w.hookRan());
        assertFalse(w.hookOk());
        assertEq(address(w).balance, PRICE, "refunded exactly once");
        assertEq(address(escrow).balance, 0);
    }

    function test_reentrancy_sellerReentersOpenForSameRef_blocked() public {
        (TestWallet w, MarketEscrow.MarketTerms memory t) = _evilSeller();
        w.arm(address(escrow), abi.encodeCall(escrow.open, (t)), true);
        vm.warp(T0 + 3 days);
        escrow.release(REF);
        assertFalse(w.hookOk());
        assertEq(_status(REF), escrow.STATUS_RELEASED());
    }
}
