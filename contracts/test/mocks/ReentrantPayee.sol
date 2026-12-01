// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ErrandRouter} from "../../src/ErrandRouter.sol";

/// 테스트 전용 악성 payee: 돈을 받는 순간 라우터를 다시 부른다.
contract ReentrantPayee {
    enum Mode {
        None,
        Pay,
        Refund,
        Enroll
    }

    ErrandRouter public immutable router;
    Mode public mode;
    bool public swallow; // true면 재진입이 막혀도 자기 receive 는 성공시킨다
    bool public reentered; // 재진입 호출이 성공했는가
    bytes4 public lastError; // 재진입 호출이 막혔을 때 오류 선택자
    bytes32 public targetRef;
    bytes32 public targetService;

    constructor(ErrandRouter r) {
        router = r;
    }

    function arm(Mode m, bool swallowFailure, bytes32 ref, bytes32 service) external {
        mode = m;
        swallow = swallowFailure;
        targetRef = ref;
        targetService = service;
    }

    receive() external payable {
        if (mode == Mode.None) return;
        bool ok;
        bytes memory ret;
        if (mode == Mode.Pay) {
            (ok, ret) = address(router).call{value: msg.value}(
                abi.encodeCall(ErrandRouter.pay, (targetService, keccak256("reenter"), bytes32(0)))
            );
        } else if (mode == Mode.Refund) {
            // 방금 받은 돈으로, 아직 기록 중인 결제를 환불하려 든다
            (ok, ret) = address(router).call{value: msg.value}(abi.encodeCall(ErrandRouter.refund, (targetRef)));
        } else {
            (ok, ret) = address(router).call(abi.encodeCall(ErrandRouter.enroll, ()));
        }
        if (ok) reentered = true;
        else if (ret.length >= 4) lastError = bytes4(ret);
        if (!ok && !swallow) revert("reentry blocked");
    }
}
