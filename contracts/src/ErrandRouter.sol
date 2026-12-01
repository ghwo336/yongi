// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {IIdentityRegistry} from "./interfaces/IIdentityRegistry.sol";

/// 사용자 지갑이 서비스에 돈을 낼 때 지나는 유일한 길.
/// 돈이 나가는 곳은 둘뿐이다: pay는 등록된 서비스 payee로, refund는 그 결제의 payer로.
/// 컨트랙트는 돈을 보관하지 않는다 (받은 만큼 같은 호출 안에서 보낸다).
contract ErrandRouter is Initializable, Ownable2StepUpgradeable, UUPSUpgradeable, ReentrancyGuardUpgradeable {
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
        uint64 windowSetAt; // windowSec 을 마지막으로 바꾼 시각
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
    event IdentityRegistrySet(address registry);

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
    error ServiceExists(bytes32 serviceId);
    error ZeroPayee();

    // ------------------------------------------------------------ 시작
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// 프록시를 만드는 같은 거래에서 부른다 (다른 사람이 먼저 불러 소유자가 되지 못하게).
    function initialize(address initialOwner, address registry) external initializer {
        __Ownable_init(initialOwner);
        __Ownable2Step_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        _setIdentityRegistry(registry);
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

    // ------------------------------------------------------------ 사용자 지갑: 한도, 켜짐, 멈춤
    /// 자기 서비스 한도 쓰기 (msg.sender 것만). 0의 뜻은 위키 "0 값" 표.
    /// periodLimit > 0 인데 windowSec == 0 이면 BadWindow. windowSec 이 바뀌면 사용량을 새 창으로 돌린다.
    function setServiceLimit(
        bytes32 serviceId,
        bool enabled,
        uint128 perTxCap,
        uint128 periodLimit,
        uint64 windowSec,
        uint64 expiresAt
    ) external {
        if (periodLimit > 0 && windowSec == 0) revert BadWindow();
        UserService storage us = userServices[msg.sender][serviceId];
        if (us.windowSec != windowSec) {
            usage[msg.sender][serviceId] = Usage({windowStart: 0, used: 0, windowSetAt: uint64(block.timestamp)});
        }
        us.enabled = enabled;
        us.perTxCap = perTxCap;
        us.periodLimit = periodLimit;
        us.windowSec = windowSec;
        us.expiresAt = expiresAt;
        emit ServiceLimitSet(msg.sender, serviceId, enabled, perTxCap, periodLimit, windowSec, expiresAt);
    }

    function setServiceEnabled(bytes32 serviceId, bool enabled) external {
        UserService storage us = userServices[msg.sender][serviceId];
        us.enabled = enabled;
        emit ServiceLimitSet(msg.sender, serviceId, enabled, us.perTxCap, us.periodLimit, us.windowSec, us.expiresAt);
    }

    /// 이 지갑의 모든 서비스 결제를 멈춘다 (다시 켜기도 같은 함수).
    function setPaused(bool value) external {
        paused[msg.sender] = value;
        emit Paused(msg.sender, value);
    }

    // ------------------------------------------------------------ 사용자 지갑: 결제
    /// 검사를 순서대로 하고(체크), 기록하고(효과), 마지막에 payee로 보낸다(상호작용). 전송이 실패하면 전체를 되돌린다.
    /// quoteHash 는 해석하지 않고 그대로 기록한다.
    function pay(bytes32 serviceId, bytes32 errandRef, bytes32 quoteHash) external payable nonReentrant {
        // 1
        if (paused[msg.sender]) revert WalletPaused();
        // 2
        if (!enrolled[msg.sender]) revert NotEnrolled();
        // 3 (payee 가 비어 있는 칸은 등록된 서비스가 아니다)
        address servicePayee = services[serviceId].payee;
        if (!services[serviceId].active || servicePayee == address(0)) revert ServiceInactive(serviceId);
        // 4
        UserService storage us = userServices[msg.sender][serviceId];
        if (!us.enabled) revert ServiceDisabled(serviceId);
        // 5
        uint64 expiresAt = us.expiresAt;
        if (expiresAt != 0 && block.timestamp >= expiresAt) revert ServiceExpired(serviceId, expiresAt);
        // 6 (uint128 경계 포함)
        if (msg.value == 0 || msg.value > type(uint128).max) revert BadAmount();
        uint128 amount = uint128(msg.value);
        // 7
        uint128 perTxCap = us.perTxCap;
        if (perTxCap != 0 && amount > perTxCap) revert ExceededServicePerTx(perTxCap, amount);
        // 8
        Usage storage u = usage[msg.sender][serviceId];
        uint128 newUsed = _checkPeriod(us, u, amount);
        // 9
        if (payments[errandRef].status != STATUS_NONE) revert ErrandExists(errandRef);

        // 10 효과
        u.windowStart = _windowStart(us.windowSec);
        u.used = newUsed;
        payments[errandRef] = Payment({
            payer: msg.sender,
            serviceId: serviceId,
            payee: servicePayee,
            amount: amount,
            paidAt: uint64(block.timestamp),
            status: STATUS_PAID,
            quoteHash: quoteHash
        });
        emit ErrandPaid(errandRef, msg.sender, serviceId, servicePayee, amount, quoteHash);

        // 11 상호작용 (payee 는 컨트랙트여도 된다, EOA 검사 없음)
        _send(servicePayee, amount);
    }

    /// 기간 한도 검사. 통과하면 이 결제까지 더한 사용량을 돌려준다.
    function _checkPeriod(UserService storage us, Usage storage u, uint128 amount) internal view returns (uint128) {
        uint128 periodLimit = us.periodLimit;
        // 기본 닫힘: 한도를 안 정했으면 창을 계산하지 않는다 (resetAt 0 = 다시 채워지지 않음)
        if (periodLimit == 0) revert ExceededServicePeriodLimit(0, amount, 0);
        uint64 windowSec = us.windowSec; // periodLimit > 0 이면 setServiceLimit 이 windowSec > 0 을 보장
        uint64 start = _windowStart(windowSec);
        uint256 used = u.windowStart == start ? u.used : 0;
        uint256 wouldBeUsed = used + amount;
        if (wouldBeUsed > periodLimit) {
            revert ExceededServicePeriodLimit(periodLimit, wouldBeUsed, uint256(start) + windowSec);
        }
        return uint128(wouldBeUsed);
    }

    // ------------------------------------------------------------ 결제의 payee: 환불
    /// 그 결제의 payee 만, 같은 금액으로, Paid 인 것만. 돈은 payer 에게만 간다.
    /// payee 가 컨트랙트여도 된다 (msg.sender == payee 만 본다).
    function refund(bytes32 errandRef) external payable nonReentrant {
        Payment storage p = payments[errandRef];
        if (p.status != STATUS_PAID) revert NotPaid();
        if (msg.sender != p.payee) revert NotPayee();
        uint128 amount = p.amount;
        if (msg.value != amount) revert BadAmount();

        p.status = STATUS_REFUNDED;
        address payer = p.payer;

        // 결제가 지금 창 안에 있고 창 길이를 바꾼 뒤의 결제일 때만 사용량을 돌려준다.
        // (창을 바꾸기 전 결제는 지금 창 사용량에 들어간 적이 없다. 창을 바꾼 같은 초의 결제는 앞뒤를 가릴 수 없어
        // 돌려주지 않는다. 사용량이 한도를 넘게 되는 쪽보다 안전하다.)
        UserService storage us = userServices[payer][p.serviceId];
        uint64 windowSec = us.windowSec;
        if (windowSec != 0) {
            Usage storage u = usage[payer][p.serviceId];
            if (u.windowStart == uint64((uint256(p.paidAt) / windowSec) * windowSec) && p.paidAt > u.windowSetAt) {
                u.used = u.used > amount ? u.used - amount : 0;
            }
        }
        emit ErrandRefunded(errandRef, payer, amount);

        _send(payer, amount);
    }

    function _send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ------------------------------------------------------------ 읽기
    /// 앱 표시용 (서버가 읽는다). active 는 운영자의 서비스 상태, used 는 이번 창 사용량,
    /// resetAt 은 창이 끝나는 시각 (periodLimit 이 0이면 다시 채워지지 않으므로 0).
    function serviceStatus(address wallet, bytes32 serviceId)
        external
        view
        returns (
            bool active,
            bool enabled,
            uint128 perTxCap,
            uint128 periodLimit,
            uint64 windowSec,
            uint64 expiresAt,
            uint128 used,
            uint64 resetAt
        )
    {
        active = services[serviceId].active && services[serviceId].payee != address(0);
        UserService memory us = userServices[wallet][serviceId];
        enabled = us.enabled;
        perTxCap = us.perTxCap;
        periodLimit = us.periodLimit;
        windowSec = us.windowSec;
        expiresAt = us.expiresAt;
        if (us.periodLimit > 0) {
            uint64 start = _windowStart(us.windowSec);
            Usage memory u = usage[wallet][serviceId];
            used = u.windowStart == start ? u.used : 0;
            resetAt = start + us.windowSec;
        }
    }

    function _windowStart(uint64 windowSec) internal view returns (uint64) {
        return uint64((block.timestamp / windowSec) * windowSec);
    }

    // ------------------------------------------------------------ 소유자(운영자): 서비스와 설정
    /// 서비스 등록. 새 serviceId 만 받는다 (등록된 payee 를 바꿀 수 없다). 사용자 돈을 움직이지 못한다. 등록하면 켜진다.
    function registerService(bytes32 serviceId, address payee) external onlyOwner {
        if (services[serviceId].payee != address(0)) revert ServiceExists(serviceId);
        if (payee == address(0)) revert ZeroPayee();
        services[serviceId] = Service({payee: payee, active: true});
        emit ServiceRegistered(serviceId, payee);
        emit ServiceActiveSet(serviceId, true);
    }

    /// 서비스 정지와 재개. 사용자 돈을 움직이지 못한다.
    function setServiceActive(bytes32 serviceId, bool active) external onlyOwner {
        if (services[serviceId].payee == address(0)) revert ServiceInactive(serviceId); // 등록한 적 없는 id
        services[serviceId].active = active;
        emit ServiceActiveSet(serviceId, active);
    }

    function setIdentityRegistry(address registry) external onlyOwner {
        _setIdentityRegistry(registry);
    }

    function _setIdentityRegistry(address registry) internal {
        identityRegistry = registry;
        emit IdentityRegistrySet(registry);
    }

    /// 소유권을 버리면 업그레이드와 서비스 등록이 영영 막히므로 막는다. 넘기기는 두 단계(transferOwnership, acceptOwnership).
    function renounceOwnership() public view override onlyOwner {
        revert OwnableInvalidOwner(address(0));
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}
}
