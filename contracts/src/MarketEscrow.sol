// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {IErrandRouter} from "./interfaces/IErrandRouter.sol";

/// 중고 거래 돈을 묶었다가 규칙대로 풀거나 돌려준다 (docs/wiki/tech/contracts/escrow.md).
/// 돈이 나가는 곳은 둘뿐이다: 판매자 지갑(seller), 또는 ErrandRouter.refund 를 거쳐 원래 구매자 지갑.
/// 운영자와 판정자는 방향만 고른다. 받는 주소와 금액은 정할 수 없다.
/// 업그레이드하지 않는다 (돈을 쥐는 컨트랙트라 코드를 바꿀 열쇠를 두지 않는다).
contract MarketEscrow is Ownable2Step, ReentrancyGuard, EIP712 {
    // ------------------------------------------------------------ 타입
    struct Deal {
        address seller;
        uint128 amount; // ErrandRouter 결제 기록의 금액과 같다
        uint64 shipBy; // 이때까지 판매자 "건넸어"
        uint64 shippedAt; // 건넨 시각, 0 = 아직
        uint64 receivedAt; // 받은 시각, 0 = 아직
        uint8 status;
    }

    /// 거래 조건. keccak256(abi.encode(terms)) 가 ErrandRouter.pay 의 quoteHash 다.
    struct MarketTerms {
        bytes32 errandRef;
        address seller;
        uint128 amount;
        uint64 shipBy;
        bytes32 listingHash;
    }

    uint8 public constant STATUS_NONE = 0;
    uint8 public constant STATUS_FUNDED = 1;
    uint8 public constant STATUS_SHIPPED = 2;
    uint8 public constant STATUS_RECEIVED = 3;
    uint8 public constant STATUS_DISPUTED = 4;
    uint8 public constant STATUS_RELEASED = 5;
    uint8 public constant STATUS_REFUNDED = 6;

    uint8 internal constant ROUTER_STATUS_PAID = 1;

    /// 건넨 시각(Shipped)이나 받은 시각(Received)부터 이 시간 안에만 이의를 걸 수 있고, 받은 시각부터 이 시간이 지나야 풀린다.
    uint64 public constant DISPUTE_WINDOW = 3 days;
    /// shipBy 는 열 때 이 시간 안이어야 한다 (아주 먼 기한으로 돈을 묶지 못하게).
    uint64 public constant MAX_SHIP_WINDOW = 30 days;
    /// 열지 않은 결제는 이 시간이 지나면 누구나 구매자에게 돌려줄 수 있다.
    uint64 public constant UNOPENED_REFUND_AFTER = 7 days;

    /// 한 거래에서 운영자가 건넬 기한을 뒤로 미룰 수 있는 횟수 (Y-40 다시 잡기). 넘으면 BadTerms.
    uint8 public constant MAX_RESCHEDULES = 2;
    /// 기한(shipBy)이 지난 뒤 이 시간까지만 미룰 수 있다. 그보다 오래 지난 거래는 이미 누구나 환불시킬 수 있는 거래라 운영자가 되살리지 못한다 (BadTerms).
    uint64 public constant LATE_RESCHEDULE_LIMIT = 48 hours;

    bytes32 public constant SETTLE_TYPEHASH = keccak256("Settle(bytes32 errandRef,bool toSeller,uint64 deadline)");

    // ------------------------------------------------------------ 상태
    IErrandRouter public immutable router;
    address public operator; // 서버 운영자 키: 건넸어, 받았어, 이의 (방향만)
    address public resolver; // 판정자: resolve (방향만)
    mapping(bytes32 => Deal) public deals; // key = errandRef
    /// 다시 잡은 횟수. Deal 구조체에 넣지 않은 까닭: deals() 읽기 모양(튜플)을 그대로 두어 앞서 배포된 ABI 와 서버, 시험이 깨지지 않게.
    mapping(bytes32 => uint8) public rescheduleCount;

    // ------------------------------------------------------------ 이벤트
    event DealOpened(bytes32 indexed errandRef, address indexed buyer, address indexed seller, uint128 amount, uint64 shipBy, bytes32 listingHash);
    event Shipped(bytes32 indexed errandRef, address indexed by);
    event Received(bytes32 indexed errandRef, address indexed by, uint64 receivedAt);
    event Released(bytes32 indexed errandRef, address indexed seller, uint128 amount);
    event Disputed(bytes32 indexed errandRef, address indexed by);
    event Resolved(bytes32 indexed errandRef, address indexed by, bool toSeller);
    event Refunded(bytes32 indexed errandRef, address indexed buyer, uint128 amount);
    event Settled(bytes32 indexed errandRef, bool toSeller);
    event Rescheduled(bytes32 indexed errandRef, uint64 oldShipBy, uint64 newShipBy, uint8 count);
    event CancelledBySeller(bytes32 indexed errandRef, address indexed by);
    event OperatorSet(address indexed operator);
    event ResolverSet(address indexed resolver);

    // ------------------------------------------------------------ 오류 (위키 escrow.md 의 오류 목록 열 개, 그 밖에 만들지 않는다)
    error BadTerms();
    error NotFunded();
    error WrongState();
    error TooEarly();
    error TooLate();
    error NotResolver();
    error NotParty();
    error ShipDeadlinePassed();
    error BadSignature();
    error TransferFailed();

    constructor(address initialOwner, address router_, address operator_, address resolver_)
        Ownable(initialOwner)
        EIP712("MarketEscrow", "1")
    {
        if (router_ == address(0) || operator_ == address(0) || resolver_ == address(0)) revert BadTerms();
        router = IErrandRouter(router_);
        operator = operator_;
        resolver = resolver_;
        emit OperatorSet(operator_);
        emit ResolverSet(resolver_);
    }

    /// 돈은 Router 가 결제할 때만 들어온다. 다른 곳에서 보낸 돈은 받지 않는다 (나갈 길이 없으므로).
    receive() external payable {
        if (msg.sender != address(router)) revert NotFunded();
    }

    // ------------------------------------------------------------ 열기
    /// 검사 순서: 1 이미 열렸나(WrongState), 2 Router 결제 기록이 Paid 이고 payee 가 이 컨트랙트이고 금액이 같나(NotFunded),
    /// 3 조건 해시가 quoteHash 와 같고, 판매자가 쓸 수 있는 주소이고, shipBy 가 지금부터 30일 이내인가(BadTerms). 그다음 기록한다.
    function open(MarketTerms calldata terms) external nonReentrant {
        bytes32 ref = terms.errandRef;
        // 1
        if (deals[ref].status != STATUS_NONE) revert WrongState();
        // 2
        (address buyer,, address payee, uint128 amount,, uint8 status, bytes32 quoteHash) = router.payments(ref);
        if (status != ROUTER_STATUS_PAID || payee != address(this) || amount != terms.amount) revert NotFunded();
        // 3 (판매자가 0 이거나 이 컨트랙트면 풀 때 돈이 사라지거나 갇힌다)
        if (keccak256(abi.encode(terms)) != quoteHash) revert BadTerms();
        if (terms.seller == address(0) || terms.seller == address(this)) revert BadTerms();
        if (terms.shipBy > block.timestamp + MAX_SHIP_WINDOW) revert BadTerms();

        // 효과
        deals[ref] = Deal({
            seller: terms.seller,
            amount: amount,
            shipBy: terms.shipBy,
            shippedAt: 0,
            receivedAt: 0,
            status: STATUS_FUNDED
        });
        emit DealOpened(ref, buyer, terms.seller, amount, terms.shipBy, terms.listingHash);
    }

    // ------------------------------------------------------------ 건넸어 / 받았어
    /// 검사 순서: 1 Funded 인가(WrongState), 2 판매자 또는 운영자인가(NotParty), 3 shipBy 이내인가(ShipDeadlinePassed).
    /// shipBy 가 지나면 누구나 환불시킬 수 있으므로, 그 뒤에 "건넸어"로 환불을 피할 수 없다.
    function markShipped(bytes32 errandRef) external {
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_FUNDED) revert WrongState();
        if (msg.sender != d.seller && msg.sender != operator) revert NotParty();
        if (block.timestamp > d.shipBy) revert ShipDeadlinePassed();
        d.status = STATUS_SHIPPED;
        d.shippedAt = uint64(block.timestamp);
        emit Shipped(errandRef, msg.sender);
    }

    /// 검사 순서: 1 Shipped 인가(WrongState), 2 구매자 또는 운영자인가(NotParty).
    function markReceived(bytes32 errandRef) external {
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_SHIPPED) revert WrongState();
        if (msg.sender != _buyer(errandRef) && msg.sender != operator) revert NotParty();
        d.status = STATUS_RECEIVED;
        d.receivedAt = uint64(block.timestamp);
        emit Received(errandRef, msg.sender, uint64(block.timestamp));
    }

    // ------------------------------------------------------------ 풀기, 돌려주기
    /// 검사 순서: 1 Received 인가(WrongState), 2 받은 시각 + 3일이 지났나(TooEarly). 효과 뒤 판매자에게 보낸다(TransferFailed).
    /// 구매자가 "받았어"를 눌러도 3일은 기다린다 (이의 기간을 줄이지 않는 쪽).
    function release(bytes32 errandRef) external nonReentrant {
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_RECEIVED) revert WrongState();
        if (block.timestamp < uint256(d.receivedAt) + DISPUTE_WINDOW) revert TooEarly();
        _payoutSeller(errandRef, d);
    }

    /// 검사 순서: 1 Funded 인가(WrongState), 2 shipBy 가 지났나(TooEarly). 효과 뒤 Router.refund 로 구매자에게 (TransferFailed).
    function refundUnshipped(bytes32 errandRef) external nonReentrant {
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_FUNDED) revert WrongState();
        if (block.timestamp <= d.shipBy) revert TooEarly();
        _refundBuyer(errandRef, d);
    }

    /// 아직 열지 않은 거래(상태 0)의 돈을 결제 7일 뒤 원래 구매자에게 돌린다. 조건이 틀려 open 이 영영 안 되는 돈이 갇히지 않게.
    /// 검사 순서: 1 아직 열리지 않았나(WrongState), 2 Router 결제가 Paid 이고 payee 가 이 컨트랙트인가(NotFunded),
    /// 3 결제 시각 + 7일이 지났나(TooEarly). 효과 뒤 Router.refund 로 구매자에게 (TransferFailed).
    /// 환불로 Router 결제가 Refunded 가 되므로 그 뒤에는 open 이 NotFunded 로 막힌다.
    function refundUnopened(bytes32 errandRef) external nonReentrant {
        if (deals[errandRef].status != STATUS_NONE) revert WrongState();
        (address buyer,, address payee, uint128 amount, uint64 paidAt, uint8 status,) = router.payments(errandRef);
        if (status != ROUTER_STATUS_PAID || payee != address(this)) revert NotFunded();
        if (block.timestamp <= uint256(paidAt) + UNOPENED_REFUND_AFTER) revert TooEarly();
        emit Refunded(errandRef, buyer, amount);
        try router.refund{value: amount}(errandRef) {}
        catch {
            revert TransferFailed();
        }
    }

    // ------------------------------------------------------------ 못 만났어: 다시 잡기, 판매자가 접기 (Y-40)
    /// 운영자만, 돈은 움직이지 않는다. 검사 순서: 1 운영자인가(NotParty), 2 Funded 인가(WrongState),
    /// 3 새 기한이 지금 기한보다 뒤이고 지금보다 뒤이고 지금부터 30일 이내인가(BadTerms), 4 기한이 지난 지 48시간 이내인가(BadTerms), 5 횟수 한도(MAX_RESCHEDULES) 안인가(BadTerms).
    /// 기한이 이미 지났어도 Funded 인 동안은 미룰 수 있다: 누군가 refundUnshipped 를 먼저 부르면 그쪽이 이기고(환불, 이 호출은 WrongState),
    /// 이 호출이 먼저면 새 기한까지 환불이 TooEarly 로 막힌다. 새 기한이 이미 지난 시각이면 거래가 바로 환불 가능해지므로 막는다(BadTerms).
    /// 판매자는 부를 수 없다 (스스로 기한을 늘려 돈을 묶지 못하게).
    function reschedule(bytes32 errandRef, uint64 newShipBy) external {
        if (msg.sender != operator) revert NotParty();
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_FUNDED) revert WrongState();
        if (newShipBy <= d.shipBy || newShipBy <= block.timestamp || newShipBy > block.timestamp + MAX_SHIP_WINDOW) revert BadTerms();
        if (block.timestamp > uint256(d.shipBy) + LATE_RESCHEDULE_LIMIT) revert BadTerms();
        uint8 count = rescheduleCount[errandRef];
        if (count >= MAX_RESCHEDULES) revert BadTerms();
        uint64 old = d.shipBy;
        d.shipBy = newShipBy;
        rescheduleCount[errandRef] = count + 1;
        emit Rescheduled(errandRef, old, newShipBy, count + 1);
    }

    /// 판매자(또는 운영자)가 거래를 접는다. 돈은 구매자에게 전액, 판매자와 운영자에게는 갈 수 없다.
    /// 검사 순서: 1 Funded 인가(WrongState), 2 판매자 또는 운영자인가(NotParty). 효과 뒤 Router.refund (TransferFailed).
    /// 기한(shipBy) 전후와 상관없이 부를 수 있다.
    function cancelBySeller(bytes32 errandRef) external nonReentrant {
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_FUNDED) revert WrongState();
        if (msg.sender != d.seller && msg.sender != operator) revert NotParty();
        emit CancelledBySeller(errandRef, msg.sender);
        _refundBuyer(errandRef, d);
    }

    // ------------------------------------------------------------ 이의, 판정, 합의
    /// 검사 순서: 1 Shipped 나 Received 인가(WrongState), 2 구매자 또는 운영자인가(NotParty),
    /// 3 기한 안인가(TooLate). Shipped 는 건넨 시각부터 3일 안, Received 는 받은 시각부터 3일 안.
    function dispute(bytes32 errandRef) external {
        Deal storage d = deals[errandRef];
        uint8 s = d.status;
        if (s != STATUS_SHIPPED && s != STATUS_RECEIVED) revert WrongState();
        if (msg.sender != _buyer(errandRef) && msg.sender != operator) revert NotParty();
        uint256 until = (s == STATUS_RECEIVED ? uint256(d.receivedAt) : uint256(d.shippedAt)) + DISPUTE_WINDOW;
        if (block.timestamp >= until) revert TooLate();
        d.status = STATUS_DISPUTED;
        emit Disputed(errandRef, msg.sender);
    }

    /// 검사 순서: 1 판정자인가(NotResolver), 2 Disputed 인가(WrongState). 방향만 고른다: 판매자에게 또는 구매자에게 (나누기 없음).
    function resolve(bytes32 errandRef, bool toSeller) external nonReentrant {
        if (msg.sender != resolver) revert NotResolver();
        Deal storage d = deals[errandRef];
        if (d.status != STATUS_DISPUTED) revert WrongState();
        emit Resolved(errandRef, msg.sender, toSeller);
        if (toSeller) _payoutSeller(errandRef, d);
        else _refundBuyer(errandRef, d);
    }

    /// 두 사람이 EIP-712 Settle(errandRef, toSeller, deadline) 에 서명한 합의대로 (도메인 "MarketEscrow", "1").
    /// 구매자와 판매자 지갑은 스마트 지갑일 수 있어 ERC-1271 도 받는다 (파우치 지원은 확인 필요).
    /// 검사 순서: 1 끝나지 않은 거래인가(WrongState: Funded, Shipped, Received, Disputed), 2 deadline 이 안 지났나(TooLate),
    /// 3 구매자 서명(BadSignature), 4 판매자 서명(BadSignature). 한 번 끝나면 상태가 바뀌어 같은 서명을 다시 쓸 수 없다.
    function settleByBoth(
        bytes32 errandRef,
        bool toSeller,
        uint64 deadline,
        bytes calldata sigBuyer,
        bytes calldata sigSeller
    ) external nonReentrant {
        Deal storage d = deals[errandRef];
        uint8 s = d.status;
        if (s < STATUS_FUNDED || s > STATUS_DISPUTED) revert WrongState();
        if (block.timestamp > deadline) revert TooLate();
        bytes32 digest = settleDigest(errandRef, toSeller, deadline);
        if (!SignatureChecker.isValidSignatureNow(_buyer(errandRef), digest, sigBuyer)) revert BadSignature();
        if (!SignatureChecker.isValidSignatureNow(d.seller, digest, sigSeller)) revert BadSignature();
        emit Settled(errandRef, toSeller);
        if (toSeller) _payoutSeller(errandRef, d);
        else _refundBuyer(errandRef, d);
    }

    // ------------------------------------------------------------ 안쪽: 돈이 나가는 두 길
    /// 효과(상태 기록, 이벤트) 다음에 판매자에게 보낸다. 전송이 실패하면 전체를 되돌린다.
    function _payoutSeller(bytes32 errandRef, Deal storage d) internal {
        d.status = STATUS_RELEASED;
        address seller = d.seller;
        uint128 amount = d.amount;
        emit Released(errandRef, seller, amount);
        (bool ok,) = seller.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// 효과 다음에 Router.refund 를 부른다. Router 가 원래 payer 로 보내고 사용량도 되돌린다.
    function _refundBuyer(bytes32 errandRef, Deal storage d) internal {
        d.status = STATUS_REFUNDED;
        uint128 amount = d.amount;
        address buyer = _buyer(errandRef);
        emit Refunded(errandRef, buyer, amount);
        try router.refund{value: amount}(errandRef) {}
        catch {
            revert TransferFailed();
        }
    }

    function _buyer(bytes32 errandRef) internal view returns (address buyer) {
        (buyer,,,,,,) = router.payments(errandRef);
    }

    // ------------------------------------------------------------ 읽기
    function hashTerms(MarketTerms calldata terms) external pure returns (bytes32) {
        return keccak256(abi.encode(terms));
    }

    function settleDigest(bytes32 errandRef, bool toSeller, uint64 deadline) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(SETTLE_TYPEHASH, errandRef, toSeller, deadline)));
    }

    // ------------------------------------------------------------ 소유자: 열쇠 갈아 끼우기 (돈에 닿지 못한다)
    function setOperator(address operator_) external onlyOwner {
        if (operator_ == address(0)) revert BadTerms();
        operator = operator_;
        emit OperatorSet(operator_);
    }

    function setResolver(address resolver_) external onlyOwner {
        if (resolver_ == address(0)) revert BadTerms();
        resolver = resolver_;
        emit ResolverSet(resolver_);
    }

    /// 소유권을 버리면 열쇠를 갈 수 없다. 막는다. 넘기기는 두 단계.
    function renounceOwnership() public view override onlyOwner {
        revert OwnableInvalidOwner(address(0));
    }
}
