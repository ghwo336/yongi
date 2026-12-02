/**
 * 용이끼리 말 거르기 (safety/privacy.md "중고 거래", peer.md). 전화번호, 이메일, 링크, 계좌, 메신저 아이디, "따로 연락" 같은 말이
 * 한 줄에 하나라도 있으면 그 줄 전체를 `[가려짐]`으로 바꾼다. 원문은 어디에도 저장하지 않는다.
 * 저장소는 `FilteredText`만 받는다 (이 함수를 거치지 않은 글이 DB에 들어갈 수 없게).
 * 글은 먼저 정규화한다: 전각 숫자와 글자(０１０), 숨은 글자(영폭 공백), 하이픈 대신 쓰는 글자(ㅡ, 긴 줄)를 맞춘 뒤 본다.
 */
declare const filteredBrand: unique symbol;
export type FilteredText = string & { readonly [filteredBrand]: true };

export const MASKED = "[가려짐]";
export type FilterResult = { text: FilteredText; filtered: boolean };

const KOREAN_DIGITS: Record<string, string> = { 공: "0", 영: "0", 일: "1", 이: "2", 삼: "3", 사: "4", 오: "5", 육: "6", 칠: "7", 팔: "8", 구: "9" };
/** 숫자 사이에 끼는 글자: 공백, 하이픈과 비슷한 줄(ㅡ, 긴 줄, 마이너스), 점, 쉼표, 슬래시, 괄호, 밑줄, 가운뎃점, 물결, 별, 세로줄, 쌍점, 한글 빈칸. */
const SEPARATOR_CHARS = "\\s\\-.,/()_·ㆍ~*ㅡ\\u1173\\u3164\\u1160\\u2010-\\u2015\\u2212\\u30fc\\u3002\\uff61\\u30fb\\u2024\\u2027|:;";

/** 보이지 않는 글자: 영폭 공백과 방향 표시, 줄임표시 연결 글자 등. */
const HIDDEN_CHARS = /[\u200b-\u200f\u202a-\u202e\u2060\ufeff\u00ad]|\ufe0f|\u20e3/g;

/** 전각을 반각으로(NFKC), 소문자로, 숨은 글자를 지운다. */
export function normalizeForFilter(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(HIDDEN_CHARS, "")
    .toLowerCase()
    .replace(/\bzero\b|제로/g, "0");
}

/** NFKC를 거치지 않은 글 (한글 자모 은어 ㅋㅌ는 NFKC가 다른 자모로 바꿔 버려서 따로 본다). */
function plainForm(raw: string): string {
  return raw.replace(HIDDEN_CHARS, "").toLowerCase();
}

/**
 * 숫자와 한글 숫자(공일공, 영 1 영)와 구분 글자로만 이어진 덩어리에서 숫자를 뽑는다. 다른 글자가 나오면 덩어리가 끝난다.
 * 숫자 덩어리가 전화번호, 계좌 길이이면 연락처다.
 */
/**
 * 숫자로 둔갑한 글자 (o는 0, l과 i는 1)를 숫자로 바꾼다 ("olo-1234-5678", "o l o 1 2 3 4 5 6 7 8").
 * 바꾸는 것은 영문자가 o, l, i와 숫자로만 이루어진 낱말뿐이다 (hello, oil 45,000원의 hello는 그대로, iphone도 그대로).
 * 바꾼 글은 숫자 덩어리가 0으로 시작할 때만 연락처로 본다 (containsContact가 판단한다).
 */
function lookalikeDigits(text: string): string {
  return text.replace(/(?<![a-z])[oli0-9]*[oli][oli0-9]*(?![a-z])/g, (w) => w.replace(/[oli]/g, (c) => (c === "o" ? "0" : "1")));
}

/**
 * 금액 표기 (45,000원, 10,000,000원, 45000원)는 숫자 덩어리로 보지 않는다: 가격 줄이 전화번호로 오인되지 않게 "원"만 남긴다.
 * 쉼표로 끊은 금액과 5자리 이하 금액은 늘 금액이다. 쉼표 없는 6자리 이상 숫자는 바로 앞에 숫자, 한글 숫자, 비슷한 글자(o, l, i)가 이어져 있으면
 * 전화번호 뒷자리일 수 있어("010 12345678원", "olo 12345678원") 금액으로 빼지 않는다.
 */
const JOINED_BEFORE = /[0-9공영일이삼사오육칠팔구oli][\s\-./()_·~*|:;]*$/;
function withoutMoney(text: string): string {
  return text.replace(/(?<![\d,.-])([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,7})\s*원/g, (whole, num: string, offset: number) => {
    if (num.includes(",") || num.length <= 5) return "원";
    return JOINED_BEFORE.test(text.slice(0, offset)) ? whole : "원";
  });
}

/** 띄어 쓰거나 점을 찍어 쪼갠 메신저 이름 (k a k a o). */
const SQUEEZED_WORDS = /(?:kakao|카카오톡|카톡|telegram|텔레그램|whatsapp|wechat|위챗|instagram|인스타그램)/;

/** 한 글자씩 끊어 쓴 낱말들의 이어 붙인 글 (낱말 경계를 넘어 붙이지 않는다: "bank a kakao"의 앞 낱말은 섞이지 않는다). */
function singleCharRuns(text: string): string[] {
  const runs: string[] = [];
  let current = "";
  for (const token of text.split(/[\s.\-_,·ㆍ~*|:;]+/)) {
    if (/^[a-z가-힣ㄱ-ㅣ]$/.test(token)) current += token;
    else {
      if (current.length >= 2) runs.push(current);
      current = "";
    }
  }
  if (current.length >= 2) runs.push(current);
  return runs;
}

function numericRuns(text: string): Array<{ digits: string; spoken: boolean }> {
  const runs: Array<{ digits: string; spoken: boolean }> = [];
  const sep = new RegExp("[" + SEPARATOR_CHARS + "]");
  let digits = "";
  let spoken = false;
  const flush = (): void => {
    if (digits !== "") runs.push({ digits, spoken });
    digits = "";
    spoken = false;
  };
  for (const ch of text) {
    if (ch >= "0" && ch <= "9") digits += ch;
    else if (KOREAN_DIGITS[ch] !== undefined) {
      digits += KOREAN_DIGITS[ch];
      spoken = true;
    } else if (!sep.test(ch)) flush();
  }
  flush();
  return runs;
}

const PHONE_START = /^(?:82)?0?1[016789]/;

const PATTERNS: readonly RegExp[] = [
  // 링크: 주소 머리, 도메인 꼴(알려진 끝말과 일반 끝말), 줄임 주소
  /https?:\/\//,
  /\bwww\./,
  /\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|kr|co\.kr|shop|store|xyz|io|me|ly|gl|app|link|be|to|us|jp|cn|co|dev|page|site|online|top|vip|club|info|biz|cc|tv|ink|cafe|blog|space)\b/,
  /\b[a-z][a-z0-9-]+\.[a-z]{2,6}(?:\/|\b)/,
  /(?:open\.kakao|kakao\.com|t\.me|bit\.ly|naver\.me|instagram|youtu\.?be)/,
  // 이메일, 글로 풀어 쓴 이메일
  /[a-z0-9._+-]+\s*(?:@|\(at\)|\[at\]|골뱅이|앳)\s*[a-z0-9-]+\s*(?:\.|점|닷|dot)\s*[a-z]{2,}/,
  /(?:골뱅이|앳|\(at\)|\[at\])\s*[a-z0-9가-힣-]+\s*(?:\.|점|닷|dot)\s*(?:컴|넷|오알지|케이알|co|com|net|org|kr)/,
  /(?:닷|dot)\s*(?:컴|넷|케이알|com|net|kr)\b/,
  // @아이디
  /(?:^|[\s(,:;])@[a-z0-9_.]{3,}/,
  // 메신저, 연락 우회
  /(?:카톡|카카오(?!뱅크|프렌즈|페이|맵|택시)|kakao|kko|ㅋㅌ|ㅋㅋㅌ|(?<![가-힣])오카(?![가-힣])|오픈\s*카톡|오픈\s*채팅|오픈\s*톡)/,
  /(?:텔레(?!비전|마케팅|포트|메트리)|텔그|telegram|위챗|wechat|왓츠앱|whatsapp|\bsignal\b|라인\s*(?:아이디|id|으로|주소)|\bline\s*id\b)/,
  /(?:인스타(?:그램)?\s*(?:아이디|id|dm|디엠|계정)?|\binsta\b|\bdm\b|디엠)/,
  /(?:따로|별도로|밖에서|직접|개인적으로|사적으로)\s*(?:연락|문자|톡|통화|전화|얘기|이야기|만나)/,
  /(?:연락처|전번|폰번|핸드폰\s*번호|휴대폰\s*번호|전화\s*번호|번호\s*(?:알려|줄게|드릴|드려|남겨|교환|좀)|전화\s*주세요|문자\s*주세요)/,
  // 계좌, 입금 우회
  /(?:계좌|입금|송금|이체|무통장|(?:국민|신한|우리|하나|농협|기업|카카오뱅크|토스뱅크|케이뱅크|새마을|우체국|sc제일|씨티)\s*은행?\s*\d)/,
  /토스\s*(?:아이디|id|로\s*보내)/,
];

/** 연락처가 들어 있는가 (정규화한 글 기준). */
export function containsContact(raw: string): boolean {
  const text = normalizeForFilter(raw.trim());
  if (text === "") return false;
  if (PATTERNS.some((p) => p.test(text) || p.test(plainForm(raw.trim())))) return true;
  const plain = plainForm(raw.trim());
  // 글자를 비슷한 글자로 바꿔 쓴 메신저 이름 (ㄱr톡, ㅋr톡)
  const respelled = plain.replace(/[ㄱㅋ]\s*r/g, "카");
  if (respelled !== plain && PATTERNS.some((p) => p.test(respelled))) return true;
  if (singleCharRuns(text).some((run) => SQUEEZED_WORDS.test(run))) return true;
  const base = withoutMoney(text);
  for (const [form, lookalike] of [[base, false], [lookalikeDigits(base), true]] as const) {
    const runs = numericRuns(form);
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i] as { digits: string; spoken: boolean };
      const d = run.digits;
      if (lookalike && !d.startsWith("0")) continue; // 비슷한 글자로 바꾼 글은 0으로 시작하는 번호 꼴만 본다 (i 100,000원 같은 줄이 걸리지 않게)
      if (d.length >= 9) return true; // 전화번호, 계좌번호 길이
      if (PHONE_START.test(d) && d.length >= 7) return true;
      if (run.spoken && d.length >= 7) return true; // 공일공 일이삼사 처럼 읽어 쓴 번호
      // "앞자리 010 뒷자리 1234 5678": 앞번호 세 자리 뒤로 이어지는 숫자 덩어리 둘이 합쳐 전화번호 길이
      if (/^01[016789]$/.test(d) || /^8210$/.test(d)) {
        const rest = (runs[i + 1]?.digits ?? "") + (runs[i + 2]?.digits ?? "");
        if (rest.length >= 7) return true;
      }
    }
  }
  return false;
}

export function filterLine(raw: string): FilterResult {
  const text = raw.trim();
  if (text === "") return { text: "" as FilteredText, filtered: false };
  if (containsContact(text)) return { text: MASKED as FilteredText, filtered: true };
  return { text: text as FilteredText, filtered: false };
}
