// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// 테스트 전용 스마트 지갑 (파우치 지갑 모양): ERC-1271 서명, 임의 호출, 돈을 받을 때 심어 둔 호출(재진입)을 한다.
contract TestWallet {
    address public immutable signer;
    bool public rejectEth; // true면 돈을 받지 못한다
    address public hookTarget; // 돈을 받는 순간 이 주소를 부른다 (재진입 시도)
    bytes public hookData;
    bool public hookSwallow; // true면 재진입이 막혀도 자기 receive 는 성공시킨다
    bool public hookRan;
    bool public hookOk; // 재진입 호출이 성공했는가
    bytes4 public hookError; // 막혔을 때 오류 선택자

    constructor(address signer_) {
        signer = signer_;
    }

    function setRejectEth(bool v) external {
        rejectEth = v;
    }

    function arm(address target, bytes calldata data, bool swallow) external {
        hookTarget = target;
        hookData = data;
        hookSwallow = swallow;
        hookRan = false;
        hookOk = false;
        hookError = bytes4(0);
    }

    function exec(address target, uint256 value, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory ret) = target.call{value: value}(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        return ret;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        (address rec, ECDSA.RecoverError err,) = ECDSA.tryRecover(hash, sig);
        return (err == ECDSA.RecoverError.NoError && rec == signer) ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }

    receive() external payable {
        if (rejectEth) revert("no eth");
        if (hookTarget == address(0)) return;
        hookRan = true;
        (bool ok, bytes memory ret) = hookTarget.call(hookData);
        if (ok) hookOk = true;
        else if (ret.length >= 4) hookError = bytes4(ret);
        if (!ok && !hookSwallow) revert("reentry blocked");
    }
}
