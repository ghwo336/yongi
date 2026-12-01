// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {IIdentityRegistry} from "./interfaces/IIdentityRegistry.sol";

/// 사용자 지갑이 서비스에 돈을 낼 때 지나는 유일한 길.
/// 돈이 나가는 곳은 둘뿐이다: pay는 등록된 서비스 payee로, refund는 그 결제의 payer로.
/// 컨트랙트는 돈을 보관하지 않는다 (받은 만큼 같은 호출 안에서 보낸다).
contract ErrandRouter is Initializable, OwnableUpgradeable, UUPSUpgradeable, ReentrancyGuardUpgradeable {
    // ------------------------------------------------------------ 타입
    struct Service {
        address payee;
        bool active;
    }

    struct UserService {
        bool enabled;
        uint128 perTxCap;
        uint128 periodLimit;
        uint64 windowSec;
        uint64 expiresAt;
    }

    struct Usage {
        uint64 windowStart;
        uint128 used;
    }

    struct Payment {
        address payer;
        bytes32 serviceId;
        address payee;
        uint128 amount;
        uint64 paidAt;
        uint8 status;
        bytes32 quoteHash;
    }

    uint8 public constant STATUS_NONE = 0;
    uint8 public constant STATUS_PAID = 1;
    uint8 public constant STATUS_REFUNDED = 2;

    // ------------------------------------------------------------ 상태
    mapping(address => bool) public enrolled;
    mapping(address => bool) public paused;
    mapping(bytes32 => Service) public services;
    mapping(address => mapping(bytes32 => UserService)) public userServices;
    mapping(address => mapping(bytes32 => Usage)) public usage;
    mapping(bytes32 => Payment) public payments; // key = errandRef
    address public identityRegistry;

    /// 업그레이드 때 상태를 더할 자리.
    uint256[49] private __gap;

    // ------------------------------------------------------------ 이벤트
    event Enrolled(address indexed wallet);
    event ServiceLimitSet(
        address indexed wallet,
        bytes32 indexed serviceId,
        bool enabled,
        uint128 perTxCap,
        uint128 periodLimit,
        uint64 windowSec,
        uint64 expiresAt
    );
    event Paused(address indexed wallet, bool paused);
    event ErrandPaid(
        bytes32 indexed errandRef,
        address indexed payer,
        bytes32 indexed serviceId,
        address payee,
        uint256 amount,
        bytes32 quoteHash
    );
    event ErrandRefunded(bytes32 indexed errandRef, address indexed payer, uint256 amount);
    event ServiceRegistered(bytes32 indexed serviceId, address payee);
    event ServiceActiveSet(bytes32 indexed serviceId, bool active);

    // ------------------------------------------------------------ 오류
    error WalletPaused();
    error NotEnrolled();
    error NoAgentIdentity();
    error ServiceInactive(bytes32 serviceId);
    error ServiceDisabled(bytes32 serviceId);
    error ServiceExpired(bytes32 serviceId, uint256 expiresAt);
    error BadAmount();
    error BadWindow();
    error ExceededServicePerTx(uint256 perTxCap, uint256 amount);
    error ExceededServicePeriodLimit(uint256 periodLimit, uint256 wouldBeUsed, uint256 resetAt);
    error ErrandExists(bytes32 errandRef);
    error NotPayee();
    error NotPaid();
    error TransferFailed();
    error RegistryNotSet();

    // ------------------------------------------------------------ 시작
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address initialOwner) external initializer {
        __Ownable_init(initialOwner);
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
    }

    // ------------------------------------------------------------ 사용자 지갑: 등록
    /// 8004 신원이 있으면 이 지갑을 등록한다.
    function enroll() external {
        address registry = identityRegistry;
        if (registry == address(0)) revert RegistryNotSet();
        if (IIdentityRegistry(registry).balanceOf(msg.sender) == 0) revert NoAgentIdentity();
        enrolled[msg.sender] = true;
        emit Enrolled(msg.sender);
    }

    // ------------------------------------------------------------ 소유자(운영자): 서비스와 설정
    /// 서비스 등록. 사용자 돈을 움직이지 못한다. 등록하면 켜진다.
    function registerService(bytes32 serviceId, address payee) external onlyOwner {
        services[serviceId] = Service({payee: payee, active: true});
        emit ServiceRegistered(serviceId, payee);
        emit ServiceActiveSet(serviceId, true);
    }

    /// 서비스 정지와 재개. 사용자 돈을 움직이지 못한다.
    function setServiceActive(bytes32 serviceId, bool active) external onlyOwner {
        services[serviceId].active = active;
        emit ServiceActiveSet(serviceId, active);
    }

    function setIdentityRegistry(address registry) external onlyOwner {
        identityRegistry = registry;
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}
}
