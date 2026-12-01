// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ErrandRouter} from "../src/ErrandRouter.sol";
import {MarketEscrow} from "../src/MarketEscrow.sol";
import {MockIdentityRegistry} from "./mocks/MockIdentityRegistry.sol";

/// 무작위 호출 묶음. 호출마다 "지금 상태에서 성공해야 하는가"를 독립 모델(ghost)로 예측하고, 실제와 다르면 표시한다.
/// 성공한 호출만 유령 장부(돈 흐름, 상태)에 반영한다.
contract EscrowHandler is Test {
    ErrandRouter public immutable router;
    MarketEscrow public immutable escrow;
    address public immutable owner;
    address public immutable operator;
    address public immutable resolver;
    address public immutable stranger;
    bytes32 public constant MARKET = keccak256("market");

    uint256 public constant REFS = 12;
    uint256 public constant NB = 2; // 구매자 수
    uint256 public constant NS = 2; // 판매자 수
    uint64 internal constant WIN = 3 days;

    address[2] public buyers;
    uint256[2] public buyerPks;
    address[2] public sellers;
    uint256[2] public sellerPks;

    // 유령: 거래마다
    bool[12] public gPaid;
    bool[12] public gOpened;
    uint8[12] public gStatus; // 0 아직 안 열림, 1..6 에스크로 상태와 같은 뜻
    uint8[12] public gBuyer;
    uint8[12] public gSeller;
    uint128[12] public gAmount;
    uint64[12] public gShipBy;
    uint64[12] public gShippedAt;
    uint64[12] public gReceivedAt;
    bytes32[12] public gListing;
    uint256[12] public releaseCount;
    uint256[12] public refundCount;

    // 유령: 돈 흐름
    mapping(address => uint256) public paidBy; // 구매자가 라우터로 낸 합계
    mapping(address => uint256) public refundedTo; // 구매자가 환불로 받은 합계
    mapping(address => uint256) public releasedTo; // 판매자가 받은 합계
    uint256 public strandedSum; // 결제는 됐지만 아직 열리지 않은 돈

    // 위반 표시 (참이 되면 안 된다)
    bool public modelMismatch; // 성공 여부가 모델 예측과 다름 (순서, 기한 경계, 권한, 상태)
    bool public ethAccepted; // 라우터 아닌 곳에서 보낸 돈을 받았다
    bool public badOpenAccepted; // 틀린 조건이나 결제 없는 열기가 통과했다
    bool public soloBuyerRefund; // 구매자 서명만으로 환불되었다
    string public lastMismatch;

    // 진행 횟수
    uint256 public nFund;
    uint256 public nOpen;
    uint256 public nShip;
    uint256 public nReceive;
    uint256 public nRelease;
    uint256 public nRefundUnshipped;
    uint256 public nDispute;
    uint256 public nResolveSeller;
    uint256 public nResolveBuyer;
    uint256 public nSettleSeller;
    uint256 public nSettleBuyer;
    uint256 public nRejectedAsPredicted; // 안 되어야 하는 호출이 실제로 막힌 횟수

    constructor(
        ErrandRouter r,
        MarketEscrow e,
        address owner_,
        address operator_,
        address resolver_,
        address stranger_
    ) {
        router = r;
        escrow = e;
        owner = owner_;
        operator = operator_;
        resolver = resolver_;
        stranger = stranger_;
        for (uint256 i = 0; i < NB; i++) {
            (buyers[i], buyerPks[i]) = makeAddrAndKey(string.concat("buyer", vm.toString(i)));
        }
        for (uint256 i = 0; i < NS; i++) {
            (sellers[i], sellerPks[i]) = makeAddrAndKey(string.concat("seller", vm.toString(i)));
        }
    }

    // ------------------------------------------------------------ 도우미
    function _terms(uint256 i) internal view returns (MarketEscrow.MarketTerms memory) {
        return MarketEscrow.MarketTerms({
            errandRef: bytes32(i + 1),
            seller: sellers[gSeller[i]],
            amount: gAmount[i],
            shipBy: gShipBy[i],
            listingHash: gListing[i]
        });
    }

    function ref(uint256 i) public pure returns (bytes32) {
        return bytes32(i + 1);
    }

    /// 원하는 상태의 거래를 시드부터 훑어 찾는다. 없으면 시드 자리를 그대로 쓴다 (안 되어야 하는 호출도 해 본다).
    function _pick(uint256 seed, uint8 want) internal view returns (uint256) {
        for (uint256 k = 0; k < REFS; k++) {
            uint256 i = (seed + k) % REFS;
            if (gStatus[i] == want) return i;
        }
        return seed % REFS;
    }

    function _who(uint256 i, uint256 w) internal view returns (address) {
        uint256 k = w % 5;
        if (k == 0) return sellers[gSeller[i]];
        if (k == 1) return operator;
        if (k == 2) return buyers[gBuyer[i]];
        if (k == 3) return stranger;
        return resolver;
    }

    function _flag(bool ok, bool predicted, string memory what) internal {
        if (ok != predicted) {
            modelMismatch = true;
            lastMismatch = what;
        } else if (!ok) {
            nRejectedAsPredicted += 1;
        }
    }

    function _finishRelease(uint256 i) internal {
        gStatus[i] = 5;
        releaseCount[i] += 1;
        releasedTo[sellers[gSeller[i]]] += gAmount[i];
    }

    function _finishRefund(uint256 i) internal {
        gStatus[i] = 6;
        refundCount[i] += 1;
        refundedTo[buyers[gBuyer[i]]] += gAmount[i];
    }

    // ------------------------------------------------------------ 결제와 열기
    /// 구매자가 라우터로 결제만 한다 (에스크로는 아직 안 열렸다).
    function fund(uint256 bSeed, uint256 sSeed, uint256 amount, uint256 shipSeed, uint256 listing) public {
        uint256 i = type(uint256).max;
        for (uint256 k = 0; k < REFS; k++) {
            if (!gPaid[k]) {
                i = k;
                break;
            }
        }
        if (i == type(uint256).max) return;
        gBuyer[i] = uint8(bSeed % NB);
        gSeller[i] = uint8(sSeed % NS);
        gAmount[i] = uint128(bound(amount, 1, 1000 ether));
        gShipBy[i] = uint64(block.timestamp + bound(shipSeed, 6 hours, 3 days));
        gListing[i] = keccak256(abi.encode(listing));
        MarketEscrow.MarketTerms memory t = _terms(i);
        address b = buyers[gBuyer[i]];
        vm.prank(b);
        try router.pay{value: t.amount}(MARKET, t.errandRef, keccak256(abi.encode(t))) {
            gPaid[i] = true;
            nFund += 1;
            paidBy[b] += t.amount;
            strandedSum += t.amount;
        } catch {}
    }

    function open(uint256 seed, uint256 tamper) public {
        uint256 i = REFS;
        for (uint256 k = 0; k < REFS; k++) {
            uint256 j = (seed + k) % REFS;
            if (gPaid[j] && !gOpened[j]) {
                i = j;
                break;
            }
        }
        if (i == REFS) return;
        MarketEscrow.MarketTerms memory t = _terms(i);
        if (tamper % 8 == 0) {
            // 틀린 조건: 거래가 아직 안 열렸으므로 반드시 BadTerms 로 막혀야 한다
            t.listingHash = keccak256("tampered");
            vm.prank(stranger);
            try escrow.open(t) {
                badOpenAccepted = true;
            } catch {
                nRejectedAsPredicted += 1;
            }
            return;
        }
        vm.prank(stranger);
        try escrow.open(t) {
            gOpened[i] = true;
            gStatus[i] = 1;
            nOpen += 1;
            strandedSum -= t.amount;
        } catch {
            modelMismatch = true;
            lastMismatch = "open";
        }
    }

    /// 결제가 없는 거래, 이미 열린 거래를 다시 여는 시도는 막혀야 한다.
    function openInvalid(uint256 seed) public {
        uint256 i = seed % REFS;
        if (gOpened[i]) {
            MarketEscrow.MarketTerms memory t = _terms(i);
            vm.prank(stranger);
            try escrow.open(t) {
                badOpenAccepted = true;
            } catch {
                nRejectedAsPredicted += 1;
            }
        } else if (!gPaid[i]) {
            MarketEscrow.MarketTerms memory t2 = MarketEscrow.MarketTerms(ref(i), sellers[0], 1 ether, 1, bytes32(0));
            vm.prank(stranger);
            try escrow.open(t2) {
                badOpenAccepted = true;
            } catch {
                nRejectedAsPredicted += 1;
            }
        }
    }

    // ------------------------------------------------------------ 상태 이동
    function ship(uint256 seed, uint256 w) public {
        uint256 i = _pick(seed, 1);
        address who = _who(i, w);
        bool predicted = gStatus[i] == 1 && (who == sellers[gSeller[i]] || who == operator) && block.timestamp <= gShipBy[i];
        vm.prank(who);
        bool ok;
        try escrow.markShipped(ref(i)) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "ship");
        if (ok) {
            gStatus[i] = 2;
            gShippedAt[i] = uint64(block.timestamp);
            nShip += 1;
        }
    }

    function receive_(uint256 seed, uint256 w) public {
        uint256 i = _pick(seed, 2);
        address who = _who(i, w);
        bool predicted = gStatus[i] == 2 && (who == buyers[gBuyer[i]] || who == operator);
        vm.prank(who);
        bool ok;
        try escrow.markReceived(ref(i)) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "receive");
        if (ok) {
            gStatus[i] = 3;
            gReceivedAt[i] = uint64(block.timestamp);
            nReceive += 1;
        }
    }

    function release(uint256 seed, uint256 w) public {
        uint256 i = _pick(seed, 3);
        address who = _who(i, w); // 누구나
        bool predicted = gStatus[i] == 3 && block.timestamp >= uint256(gReceivedAt[i]) + WIN;
        vm.prank(who);
        bool ok;
        try escrow.release(ref(i)) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "release");
        if (ok) {
            _finishRelease(i);
            nRelease += 1;
        }
    }

    function refundUnshipped(uint256 seed, uint256 w) public {
        uint256 i = _pick(seed, 1);
        address who = _who(i, w); // 누구나
        bool predicted = gStatus[i] == 1 && block.timestamp > gShipBy[i];
        vm.prank(who);
        bool ok;
        try escrow.refundUnshipped(ref(i)) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "refundUnshipped");
        if (ok) {
            _finishRefund(i);
            nRefundUnshipped += 1;
        }
    }

    function dispute(uint256 seed, uint256 w) public {
        uint8 want = seed % 2 == 0 ? 3 : 2;
        uint256 i = _pick(seed / 2, want);
        address who = _who(i, w);
        bool predicted;
        if (gStatus[i] == 2 || gStatus[i] == 3) {
            uint256 until = (gStatus[i] == 3 ? uint256(gReceivedAt[i]) : uint256(gShippedAt[i])) + WIN;
            predicted = (who == buyers[gBuyer[i]] || who == operator) && block.timestamp < until;
        }
        vm.prank(who);
        bool ok;
        try escrow.dispute(ref(i)) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "dispute");
        if (ok) {
            gStatus[i] = 4;
            nDispute += 1;
        }
    }

    function resolve(uint256 seed, bool toSeller, uint256 w) public {
        uint256 i = _pick(seed, 4);
        address who = w % 4 == 0 ? _who(i, w) : resolver; // 대부분 판정자, 가끔 다른 주소
        bool predicted = gStatus[i] == 4 && who == resolver;
        vm.prank(who);
        bool ok;
        try escrow.resolve(ref(i), toSeller) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "resolve");
        if (ok) {
            if (toSeller) {
                _finishRelease(i);
                nResolveSeller += 1;
            } else {
                _finishRefund(i);
                nResolveBuyer += 1;
            }
        }
    }

    function _sig(uint256 pk, uint256 i, bool toSeller, uint64 deadline) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, escrow.settleDigest(ref(i), toSeller, deadline));
        return abi.encodePacked(r, s, v);
    }

    /// mode 0: 둘 다 맞게 서명, 1: 구매자만 맞음(판매자 칸에 구매자 키), 2: 판매자만 맞음, 3: 반대 방향 서명, 4: 서명 비어 있음.
    /// dl: 0 이미 지난 기한(TooLate), 1 정확히 지금(된다), 그 밖에는 하루 뒤.
    function settle(uint256 seed, uint256 stateSeed, bool toSeller, uint256 mode, uint256 dl) public {
        uint64 deadline = dl % 8 == 0 ? uint64(block.timestamp - 1) : (dl % 8 == 1 ? uint64(block.timestamp) : uint64(block.timestamp + 1 days));
        uint256 i = _pick(seed, uint8(1 + (stateSeed % 4)));
        mode = mode % 5;
        uint256 bpk = buyerPks[gBuyer[i]];
        uint256 spk = sellerPks[gSeller[i]];
        bytes memory sb;
        bytes memory ss;
        bool sigsOk = false;
        if (mode == 0) {
            sb = _sig(bpk, i, toSeller, deadline);
            ss = _sig(spk, i, toSeller, deadline);
            sigsOk = true;
        } else if (mode == 1) {
            sb = _sig(bpk, i, toSeller, deadline);
            ss = _sig(bpk, i, toSeller, deadline);
        } else if (mode == 2) {
            sb = _sig(spk, i, toSeller, deadline);
            ss = _sig(spk, i, toSeller, deadline);
        } else if (mode == 3) {
            sb = _sig(bpk, i, !toSeller, deadline);
            ss = _sig(spk, i, !toSeller, deadline);
        }
        bool predicted = gStatus[i] >= 1 && gStatus[i] <= 4 && sigsOk && block.timestamp <= deadline;
        vm.prank(stranger);
        bool ok;
        try escrow.settleByBoth(ref(i), toSeller, deadline, sb, ss) {
            ok = true;
        } catch {}
        _flag(ok, predicted, "settle");
        if (ok) {
            if (toSeller) {
                _finishRelease(i);
                nSettleSeller += 1;
            } else {
                _finishRefund(i);
                nSettleBuyer += 1;
            }
        } else if (mode == 1 && !toSeller) {
            // 구매자만 서명한 환불은 통하지 않았다 (통했다면 ok 가 참이고 위 _flag 가 잡는다)
        }
    }

    /// 무작위 거래 하나를 모델이 허용하는 다음 단계로 한 칸 진행시킨다 (흐름이 끝까지 가도록). 기한 경계 앞뒤로도 간다.
    function progress(uint256 seed) external {
        uint256 i = seed % REFS;
        uint256 r = seed >> 40;
        if (r % 4 != 0) {
            // 대부분은 이미 진행 중인 거래를 우선 (끝까지 가게)
            uint8[4] memory order = [uint8(3), 2, 4, 1];
            for (uint256 k = 0; k < 4; k++) {
                for (uint256 j = 0; j < REFS; j++) {
                    if (gStatus[(i + j) % REFS] == order[(k + (r >> 8)) % 4]) {
                        i = (i + j) % REFS;
                        k = 4;
                        break;
                    }
                }
            }
        }
        if (!gPaid[i]) {
            fund(seed >> 8, seed >> 16, seed >> 24, seed >> 32, seed >> 48);
        } else if (!gOpened[i]) {
            open(i, 1);
        } else if (gStatus[i] == 1) {
            if (r % 4 == 0) {
                _warpTo(uint256(gShipBy[i]) + 1);
                refundUnshipped(i, 3);
            } else {
                ship(i, r % 2);
            }
        } else if (gStatus[i] == 2) {
            if (r % 4 == 0) dispute(2 * i + 1, 2);
            else receive_(i, 2 - (r % 2)); // 구매자 또는 운영자
        } else if (gStatus[i] == 3) {
            uint256 edge = uint256(gReceivedAt[i]) + WIN;
            if (r % 3 == 0) {
                _warpTo(edge - 1);
                dispute(2 * i, 2);
            } else if (r % 3 == 1) {
                _warpTo(edge);
                release(i, 3);
            } else {
                _warpTo(edge);
                dispute(2 * i, 2); // 3일째에는 이미 닫혔다
                release(i, 3);
            }
        } else if (gStatus[i] == 4) {
            if (r % 3 == 0) settle(i, 3, r % 2 == 0, 0, 2);
            else resolve(i, r % 2 == 0, 1);
        }
    }

    function _warpTo(uint256 t) internal {
        if (t > block.timestamp) vm.warp(t);
    }

    /// 라우터 아닌 곳에서 돈을 보내면 받지 않는다.
    function sendEth(uint256 amount) external {
        uint256 v = bound(amount, 1, 1 ether);
        vm.deal(stranger, stranger.balance + v);
        uint256 before = address(escrow).balance;
        vm.prank(stranger);
        (bool ok,) = address(escrow).call{value: v}("");
        if (ok || address(escrow).balance != before) ethAccepted = true;
        vm.deal(stranger, stranger.balance - v);
    }

    // ------------------------------------------------------------ 시간
    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 3 hours));
    }

    /// 경계 바로 앞이나 바로 뒤로 간다 (shipBy, 건넨 시각 + 3일, 받은 시각 + 3일).
    function warpToEdge(uint256 seed) external {
        uint256 i = seed % REFS;
        uint256 edge;
        if (gStatus[i] == 1) edge = gShipBy[i];
        else if (gStatus[i] == 2) edge = uint256(gShippedAt[i]) + WIN;
        else if (gStatus[i] == 3) edge = uint256(gReceivedAt[i]) + WIN;
        else return;
        uint256 target = edge - 1 + (seed / REFS) % 3; // edge-1, edge, edge+1
        if (target > block.timestamp) vm.warp(target);
    }
}

/// 에스크로 불변식. 핸들러가 무작위로 호출하고, 매 호출 뒤 아래를 확인한다.
contract EscrowInvariantsTest is Test {
    ErrandRouter internal router;
    MarketEscrow internal escrow;
    EscrowHandler internal handler;
    MockIdentityRegistry internal registry;

    address internal owner = makeAddr("owner");
    address internal operator = makeAddr("operator");
    address internal resolver = makeAddr("resolver");
    address internal stranger = makeAddr("stranger");
    uint256 internal constant FUNDS = 100_000_000 ether;
    uint256 internal initialTotal;

    function setUp() public {
        vm.warp(100 days);
        registry = new MockIdentityRegistry();
        ErrandRouter impl = new ErrandRouter();
        router = ErrandRouter(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(ErrandRouter.initialize, (owner, address(registry)))))
        );
        escrow = new MarketEscrow(owner, address(router), operator, resolver);
        vm.prank(owner);
        router.registerService(keccak256("market"), address(escrow));
        handler = new EscrowHandler(router, escrow, owner, operator, resolver, stranger);
        for (uint256 i = 0; i < 2; i++) {
            address b = handler.buyers(i);
            registry.mint(b);
            vm.deal(b, FUNDS);
            vm.startPrank(b);
            router.enroll();
            router.setServiceLimit(keccak256("market"), true, 0, 1_000_000_000 ether, 1 days, 0);
            vm.stopPrank();
            vm.deal(handler.sellers(i), FUNDS);
        }
        vm.deal(owner, FUNDS);
        vm.deal(operator, FUNDS);
        vm.deal(resolver, FUNDS);
        vm.deal(stranger, FUNDS);
        initialTotal = _total();
        targetContract(address(handler));
        bytes4[] memory sel = new bytes4[](26);
        sel[0] = EscrowHandler.fund.selector;
        sel[1] = EscrowHandler.fund.selector;
        sel[2] = EscrowHandler.open.selector;
        sel[3] = EscrowHandler.open.selector;
        sel[4] = EscrowHandler.openInvalid.selector;
        sel[5] = EscrowHandler.ship.selector;
        sel[6] = EscrowHandler.ship.selector;
        sel[7] = EscrowHandler.receive_.selector;
        sel[8] = EscrowHandler.receive_.selector;
        sel[9] = EscrowHandler.release.selector;
        sel[10] = EscrowHandler.release.selector;
        sel[11] = EscrowHandler.refundUnshipped.selector;
        sel[12] = EscrowHandler.ship.selector;
        sel[13] = EscrowHandler.resolve.selector;
        sel[14] = EscrowHandler.settle.selector;
        sel[15] = EscrowHandler.sendEth.selector;
        sel[16] = EscrowHandler.warp.selector;
        sel[17] = EscrowHandler.warpToEdge.selector;
        sel[18] = EscrowHandler.progress.selector;
        sel[19] = EscrowHandler.release.selector;
        for (uint256 k = 20; k < 26; k++) sel[k] = EscrowHandler.progress.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: sel}));
    }

    function _total() internal view returns (uint256 t) {
        for (uint256 i = 0; i < 2; i++) {
            t += handler.buyers(i).balance + handler.sellers(i).balance;
        }
        t += owner.balance + operator.balance + resolver.balance + stranger.balance;
        t += address(router).balance + address(escrow).balance;
    }

    // 불변식 1: 돈은 판매자 지갑과 원래 구매자 지갑으로만 나간다. 소유자, 운영자, 판정자, 제3자는 한 푼도 받지 않고,
    // 구매자와 판매자의 잔액은 결제, 환불, 정산의 합계로만 설명되며, 전체 합은 변하지 않는다.
    function invariant_1_moneyGoesOnlyToSellerOrOriginalBuyer() public view {
        assertEq(owner.balance, FUNDS, "owner");
        assertEq(operator.balance, FUNDS, "operator");
        assertEq(resolver.balance, FUNDS, "resolver");
        assertEq(stranger.balance, FUNDS, "stranger");
        for (uint256 i = 0; i < 2; i++) {
            address b = handler.buyers(i);
            address s = handler.sellers(i);
            assertEq(b.balance + handler.paidBy(b), FUNDS + handler.refundedTo(b), "buyer");
            assertEq(s.balance, FUNDS + handler.releasedTo(s), "seller");
        }
        assertEq(_total(), initialTotal, "conservation");
        assertEq(address(router).balance, 0, "router holds nothing");
    }

    // 불변식 2: 에스크로가 쥔 돈 = 끝나지 않은 거래(Funded, Shipped, Received, Disputed)의 금액 합 + 아직 안 열린 결제.
    // 끝난 거래의 돈은 에스크로에 남지 않는다. 판정자가 금액을 바꿀 수 없다.
    function invariant_2_escrowBalanceEqualsLiveDeals() public view {
        uint256 live;
        for (uint256 i = 0; i < handler.REFS(); i++) {
            (, uint128 amount,,,, uint8 status) = escrow.deals(handler.ref(i));
            if (status >= 1 && status <= 4) live += amount;
            if (status != 0) assertEq(amount, handler.gAmount(i), "amount never changes");
        }
        assertEq(address(escrow).balance, live + handler.strandedSum(), "balance");
    }

    // 불변식 3: 거래마다 풀림 또는 환불 중 하나, 그리고 한 번만. 상태는 모델과 같고, 끝난 상태는 다시 바뀌지 않는다.
    function invariant_3_finishOnceAndStatusMatchesModel() public view {
        for (uint256 i = 0; i < handler.REFS(); i++) {
            assertLe(handler.releaseCount(i) + handler.refundCount(i), 1, "finished once");
            (address s,,,, uint64 receivedAt, uint8 status) = escrow.deals(handler.ref(i));
            assertEq(status, handler.gStatus(i), "status");
            if (status != 0) {
                assertEq(s, handler.sellers(handler.gSeller(i)), "seller fixed by terms");
            }
            if (status >= 3 && status != 6) {
                assertEq(receivedAt == 0, handler.gReceivedAt(i) == 0, "receivedAt");
            }
            // 라우터 기록과 같은 이야기: 환불된 거래만 라우터에서도 Refunded
            (,,,,, uint8 rs,) = router.payments(handler.ref(i));
            assertEq(rs == 2, status == 6, "router refunded iff escrow refunded");
        }
    }

    // 불변식 4: 호출마다 모델 예측과 실제가 같다. 곧 검사 순서와 기한 경계(shipBy 앞뒤, 받은 시각 + 3일 앞뒤)와 권한이 위키대로이고,
    // 이의는 3일 안, 풀기는 3일 뒤, 판정은 판정자만, 구매자 혼자 환불하는 길은 없다.
    function invariant_4_everyCallMatchesTheSpecModel() public view {
        assertFalse(handler.modelMismatch(), handler.lastMismatch());
        assertFalse(handler.badOpenAccepted(), "bad open");
        assertFalse(handler.ethAccepted(), "stray eth");
    }

    /// 아무 것도 안 하는 인바리언트가 되지 않게 횟수를 센다. 실행 사이에 상태가 되돌려지므로 환경 변수로 누적하고,
    /// 50번 넘게 돈 뒤에는 실행당 평균 횟수가 아래 문턱을 넘어야 한다. INVARIANT_STATS=true 로 누적 횟수를 출력한다.
    function afterInvariant() public {
        string[13] memory names = [
            "RUNS", "FUND", "OPEN", "SHIP", "RECEIVE", "RELEASE", "REFUND", "DISPUTE", "RESOLVE_S", "RESOLVE_B",
            "SETTLE_S", "SETTLE_B", "REJECTED"
        ];
        uint256[13] memory add = [
            uint256(1),
            handler.nFund(),
            handler.nOpen(),
            handler.nShip(),
            handler.nReceive(),
            handler.nRelease(),
            handler.nRefundUnshipped(),
            handler.nDispute(),
            handler.nResolveSeller(),
            handler.nResolveBuyer(),
            handler.nSettleSeller(),
            handler.nSettleBuyer(),
            handler.nRejectedAsPredicted()
        ];
        uint256[13] memory total;
        for (uint256 k = 0; k < 13; k++) {
            string memory key = string.concat("ESTAT_", names[k]);
            total[k] = vm.envOr(key, uint256(0)) + add[k];
            vm.setEnv(key, vm.toString(total[k]));
        }
        uint256 runs = total[0];
        if (vm.envOr("INVARIANT_STATS", false)) {
            for (uint256 k = 0; k < 13; k++) {
                emit log_named_uint(string.concat("STATS ", names[k]), total[k]);
            }
        }
        if (runs >= 50) {
            assertGe(total[1], runs, "too few successful funds");
            assertGe(total[2], runs, "too few successful opens");
            assertGe(total[3], runs / 2, "too few ships");
            assertGe(total[4], runs / 4, "too few receives");
            assertGe(total[5], runs / 8, "too few releases");
            assertGe(total[6], runs / 8, "too few unshipped refunds");
            assertGe(total[7], runs / 8, "too few disputes");
            assertGe(total[8] + total[9], runs / 16, "too few resolves");
            assertGe(total[10] + total[11], runs / 16, "too few settles");
            assertGe(total[12], runs, "too few rejected calls");
        }
    }

    /// 핸들러 자체가 흐름을 끝까지 해내는지 (직접 돌려 본다).
    function test_handler_completesFlows() public {
        handler.fund(0, 0, 10 ether, 0, 1); // shipBy = 지금 + 6시간
        handler.open(0, 1);
        handler.ship(0, 0);
        handler.receive_(0, 2);
        handler.warp(3 days);
        handler.warpToEdge(0);
        vm.warp(block.timestamp + 3 days);
        handler.release(0, 3);
        assertEq(handler.nRelease(), 1);
        handler.fund(0, 1, 5 ether, 0, 2);
        handler.open(0, 1);
        vm.warp(block.timestamp + 6 hours + 1);
        handler.refundUnshipped(0, 3);
        assertEq(handler.nRefundUnshipped(), 1);
        assertFalse(handler.modelMismatch(), handler.lastMismatch());
    }
}
