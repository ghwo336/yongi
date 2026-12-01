// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";

/// 테스트 전용: 에스크로처럼 돈을 받아 두었다가 나중에 직접 환불을 부르는 payee 컨트랙트.
contract EscrowLikePayee {
    ErrandRouter public immutable router;
    uint256 public received;

    constructor(ErrandRouter r) {
        router = r;
    }

    receive() external payable {
        received += msg.value;
    }

    function refundLater(bytes32 errandRef, uint256 amount) external {
        router.refund{value: amount}(errandRef);
    }
}

/// Y-16 1번: payee 가 컨트랙트여도 되고, payments 는 public view, refund 는 payee 컨트랙트가 부른다.
contract ContractPayeeTest is RouterBase {
    bytes32 internal constant MARKET = keccak256("market");
    bytes32 internal constant REF = keccak256("deal-1");
    EscrowLikePayee internal escrow;

    function setUp() public override {
        super.setUp();
        escrow = new EscrowLikePayee(router);
        vm.prank(owner);
        router.registerService(MARKET, address(escrow));
        vm.prank(user);
        router.setServiceLimit(MARKET, true, 0, 100 ether, 1 days, 0);
    }

    function test_pay_toContractPayee_thenContractRefunds() public {
        vm.prank(user);
        router.pay{value: 3 ether}(MARKET, REF, QUOTE);
        assertEq(escrow.received(), 3 ether);
        assertEq(address(escrow).balance, 3 ether);

        (address payer,, address p, uint128 amount,, uint8 status, bytes32 q) = router.payments(REF);
        assertEq(payer, user);
        assertEq(p, address(escrow));
        assertEq(amount, 3 ether);
        assertEq(status, 1);
        assertEq(q, QUOTE); // 해석 없이 그대로

        uint256 before = user.balance;
        escrow.refundLater(REF, 3 ether);
        assertEq(user.balance - before, 3 ether);
        assertEq(address(escrow).balance, 0);
        assertEq(address(router).balance, 0);
    }
}
