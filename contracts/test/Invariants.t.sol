// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ErrandRouter} from "../src/ErrandRouter.sol";
import {RouterBase} from "./Base.t.sol";

/// 테스트 전용: 중고 에스크로처럼 받아 두었다가 직접 환불하는 payee 컨트랙트.
contract HandlerPayeeContract {
    ErrandRouter public immutable router;

    constructor(ErrandRouter r) {
        router = r;
    }

    receive() external payable {}

    function refund(bytes32 ref, uint256 amount) external {
        router.refund{value: amount}(ref);
    }
}

/// 무작위 호출 묶음. 성공한 호출만 유령 상태(ghost)에 반영한다.
contract RouterHandler is Test {
    ErrandRouter public immutable router;
    address public immutable owner;
    address public immutable eoaPayee;
    HandlerPayeeContract public immutable contractPayee;
    address public immutable sink; // 등록된 payee 도 payer 도 아닌 주소 (돈이 새면 여기로)
    bytes32[2] public services;
    address[3] public actors;
    uint64[3] internal windows = [uint64(1 hours), 1 days, 7 days];

    uint256 public constant REFS = 32;
    bytes32[32] public refs;

    // 유령: 결제 횟수, 환불 횟수 (심부름 ref 마다)
    uint256[32] public payCount;
    uint256[32] public refundCount;
    // 유령: 사용자 설정 거울 (사용자 자신의 성공한 호출만 반영)
    mapping(address => mapping(bytes32 => ErrandRouter.UserService)) public mirror;
    mapping(address => bool) public mirrorPaused;
    mapping(address => mapping(bytes32 => uint256)) public maxLimitEver;
    // 유령: 독립 사용량 장부. 키 = (사용자, 서비스, 창 길이, 창 시작, 창 길이 바뀐 횟수). 컨트랙트 값을 읽지 않고 따로 센다.
    mapping(address => mapping(bytes32 => uint256)) public epoch;
    mapping(bytes32 => uint256) public ghostSum;
    mapping(address => mapping(bytes32 => bytes32)) public lastKey;
    bytes32[32] public payKey;
    uint256[32] public payTime;
    mapping(address => mapping(bytes32 => uint256)) public ghostSetAt; // 창 길이를 마지막으로 바꾼 시각
    // 유령: 돈 흐름
    mapping(address => uint256) public paidTo; // payee 가 결제로 받은 합계
    mapping(address => uint256) public refundedBy; // payee 가 환불로 낸 합계
    mapping(address => uint256) public paidBy; // payer 가 결제로 낸 합계
    mapping(address => uint256) public refundedTo; // payer 가 환불로 받은 합계
    // 유령: 위반 표시 (참이 되면 안 된다)
    bool public periodViolation;
    bool public foreignRefundSucceeded;
    bool public payeeChangeSucceeded;
    bool public gateViolation; // 멈춤, 꺼짐, 만료, 서비스 정지인데 결제가 지나감
    bool[2] public serviceActive = [true, true];
    // 진행 횟수 (핸들러가 실제로 일을 했는지 본다)
    uint256 public payOk;
    uint256 public payFail;
    uint256 public refundOk;
    uint256 public refundFail;
    uint256 public refundCredited; // 환불이 컨트랙트 사용량을 실제로 줄인 횟수 (사용량 되돌리기 길)

    constructor(ErrandRouter r, address owner_, address eoaPayee_, HandlerPayeeContract cp, address[3] memory actors_) {
        router = r;
        owner = owner_;
        eoaPayee = eoaPayee_;
        contractPayee = cp;
        sink = makeAddr("sink");
        actors = actors_;
        services[0] = keccak256("order-mock");
        services[1] = keccak256("market");
        for (uint256 i = 0; i < REFS; i++) {
            refs[i] = keccak256(abi.encode("ref", i));
        }
    }

    /// setUp 에서 한 번: 사용자마다 두 서비스에 켜짐과 유효한 한도를 쓴다 (사용자 자신의 호출).
    function seed() external {
        for (uint256 i = 0; i < actors.length; i++) {
            for (uint256 j = 0; j < services.length; j++) {
                address who = actors[i];
                bytes32 sid = services[j];
                vm.prank(who);
                router.setServiceLimit(sid, true, 0, 100 ether, 1 days, 0);
                epoch[who][sid] += 1;
                ghostSetAt[who][sid] = block.timestamp;
                mirror[who][sid] = ErrandRouter.UserService(true, 0, 100 ether, 1 days, 0);
                maxLimitEver[who][sid] = 100 ether;
            }
        }
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _service(uint256 seed) internal view returns (bytes32) {
        return services[seed % services.length];
    }

    function _payeeOf(bytes32 sid) internal view returns (address) {
        return sid == services[0] ? eoaPayee : address(contractPayee);
    }

    // ---- 사용자 동작
    function setLimit(uint256 a, uint256 s, bool enabled, uint256 cap, uint256 limit, uint256 w, uint256 exp) external {
        address who = _actor(a);
        bytes32 sid = _service(s);
        uint128 c = cap % 2 == 0 ? 0 : uint128(bound(cap, 10 ether, 60 ether));
        // 8번에 1번은 한도를 안 정한 모양(0, 0), 아니면 창 길이가 있는 유효한 한도
        bool unset = limit % 8 == 0;
        uint128 l = unset ? 0 : uint128(bound(limit, 20 ether, 200 ether));
        uint64 win = unset ? 0 : windows[w % windows.length];
        uint64 e = exp % 8 == 0 ? uint64(block.timestamp + bound(exp, 1, 3 days)) : 0;
        vm.prank(who);
        try router.setServiceLimit(sid, enabled, c, l, win, e) {
            if (mirror[who][sid].windowSec != win) {
                epoch[who][sid] += 1;
                lastKey[who][sid] = bytes32(0);
                ghostSetAt[who][sid] = block.timestamp;
            }
            mirror[who][sid] = ErrandRouter.UserService(enabled, c, l, win, e);
            if (l > maxLimitEver[who][sid]) maxLimitEver[who][sid] = l;
        } catch {}
    }

    function setEnabled(uint256 a, uint256 s, uint256 flip) external {
        bool enabled = flip % 4 != 0;
        address who = _actor(a);
        bytes32 sid = _service(s);
        vm.prank(who);
        router.setServiceEnabled(sid, enabled);
        mirror[who][sid].enabled = enabled;
    }

    function setPaused(uint256 a, uint256 flip) external {
        bool value = flip % 8 == 0;
        address who = _actor(a);
        vm.prank(who);
        router.setPaused(value);
        mirrorPaused[who] = value;
    }

    function pay(uint256 a, uint256 s, uint256 amount, uint256 r) external {
        address who = _actor(a);
        bytes32 sid = _service(s);
        uint256 i = r % REFS;
        uint128 limit = mirror[who][sid].periodLimit;
        // 대부분은 한도 안의 금액, 8번에 1번은 경계 밖까지 넓게
        uint128 v = amount % 8 == 0
            ? uint128(bound(amount, 0, 300 ether))
            : uint128(bound(amount, 1, limit == 0 ? 1 ether : limit));
        if (who.balance < v) return;
        vm.prank(who);
        try router.pay{value: v}(sid, refs[i], keccak256("q")) {
            payOk += 1;
            payCount[i] += 1;
            address p = _payeeOf(sid);
            paidTo[p] += v;
            paidBy[who] += v;
            ErrandRouter.UserService memory m = mirror[who][sid];
            if (
                mirrorPaused[who] || !m.enabled || (m.expiresAt != 0 && block.timestamp >= m.expiresAt)
                    || !serviceActive[s % services.length] || v == 0 || (m.perTxCap != 0 && v > m.perTxCap)
            ) gateViolation = true;
            uint64 win = m.windowSec;
            bytes32 key = keccak256(abi.encode(who, sid, win, (block.timestamp / win) * win, epoch[who][sid]));
            ghostSum[key] += v;
            payKey[i] = key;
            payTime[i] = block.timestamp;
            lastKey[who][sid] = key;
            if (ghostSum[key] > mirror[who][sid].periodLimit) periodViolation = true;
        } catch {
            payFail += 1;
        }
    }

    // ---- payee 동작
    function refund(uint256 s, uint256 r) external {
        bytes32 sid = _service(s);
        uint256 i = r % REFS;
        (address payer, bytes32 psid, address p, uint128 amount,, uint8 status,) = router.payments(refs[i]);
        if (status == 0 || psid != sid) return; // 이미 환불된 것도 다시 시도한다 (실패해야 한다)
        bool ok;
        (, uint128 usedBefore,) = router.usage(payer, psid);
        if (p == address(contractPayee)) {
            try contractPayee.refund(refs[i], amount) {
                ok = true;
            } catch {}
        } else {
            vm.prank(p);
            try router.refund{value: amount}(refs[i]) {
                ok = true;
            } catch {}
        }
        if (!ok) refundFail += 1;
        if (ok) {
            refundOk += 1;
            (, uint128 usedAfter,) = router.usage(payer, psid);
            if (usedAfter < usedBefore) refundCredited += 1;
            // 창 길이를 바꾼 같은 초 이전의 결제는 지금 창 사용량에 들어간 적이 없다 (위키 규칙, 같은 초는 돌려주지 않음)
            if (payTime[i] > ghostSetAt[payer][psid]) ghostSum[payKey[i]] -= amount;
            refundCount[i] += 1;
            refundedBy[p] += amount;
            refundedTo[payer] += amount;
        }
    }

    /// 남이 환불을 시도한다: 소유자, 사용자 자신, 아무나. 성공하면 위반.
    function foreignRefund(uint256 who, uint256 r) external {
        uint256 i = r % REFS;
        (,,, uint128 amount,, uint8 status,) = router.payments(refs[i]);
        if (status != 1) return;
        address caller = who % 3 == 0 ? owner : (who % 3 == 1 ? actors[who % actors.length] : sink);
        vm.prank(caller);
        try router.refund{value: amount}(refs[i]) {
            foreignRefundSucceeded = true;
        } catch {}
    }

    // ---- 소유자 동작 (사용자 한도, 켜짐, 멈춤, 돈에 닿으면 안 된다)
    /// 이미 등록된 서비스의 payee 를 바꾸려 든다. 성공하면 위반.
    function ownerRegister(uint256 s, uint256 newPayee) external {
        bytes32 sid = _service(s);
        vm.prank(owner);
        try router.registerService(sid, address(uint160(bound(newPayee, 1, type(uint160).max)))) {
            payeeChangeSucceeded = true;
        } catch {}
    }

    function ownerSetActive(uint256 s, uint256 flip) external {
        bool active = flip % 4 != 0;
        vm.prank(owner);
        router.setServiceActive(_service(s), active);
        serviceActive[s % services.length] = active;
    }

    function ownerSetRegistry(bool toZero) external {
        address current = router.identityRegistry();
        vm.prank(owner);
        router.setIdentityRegistry(toZero ? address(0) : current);
        vm.prank(owner);
        router.setIdentityRegistry(current);
    }

    /// 소유자가 자기 이름으로 사용자 쓰기 함수를 불러도 사용자 칸은 그대로여야 한다 (거울과 비교는 invariant 에서).
    function ownerCallsUserFunctions(uint256 s, uint256 cap, uint256 limit) external {
        bytes32 sid = _service(s);
        vm.startPrank(owner);
        try router.setServiceLimit(sid, true, uint128(bound(cap, 0, 1 ether)), uint128(bound(limit, 0, 1 ether)), 1 days, 0) {} catch {}
        router.setServiceEnabled(sid, true);
        router.setPaused(true);
        vm.stopPrank();
        vm.prank(owner);
        router.setPaused(false);
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 3 days));
    }
}

/// 불변식 1 ~ 6 (docs/wiki 컨트랙트 문서). 핸들러가 무작위로 호출하고, 매 호출 뒤 아래를 확인한다.
contract InvariantsTest is RouterBase {
    RouterHandler internal handler;
    HandlerPayeeContract internal contractPayee;
    address[3] internal actors;
    uint256 internal initialTotal;
    uint256 internal constant FUNDS = 1_000_000 ether;

    function setUp() public override {
        super.setUp();
        vm.warp(100 days);
        contractPayee = new HandlerPayeeContract(router);
        vm.prank(owner);
        router.registerService(keccak256("market"), address(contractPayee));
        actors = [user, user2, makeAddr("user3")];
        _enroll(actors[2]);
        vm.deal(actors[0], FUNDS);
        vm.deal(actors[1], FUNDS);
        vm.deal(actors[2], FUNDS);
        vm.deal(payee, FUNDS);
        handler = new RouterHandler(router, owner, payee, contractPayee, actors);
        vm.deal(owner, FUNDS);
        vm.deal(handler.sink(), FUNDS);
        handler.seed();
        initialTotal = _total();
        targetContract(address(handler));
        bytes4[] memory selectors = new bytes4[](16);
        selectors[0] = RouterHandler.setLimit.selector;
        selectors[1] = RouterHandler.setEnabled.selector;
        selectors[2] = RouterHandler.setPaused.selector;
        selectors[3] = RouterHandler.pay.selector;
        selectors[4] = RouterHandler.refund.selector;
        selectors[5] = RouterHandler.foreignRefund.selector;
        selectors[6] = RouterHandler.ownerRegister.selector;
        selectors[7] = RouterHandler.ownerSetActive.selector;
        selectors[8] = RouterHandler.ownerSetRegistry.selector;
        selectors[9] = RouterHandler.ownerCallsUserFunctions.selector;
        selectors[10] = RouterHandler.warp.selector;
        // 결제와 환불을 더 자주 부른다
        selectors[11] = RouterHandler.pay.selector;
        selectors[12] = RouterHandler.pay.selector;
        selectors[13] = RouterHandler.pay.selector;
        selectors[14] = RouterHandler.refund.selector;
        selectors[15] = RouterHandler.refund.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    function _total() internal view returns (uint256 t) {
        for (uint256 i = 0; i < 3; i++) {
            t += actors[i].balance;
        }
        t += payee.balance + address(contractPayee).balance + address(router).balance + owner.balance
            + handler.sink().balance;
    }

    // 불변식 1: 돈이 나가는 곳은 둘뿐. 소유자와 제3자(sink)로는 한 푼도 가지 않고,
    // 사용자와 payee 의 잔액은 결제와 환불의 합계로만 설명되며, 전체 합은 변하지 않는다.
    function invariant_1_moneyLeavesOnlyToPayeeOrPayer() public view {
        assertEq(handler.sink().balance, FUNDS, "sink");
        assertEq(owner.balance, FUNDS, "owner");
        for (uint256 i = 0; i < 3; i++) {
            address a = actors[i];
            assertEq(a.balance + handler.paidBy(a), FUNDS + handler.refundedTo(a), "actor");
        }
        assertEq(payee.balance + handler.refundedBy(payee), FUNDS + handler.paidTo(payee), "eoa payee");
        assertEq(
            address(contractPayee).balance + handler.refundedBy(address(contractPayee)),
            handler.paidTo(address(contractPayee)),
            "contract payee"
        );
        assertEq(_total(), initialTotal, "conservation");
    }

    // 불변식 2: 컨트랙트는 돈을 보관하지 않는다.
    function invariant_2_routerHoldsNothing() public view {
        assertEq(address(router).balance, 0);
    }

    // 불변식 3: 같은 errandRef 는 한 번 결제, 한 번 환불. 기록과 유령 횟수가 같다.
    function invariant_3_oncePaidOnceRefunded() public view {
        for (uint256 i = 0; i < handler.REFS(); i++) {
            uint256 pc = handler.payCount(i);
            uint256 rc = handler.refundCount(i);
            assertLe(pc, 1, "pay once");
            assertLe(rc, 1, "refund once");
            assertLe(rc, pc, "refund needs pay");
            (,,,,, uint8 status,) = router.payments(handler.refs(i));
            uint8 expected = rc == 1 ? 2 : (pc == 1 ? 1 : 0);
            assertEq(status, expected, "status");
        }
    }

    // 불변식 4: 사용자 한도, 켜짐, 멈춤은 그 사용자 지갑만 바꾼다. 소유자도 못 바꾼다.
    // 거울에는 사용자 자신의 성공한 호출만 들어간다.
    function invariant_4_userSettingsOnlyChangedByUser() public view {
        for (uint256 i = 0; i < 3; i++) {
            address a = actors[i];
            assertEq(router.paused(a), handler.mirrorPaused(a), "paused");
            for (uint256 j = 0; j < 2; j++) {
                bytes32 sid = handler.services(j);
                (bool e, uint128 c, uint128 l, uint64 w, uint64 x) = router.userServices(a, sid);
                (bool me, uint128 mc, uint128 ml, uint64 mw, uint64 mx) = handler.mirror(a, sid);
                assertEq(e, me, "enabled");
                assertEq(c, mc, "cap");
                assertEq(l, ml, "limit");
                assertEq(w, mw, "window");
                assertEq(x, mx, "expires");
            }
        }
    }

    // 불변식 5: 창 사용량은 periodLimit 을 넘지 않는다.
    // pay 직후 사용량이 그 시점 한도 이하이고, 어떤 사용량도 지금까지 정한 가장 큰 한도를 넘지 않는다.
    function invariant_5_usageNeverAbovePeriodLimit() public view {
        assertFalse(handler.periodViolation(), "pay-time");
        assertFalse(handler.gateViolation(), "gate");
        for (uint256 i = 0; i < 3; i++) {
            for (uint256 j = 0; j < 2; j++) {
                bytes32 sid = handler.services(j);
                (, uint128 used,) = router.usage(actors[i], sid);
                assertLe(used, handler.maxLimitEver(actors[i], sid), "used");
                bytes32 key = handler.lastKey(actors[i], sid);
                assertEq(used, key == bytes32(0) ? 0 : handler.ghostSum(key), "ledger");
            }
        }
    }

    // 불변식 6: 소유자(운영자)는 서비스를 정지할 수 있지만 사용자 돈을 옮기거나 남의 결제를 환불시킬 수 없다.
    function invariant_6_ownerCannotMoveMoneyOrRefund() public view {
        assertFalse(handler.foreignRefundSucceeded(), "foreign refund");
        assertFalse(handler.payeeChangeSucceeded(), "payee changed");
        (address p0,) = router.services(handler.services(0));
        (address p1,) = router.services(handler.services(1));
        assertEq(p0, payee, "payee 0");
        assertEq(p1, address(contractPayee), "payee 1");
        assertEq(owner.balance, FUNDS, "owner balance");
    }

    /// 아무 것도 안 하는 인바리언트가 되지 않게 결제와 환불 횟수를 센다. 실행(run) 사이에 상태가 되돌려지므로
    /// 환경 변수로 누적하고, 128번 이상 돈 뒤에는 실행당 평균 결제 1회 이상, 환불 0.25회 이상,
    /// 사용량을 실제로 되돌려 준 환불 0.125회 이상을 요구한다.
    /// INVARIANT_STATS=true 로 돌리면 누적 횟수를 출력한다.
    function afterInvariant() public {
        uint256 runs = vm.envOr("STAT_RUNS", uint256(0)) + 1;
        uint256 pays = vm.envOr("STAT_PAY_OK", uint256(0)) + handler.payOk();
        uint256 payFails = vm.envOr("STAT_PAY_FAIL", uint256(0)) + handler.payFail();
        uint256 refunds = vm.envOr("STAT_REFUND_OK", uint256(0)) + handler.refundOk();
        uint256 refundFails = vm.envOr("STAT_REFUND_FAIL", uint256(0)) + handler.refundFail();
        uint256 credited = vm.envOr("STAT_REFUND_CREDITED", uint256(0)) + handler.refundCredited();
        vm.setEnv("STAT_RUNS", vm.toString(runs));
        vm.setEnv("STAT_PAY_OK", vm.toString(pays));
        vm.setEnv("STAT_PAY_FAIL", vm.toString(payFails));
        vm.setEnv("STAT_REFUND_OK", vm.toString(refunds));
        vm.setEnv("STAT_REFUND_FAIL", vm.toString(refundFails));
        vm.setEnv("STAT_REFUND_CREDITED", vm.toString(credited));
        if (runs >= 128) {
            assertGe(pays, runs, "too few successful pays");
            assertGe(refunds * 4, runs, "too few successful refunds");
            assertGe(credited * 8, runs, "too few refunds that credited usage back");
        }
        if (vm.envOr("INVARIANT_STATS", false)) {
            emit log_named_uint("STATS runs", runs);
            emit log_named_uint("STATS payOk", pays);
            emit log_named_uint("STATS payFail", payFails);
            emit log_named_uint("STATS refundOk", refunds);
            emit log_named_uint("STATS refundFail", refundFails);
            emit log_named_uint("STATS refundCredited", credited);
        }
    }

    /// 핸들러 자체가 결제와 환불을 해내는지 (한 번 직접 돌려 본다).
    function test_handler_completesPayAndRefund() public {
        handler.pay(0, 0, 10 ether, 0);
        assertEq(handler.payOk(), 1);
        handler.refund(0, 0);
        assertEq(handler.refundOk(), 1);
    }
}
