// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// MarketEscrow 가 ErrandRouter 에서 쓰는 두 함수만.
interface IErrandRouter {
    function payments(bytes32 errandRef)
        external
        view
        returns (
            address payer,
            bytes32 serviceId,
            address payee,
            uint128 amount,
            uint64 paidAt,
            uint8 status,
            bytes32 quoteHash
        );

    function refund(bytes32 errandRef) external payable;
}
