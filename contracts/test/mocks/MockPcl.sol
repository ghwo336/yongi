// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/// 테스트 전용: 마루 PCL 프리컴파일의 아주 작은 흉내 (운영 스크립트를 로컬 anvil에서 돌려 보려는 것).
/// 실제 PCL은 anvil에서 재현할 수 없다 (프리컴파일). 이 흉내는 함수 모양(선택자)만 IPcl과 같고 정책 평가는 하지 않는다.
/// 실제 동작과 다를 수 있는 곳(최초 changeContractPolicies 호출자가 admin, deployPclProxy의 등록)은 1b C1 스파이크에서 확인한다.
contract MockPcl {
    struct PolicySet {
        string templateId;
        bytes policy;
        bytes selector;
    }

    struct ContractPolicyConfig {
        address _contract;
        address admin;
        PolicySet[] policies;
    }

    struct PolicyTemplate {
        string templateId;
        string name;
        string description;
    }

    event PclProxyDeployed(address indexed proxy, address indexed deployer, uint8 kind);
    event ContractPoliciesChanged(address indexed contractAddress, address admin, PolicySet[] policies);

    mapping(address => bytes) private rawConfig;
    mapping(address => address) public adminOf;

    /// 코드만 심는(anvil_setCode) 시험이라 저장소가 비어 있다. 등록된 템플릿은 코드에 박아 둔다.
    function _registered(bytes32 h) private pure returns (bool) {
        return h == keccak256("AGENT_OKRW_TRANSFER_LIMIT_POLICY") || h == keccak256("PERIODIC_VOLUME_POLICY")
            || h == keccak256("LOGICAL_POLICY");
    }

    function policyTemplate(string calldata templateId) external view returns (PolicyTemplate memory t) {
        if (_registered(keccak256(bytes(templateId)))) {
            t = PolicyTemplate({templateId: templateId, name: templateId, description: "mock"});
        }
    }

    /// UUPS(kind 2)만: initData = abi.encode(logic, initializer). 초기화는 프록시를 만드는 같은 거래 안에서 일어난다.
    function deployPclProxy(uint8 kind, uint256 value, bytes calldata initData) external returns (address proxy) {
        require(kind == 2, "only UUPS");
        (address logic, bytes memory initializer) = abi.decode(initData, (address, bytes));
        proxy = address(new ERC1967Proxy{value: value}(logic, initializer));
        emit PclProxyDeployed(proxy, msg.sender, kind);
    }

    function changeContractPolicies(ContractPolicyConfig calldata p) external {
        address admin = adminOf[p._contract];
        if (admin == address(0)) {
            adminOf[p._contract] = msg.sender; // 최초 호출자가 admin (위키, 확인 필요)
        } else {
            require(msg.sender == admin, "Unauthorized");
        }
        rawConfig[p._contract] = abi.encode(p);
        emit ContractPoliciesChanged(p._contract, p.admin, p.policies);
    }

    function contractPolicies(address contractAddress) external view returns (ContractPolicyConfig memory) {
        bytes memory raw = rawConfig[contractAddress];
        if (raw.length == 0) {
            return ContractPolicyConfig({_contract: address(0), admin: address(0), policies: new PolicySet[](0)});
        }
        return abi.decode(raw, (ContractPolicyConfig));
    }
}
