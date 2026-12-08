import type { ConfirmCard, ErrandView, PermsView, ServicePerm, ServiceView, WalletView } from "@yongi/shared";

/**
 * 개발 전용 화면 고정 데이터 (__DEV__ 일 때만 불린다, lib/dev-fixtures/index.ts). 대화 말고 다른 화면(지갑, 심부름, 권한, 서비스, 중고)을 찍으려고
 * 서버 응답을 흉내 낸다. 장면 이름의 `~`로 갈라 바꾼다 (예: `wallet~empty`). 정하지 않은 경로는 없다(undefined).
 */
const won = (n: number): string => (BigInt(n) * 10n ** 18n).toString();
const HASH = "0x" + "ab".repeat(32);
const ADDR = "0x9c2e" + "0".repeat(28) + "41ab5f3d";

export type Variant = string | undefined;

const wallet = (variant: Variant): WalletView => ({
  balance: won(variant === "empty" ? 0 : 128500),
  balanceText: variant === "empty" ? "0원" : "128,500원",
  address: ADDR as WalletView["address"],
  addressShort: "0x9c2e…41ab",
  recent:
    variant === "empty"
      ? []
      : [
          { title: "점심 주문", at: "오늘 12:40", amount: "-9,500원", direction: "out" },
          { title: "테스트 돈 받기", at: "어제 18:02", amount: "+100,000원", direction: "in", txHash: HASH as never },
          { title: "KTX 서울 부산", at: "12월 5일", amount: "-59,800원", direction: "out" },
        ],
  ...(variant === "nofaucet" ? {} : { faucet: { amountText: "100,000원", afterText: "받으면 228,500원이 돼요" } }),
});

const perm = (patch: Partial<ServicePerm> & { serviceId: ServicePerm["serviceId"]; name: string; icon: ServicePerm["icon"] }): ServicePerm => ({
  enabled: true,
  perTxCap: won(50000),
  periodLimit: won(200000),
  windowSec: 2592000,
  expiresAtMs: 4102444800000,
  used: won(30000),
  resetAtMs: 4102444800000,
  text: { until: "12월 7일까지", used: "20,000원 씀", limit: "150,000원까지", perTx: "5만 원까지", memo: "한 번에 5만 원까지" },
  ratio: 0.15,
  ...patch,
});

const permsView = (variant: Variant): PermsView => {
  if (variant === "empty") return { global: { perTxLimit: won(50000) }, services: [], ended: [], paused: { chain: false, server: false } };
  const services = [
    perm({ serviceId: "order-mock", name: "주문", icon: "order" }),
    perm({ serviceId: "transport-mock", name: "교통", icon: "train", ratio: 0.6, used: won(120000), text: { until: "2027년 1월 6일까지", used: "120,000원", limit: "200,000원", perTx: "50,000원", usedHelp: "이번 달에 쓴 돈" } }),
    perm({ serviceId: "reservation-mock", name: "예약", icon: "reserve", enabled: false, ratio: 0, used: won(0), text: { until: "꺼짐", used: "0원", limit: "200,000원", perTx: "50,000원" } }),
  ];
  const ended = [perm({ serviceId: "subscription-mock", name: "구독", icon: "subscribe", enabled: false, text: { until: "끝남", used: "10,000원", limit: "50,000원", perTx: "10,000원", ended: "12월 1일에 끝났어요" } })];
  return {
    global: { perTxLimit: won(50000) },
    services,
    ended,
    paused: { chain: variant === "paused", server: variant === "paused" || variant === "pausedhalf" },
  };
};

const services = (variant: Variant): ServiceView[] => [
  { id: "google-calendar", name: "구글 캘린더", desc: "일정을 보고 넣어요", icon: "calendar", group: "schedule", groupLabel: "일정", connectable: true, connected: variant !== "off", ...(variant === "off" ? {} : { connectionId: "c1" }), disconnect: { title: "구글 캘린더 연결을 끊을까요?", lines: [{ label: "끊으면", value: "일정을 못 봐요" }, { label: "다시 연결", value: "언제든 가능해요" }], say: "끊으면 일정 심부름은 못 해용." } },
  { id: "transport-timetable", name: "열차 시간표", desc: "시간표를 찾아요", icon: "train", group: "transport", groupLabel: "교통", connectable: false, connected: true },
  { id: "order-mock", name: "주문", desc: "음식을 주문해요", icon: "order", group: "errand", groupLabel: "심부름", connectable: false, connected: true },
  { id: "reservation-mock", name: "예약", desc: "식당을 예약해요", icon: "reserve", group: "call", groupLabel: "전화", connectable: false, connected: true },
];

const train = { dep: { time: "14:00", station: "서울" }, arr: { time: "16:40", station: "부산" }, trainType: "KTX" };
const errand = (patch: Partial<ErrandView> & { id: string; title: string }): ErrandView => ({
  kind: "order",
  status: "done",
  icon: "order",
  sub: "주문 서비스",
  amount: "9,500원",
  statusTag: { label: "다녀옴", tone: "muted" },
  struck: false,
  dayLabel: "오늘",
  ...patch,
});
const detail = (patch: Partial<NonNullable<ErrandView["detail"]>> = {}): NonNullable<ErrandView["detail"]> => ({
  headerIcon: "order",
  subtitle: "주문 서비스 · 9,500원",
  steps: [{ label: "보냄", at: "12:31", state: "done" }, { label: "가게가 받음", at: "12:32", state: "done" }, { label: "도착", at: "12:58", state: "done" }],
  lines: [{ label: "메뉴", value: "김밥 2줄, 어묵" }, { label: "합계", value: "9,500원", tone: "strong" }],
  ...patch,
});

const ERRANDS: ErrandView[] = [
  errand({ id: "e1", title: "점심 들고 오는 중", status: "running", statusTag: { label: "하는 중", tone: "accent" }, live: { startedAtMs: Date.now() - 95000, note: "만드는 중" } }),
  errand({ id: "e2", title: "김밥 2줄, 어묵", detail: detail() }),
  errand({ id: "e3", title: "서울 부산 KTX", kind: "train", icon: "train", sub: "교통 서비스", amount: "59,800원", dayLabel: "12월 5일", detail: detail({ headerIcon: "train", subtitle: "교통 서비스 · 59,800원", train, lines: [{ label: "날짜", value: "12월 5일 토요일" }, { label: "좌석", value: "일반실 1장" }, { label: "합계", value: "59,800원", tone: "strong" }] }) }),
  errand({ id: "e4", title: "성수 화로 예약", kind: "reservation", icon: "reserve", sub: "예약 서비스", amount: "20,000원", status: "cancelled", statusTag: { label: "취소됨", tone: "muted" }, amountTag: { label: "환불됨", tone: "muted" }, dayLabel: "12월 3일", detail: detail({ headerIcon: "reserve", subtitle: "예약 서비스 · 20,000원", refund: { label: "돌려받음", value: "20,000원" } }) }),
  errand({ id: "e5", title: "치킨 주문", status: "failed", statusTag: { label: "안 됐어요", tone: "danger" }, struck: true, dayLabel: "12월 2일" }),
];

const tabFilter = (tab: string | undefined): ErrandView[] => {
  if (tab === "running") return ERRANDS.filter((e) => e.status === "running");
  if (tab === "done") return ERRANDS.filter((e) => e.status === "done" || e.status === "cancelled");
  if (tab === "failed") return ERRANDS.filter((e) => e.status === "failed");
  return ERRANDS;
};

const receipt = { kind: "pay" as const, amount: "9,500원", title: "점심 주문", proofs: ["마루 체인이 확인했어요"], fromText: "내 지갑 0x9c2e…41ab", toText: "주문 서비스", atText: "오늘 12:58", txHashShort: "0xabab…abab", explorerUrl: "https://example.invalid/tx" };

const cancelCard = (variant: Variant): ConfirmCard =>
  variant === "late"
    ? { errandId: "e4", action: "cancel", variant: "pay", title: "지금 취소하면", say: "취소 기한이 지나서 보증금 20,000원은 돌려받지 못해요.", lines: [{ label: "못 돌려받는 돈", value: "20,000원" }], notes: [], noRefund: true, primary: { label: "그래도 취소", action: { do: "confirm" } }, secondary: { label: "그대로 둘래", action: { do: "dismiss" } }, consentToken: "ct", expiresAtMs: 4102444800000 }
    : { errandId: "e4", action: "cancel", variant: "pay", title: "예약을 취소할까요?", say: "정말 취소할까용?", lines: [{ label: "돌려받는 돈", value: "20,000원", tone: "strong" }, { label: "돌아오는 곳", value: "내 지갑" }, { label: "언제", value: "취소하면 바로" }], notes: [{ icon: "shield", text: "환불은 내 지갑으로만 와요. 마루 체인이 확인해요.", chain: true }], primary: { label: "취소하기", action: { do: "confirm" } }, secondary: { label: "그대로 둘래", action: { do: "dismiss" } }, consentToken: "ct", expiresAtMs: 4102444800000 };

const peer = { yongiName: "달용이", species: "water" as const, reputation: { deals: 12, stars: 4.8, noShows: 0, verified: true } };
const listing = { id: "l1", errandId: "e9", title: "에어팟 프로 2", body: "한 달 썼어요", photos: [], priceShown: "150,000원", area: "성수동", slots: ["토 오후"], status: "matched" as const, floorSet: true };
const deal = (status: "funded" | "handed" | "received" | "disputed" | "released", role: "buyer" | "seller") => ({
  id: "d1", role, status, listing, peer, peerRef: "pr1", errandId: "e9", price: "150,000원", meetAt: 4102444800000, place: "성수역 2번 출구", lines: [],
});

const pickAction = (optionId: string, text: string, extra: { seatClass?: string; slot?: string } = {}) => ({ label: "이걸로 할게요", action: { do: "pick" as const, optionId, text, ...extra } });
const optionDetail = (optionId: string, variant: Variant) =>
  variant === "train"
    ? {
        kind: "train" as const,
        title: "서울 → 부산",
        sub: "12월 5일 토요일 14:00, KTX 101",
        rows: [{ label: "소요 시간", value: "2시간 40분" }, { label: "정차", value: "대전, 동대구" }],
        chosen: "general",
        choices: [
          { id: "general", label: "일반실", price: "59,800원", note: "자리 남음", available: true, button: pickAction(optionId, "일반실로 해 줘", { seatClass: "general" }) },
          { id: "special", label: "특실", price: "83,700원", note: "자리 5개", available: true, button: pickAction(optionId, "특실로 해 줘", { seatClass: "special" }) },
          { id: "stand", label: "입석", price: "41,900원", note: "매진", available: false, button: pickAction(optionId, "입석으로 해 줘", { seatClass: "stand" }) },
        ],
      }
    : {
        kind: "reserve" as const,
        title: "을지로 골목집",
        sub: "저녁 7시, 4명",
        slotsLabel: "금요일 빈 시간",
        chosen: "19",
        rows: [{ label: "예약금", value: "없음" }, { label: "자리", value: "창가 테이블" }],
        button: pickAction(optionId, "을지로로 해 줘"),
        slots: [
          { id: "18", label: "6시", button: pickAction(optionId, "6시로 해 줘", { slot: "18" }) },
          { id: "19", label: "7시", button: pickAction(optionId, "7시로 해 줘", { slot: "19" }) },
          { id: "20", label: "8시", button: pickAction(optionId, "8시로 해 줘", { slot: "20" }) },
        ],
      };

/** 장면(variant)에 따른 응답. 없으면 undefined (그 경로는 고정 데이터가 없다). */
export function screenReply(method: string, pathname: string, query: URLSearchParams, scene: string): unknown {
  const [area, variant] = scene.split("~") as [string, Variant];
  const p = pathname.replace(/^\/api/, "");
  if (method === "GET" && p === "/wallet") return wallet(area === "wallet" || area === "topup" ? variant : undefined);
  if (method === "GET" && p === "/perms") return permsView(area === "perms" ? variant : undefined);
  const permOne = /^\/perms\/([^/]+)$/.exec(p);
  if (method === "GET" && permOne) return permsView(undefined).services.find((s) => s.serviceId === permOne[1]) ?? permsView(undefined).services[0];
  if (method === "GET" && p === "/services") return { services: services(area === "services" ? variant : undefined) };
  if (method === "GET" && p === "/connections") return { connections: variant === "off" ? [] : [{ id: "c1", serviceId: "google-calendar", status: variant === "expired" ? "expired" : "connected", level: "read" }] };
  if (method === "GET" && p === "/errands/stats") return { doneCount: 14 };
  if (method === "GET" && p === "/errands") {
    if (area === "errands" && variant === "empty") return { errands: [] };
    return { errands: tabFilter(query.get("tab") ?? undefined) };
  }
  const errandOne = /^\/errands\/([^/]+)$/.exec(p);
  if (method === "GET" && errandOne) {
    const found = ERRANDS.find((e) => e.id === errandOne[1]) ?? ERRANDS[1]!;
    return { errand: found, receipt, ...(found.id === "e4" ? { refundReceipt: { ...receipt, kind: "refund", title: "예약 취소", amount: "20,000원" } } : {}), cancellable: found.status !== "cancelled" };
  }
  if (method === "POST" && /^\/errands\/[^/]+\/cancel\/prepare$/.test(p)) return { card: cancelCard(area === "cancel" ? variant : undefined) };
  if (method === "GET" && p === "/notifications/settings") return { storeAccepted: true, done: true, failed: true, subscriptionReminder: false, quietHours: { startMin: 1320, endMin: 420 } };
  if (method === "GET" && p === "/market/mine") return { listings: [{ ...listing, status: "listed" }], wants: [{ id: "w1", errandId: "e8", summary: "닌텐도 스위치", conditions: ["20만원 이하"], area: "강남", status: "wanting" }], deals: [deal("handed", "seller")] };
  if (method === "GET" && p === "/market/me/reputation") return { deals: 12, stars: 4.8, noShows: 0, verified: true };
  const dealOne = /^\/market\/deals\/([^/]+)$/.exec(p);
  if (method === "GET" && dealOne) return deal("received", "buyer");
  const optionOne = /^\/errands\/[^/]+\/options\/([^/]+)$/.exec(p);
  if (method === "GET" && optionOne) return optionDetail(optionOne[1] ?? "", area === "option" ? variant : undefined);
  if (method === "GET" && p === "/peer/blocks") return { blocked: [] };
  return undefined;
}
