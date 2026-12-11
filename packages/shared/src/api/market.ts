import { z } from "zod";
import { DealStatus } from "../domain/status";
import { Species } from "../domain/status";
import { AddressSchema, Hex32Schema } from "../hex";

/**
 * 중고 (Y-17, docs/wiki/product/errands/market.md). 다른 사용자에게 보이는 것은 PeerView뿐이다
 * (실명, 번호, 지갑 주소 없음). 한계 가격(최저가, 최고가)은 어떤 타입에도 없다. 서버 안 MarketPrivate로만 다룬다.
 */
export const ReputationSchema = z.object({
  deals: z.number().int().nonnegative(),
  /** 평균 1~5. 거래가 0이면 null. */
  stars: z.number().min(1).max(5).nullable(),
  noShows: z.number().int().nonnegative(),
  verified: z.boolean(),
});
export type Reputation = z.infer<typeof ReputationSchema>;

export const PeerViewSchema = z.object({
  yongiName: z.string(),
  species: Species,
  reputation: ReputationSchema,
});
export type PeerView = z.infer<typeof PeerViewSchema>;

/**
 * 막은 사람 한 명 (GET /peer/blocks). 막기를 풀 때 peerRef를 쓴다. 앱은 다른 사용자의 user id를 받지 않는다 (Y-25):
 * peerRef는 서버가 HMAC으로 만든 불투명한 값이고 거래마다 다르다. 상대에게 보이는 것은 PeerView뿐.
 */
export const PeerCandidateSchema = PeerViewSchema.extend({ peerRef: z.string().min(1) });
export type PeerCandidate = z.infer<typeof PeerCandidateSchema>;

/** url은 서명된 짧은 주소. */
export const PhotoRefSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});
export type PhotoRef = z.infer<typeof PhotoRefSchema>;

export const ListingViewSchema = z.object({
  id: z.string().min(1),
  errandId: z.string().min(1),
  title: z.string(),
  body: z.string(),
  photos: z.array(PhotoRefSchema),
  priceShown: z.string(),
  area: z.string(),
  slots: z.array(z.string()),
  status: z.enum(["draft", "listed", "matched", "sold", "withdrawn"]),
  /** 판매자 본인에게만. 최저가 값은 화면에 '숨김'으로만 보이고, 값은 본인 수정 화면에서만. */
  floorSet: z.boolean().optional(),
});
export type ListingView = z.infer<typeof ListingViewSchema>;

export const WantViewSchema = z.object({
  id: z.string().min(1),
  errandId: z.string().min(1),
  summary: z.string(),
  conditions: z.array(z.string()),
  area: z.string(),
  status: z.enum(["draft", "wanting", "matched", "bought", "withdrawn"]),
});
export type WantView = z.infer<typeof WantViewSchema>;

/** 용이끼리 대화 한 줄 (걸러진 것). */
export const PeerLineSchema = z.object({
  from: z.enum(["mine", "theirs", "system"]),
  text: z.string(),
  at: z.number().int().nonnegative(),
  /** 흥정 제시가 (DR-109): 말 글에는 값이 없고 값은 여기 ("80,000원", 서버 글). 옛 서버에는 없다 */
  offer: z.object({ price: z.string().min(1) }).optional(),
});
export type PeerLine = z.infer<typeof PeerLineSchema>;

/** price, meetAt, place는 성사(proposed) 뒤에만. 상대 한계 가격은 어떤 타입에도 없다. */
export const DealViewSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["buyer", "seller"]),
  status: DealStatus,
  listing: ListingViewSchema,
  peer: PeerViewSchema,
  /** 이 거래의 상대를 가리키는 불투명한 값 (막기에 쓴다, Y-25). 상대의 user id가 아니다. */
  peerRef: z.string().min(1),
  /** 보는 사람 자기 쪽 심부름 id (판매자면 판매 심부름, 구매자면 구매 심부름). 내 중고에서 상세를 연다. */
  errandId: z.string().min(1),
  price: z.string().optional(),
  meetAt: z.number().int().nonnegative().optional(),
  place: z.string().optional(),
  holdEndsAt: z.number().int().nonnegative().optional(),
  /** 새 날을 다시 잡은 횟수 (판매자 "못 만났어"의 `round`, Y-40). 옛 서버에는 없다 (0으로 본다). */
  rescheduleCount: z.number().int().nonnegative().optional(),
  lines: z.array(PeerLineSchema),
  /** 정산이 끝난 거래의 별점 물음 글 ("별용이와 거래는 어땠어요?", 조사까지 서버가 맞춘다). 정산 전에는 없다 (내 중고 거래 상세의 별점 줄, DR-103). */
  rateFor: z.string().optional(),
  /** 이 거래에서 내가 준 별점 (서버가 기억한다, DR-103). 아직 안 줬으면 없다. */
  myRating: z.number().int().min(1).max(5).optional(),
});
export type DealView = z.infer<typeof DealViewSchema>;

/**
 * 대화 속 중고 카드 접기 (DR-98, 2026-12-09e DECISIONS 1절 10번). 중고 카드 사건(확인 카드, 진행 카드)에 실리는 접힌 줄 글.
 * 글은 서버가 쓴다 (금액, 날짜는 사실 그대로: "올렸어요 · 95,000원"). tone은 팔았어요, 샀어요만 good, 없으면 muted.
 * 확인 카드에서는 그 카드가 아직 그 물건의 마지막 사건인데 더는 눌릴 수 없을 때(시간이 지남, 끝난 카드) 그리는 줄이고,
 * 진행 카드(live_card)에서는 그 사건이 곧 그 물건의 지금 줄이다. 앱은 `itemKey`마다 마지막 사건 하나만 그린다.
 */
export const MarketFoldSchema = z.object({
  status: z.string().min(1),
  tone: z.enum(["muted", "good"]).optional(),
  /**
   * 거래가 살아 있는 단계의 줄(성사 확인, 팔기로, 돈 맡김, 건넴, 확인 중, 환불, 끝)이면 true. 이야기 중 줄은 이 단계 줄 뒤에 늦게 와도 그 줄을 대신하지 못한다 (앱이 그린다).
   * 안 팔기로, 지난 확인, 이야기 끝처럼 거래가 접힌 줄에는 없다 (물건이 다시 열려 새 이야기가 올 수 있다).
   */
  deal: z.literal(true).optional(),
});
export type MarketFold = z.infer<typeof MarketFoldSchema>;

/** 물건 키: 판매 쪽은 매물 id, 구매 쪽은 구함 id (한 물건에 대화 줄 하나, DR-98). 옛 서버의 사건에는 없다. */
export const MarketItemKeySchema = z.string().min(1);

/** 중고 확인 카드의 덧붙임 (ConfirmCard.market). */
export const MarketCardPartSchema = z.object({
  /** 매물 초안: 사진 줄과 사진 더하기 칸. */
  photos: z.array(PhotoRefSchema).optional(),
  canAddPhoto: z.boolean().optional(),
  /** 대화에서 보낸 사진을 매물 사진으로 가져온 장수 (DR-89). 있으면 사진 줄 아래 "대화에서 보낸 사진 {n}장을 넣었어요". */
  fromChatPhotos: z.number().int().positive().optional(),
  title: z.string().optional(),
  body: z.string().optional(),
  conditions: z.array(z.string()).optional(),
  /** 성사 카드: 매물 사진 한 장, 상대 본인 인증 표시. */
  thumb: PhotoRefSchema.optional(),
  peerVerified: z.boolean().optional(),
  /** 3일 남음 카드: 앱이 남은 날을 센다. */
  hold: z.object({ startedAtMs: z.number().int(), endsAtMs: z.number().int() }).optional(),
  /** 끝 카드: 마루 체인 영수증(explorer). */
  receiptUrl: z.string().optional(),
  /** 별점 물음 글 전체 ("별용이와 거래는 어땠어요?"). 서버가 조사까지 맞춰 쓴다. 환불로 끝난 카드에는 없다. */
  rateFor: z.string().optional(),
  /** 끝 카드: 별점을 보낼 거래 (구매자 쪽에서도 거래를 찾게, Y-25). */
  dealId: z.string().min(1).optional(),
  /** 끝 카드: 내가 이미 준 별점 (서버가 기억한다, DR-103). 있으면 카드는 크게 남지 않고 바로 접힌다. */
  myRating: z.number().int().min(1).max(5).optional(),
  /** info 메모를 흰 판 안에 그린다 (DR-112 내리기 카드의 "흥정 중이에요" 줄). 없으면 중고 카드의 info 메모는 판 밖 */
  noteInside: z.literal(true).optional(),
});
export type MarketCardPart = z.infer<typeof MarketCardPartSchema>;

/**
 * 에스크로 조건. quoteHash = keccak256(abi.encode(MarketTerms)) (escrow.md). 다른 서비스의 quoteHash(정규화 JSON)와 방식이 다르다 (Y-16).
 * amountAokrw는 bigint라 JSON에 싣지 않는다 (서버 안에서 해시를 만들 때만).
 */
export const MarketTermsSchema = z.object({
  errandRef: Hex32Schema,
  seller: AddressSchema,
  amountAokrw: z.bigint().nonnegative(),
  shipBy: z.number().int().nonnegative(),
  listingHash: Hex32Schema,
});
export type MarketTerms = z.infer<typeof MarketTermsSchema>;

export const DisputeReasonSchema = z.enum(["not_as_described", "broken", "missing_parts", "other"]);
export type DisputeReason = z.infer<typeof DisputeReasonSchema>;
