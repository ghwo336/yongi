/**
 * 용이끼리 말 거르기 (safety/privacy.md "중고 거래", peer.md). 전화번호, 이메일, 링크, 계좌, 메신저 아이디, "따로 연락" 같은 말이
 * 한 줄에 하나라도 있으면 그 줄 전체를 `[가려짐]`으로 바꾼다. 원문은 어디에도 저장하지 않는다.
 * 저장소는 `FilteredText`만 받는다 (이 함수를 거치지 않은 글이 DB에 들어갈 수 없게).
 * 실명(한국 이름) 알림도 거른다 (`containsRealName`): 이름을 알리는 꼴("제 이름은 김철수", "김철수입니다", "성함 홍길동")만 본다. 한계는 그 함수 위 주석.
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

/**
 * 실명을 알리는 말 (best effort). 한국 이름 꼴: 흔한 성 한 글자(또는 두 글자 성) + 이름 두 글자, 모두 한글.
 * 잡는 꼴 셋:
 *  1) 이름을 알리는 말 뒤: "제 이름은 김철수", "성함 홍길동", "이름: 박민준", "예금주 이영희", "받는 분 최수진"
 *  2) 자기소개: "저는 김철수입니다", "전 김철수예요", "저 홍길동이라고 해요"
 *  3) 인사(안녕하세요, 반갑습니다) 바로 뒤의 "김철수입니다". 인사 없이 줄 처음에 오는 "노트북이에요", "장난감입니다"는 이름으로 보지 않는다
 * 이름 뒤는 끝(공백, 문장부호)이거나 입니다, 예요, 이라고, 씨, 님 같은 꼴이어야 한다 ("이름은 이쁘네요"의 이쁘네는 뒤에 한글이 이어져 아니다).
 * 못 잡는 것 (한계): 성 없이 이름만("이름은 철수"), 두 글자 이름(김산), 흔치 않은 성, 영문 이름(Kim Chulsoo), 자모나 숫자, 글자를 띄거나 섞어 쓴 이름("김 철 수", "김ㅊㅓㄹ수"),
 * 이름을 알리는 말 없이 이름만 던지는 말("김철수"), 대화 밖에서 이미 알려진 이름. 성으로 시작하는 낱말(이마트, 고구마, 정자동)은 잘못 잡지 않으려고 낱말 목록과 장소 끝말로 거른다:
 * 목록에 없는 낱말이 "이름은 ... 예요" 꼴로 오면 잘못 가려질 수 있다 (줄 전체가 가려질 뿐 말이 새지는 않는다).
 */
const SURNAME = "(?:남궁|황보|제갈|선우|독고|사공|서문|[김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연])";
const NAME = "(" + SURNAME + "[가-힣]{2})";
const NAME_END = "(?:$|[^가-힣]|(?=입니다|이에요|예요|이라고|라고|이고|이야|이다|이며|이랍니다|씨|님|야))";
const NAME_CUES = "(?:이름|성함|성명|본명|실명|예금주|입금자|수령인|받는\\s*분|보내는\\s*분)";
const NAME_FORMS: readonly RegExp[] = [
  // 1) 이름을 알리는 말 바로 뒤: 은, 는, 콜론, 등호, 공백 중 하나 뒤에 이름 ("성함 홍길동", "이름은 김철수"). "수령인 정보는"처럼 다른 낱말이 끼면 아니다
  new RegExp(NAME_CUES + "\\s*(?:[은는이가]\\s*|[:=]\\s*|\\s)" + NAME + NAME_END),
  // 2) 자기소개
  new RegExp("(?:^|[\\s,.!?~])(?:저는|전|저|제가|나는|난|내가)\\s*" + NAME + "\\s*(?:입니다|이에요|예요|이라고\\s*(?:해요|합니다|불러)|라고\\s*(?:해요|합니다|불러)|이야|이다)"),
  // 3) 인사 바로 뒤의 "김철수입니다" (인사 없이 줄 처음의 "노트북이에요"는 이름이 아니다)
  new RegExp("^\\s*(?:안녕하세요|안녕하십니까|반갑습니다|안녕)[,.!~\\s]*" + NAME + "\\s*(?:입니다|이에요|예요|이라고\\s*(?:해요|합니다|불러)|라고\\s*(?:해요|합니다|불러))"),
];
/** 성으로 시작하지만 이름이 아닌 흔한 낱말 (잘못 가리지 않으려고). 목록은 시험의 오탐 모음과 함께 늘린다. */
const NOT_A_NAME = new Set(["이마트", "고구마", "신라면", "이어폰", "정수기", "조명등", "오렌지", "서랍장", "우체국", "신발장", "강아지", "마스크", "송아지", "문구점", "안경테", "정자동", "서초동", "역삼동", "논현동", "신사동", "잠실동", "합정동", "성수동", "한남동", "상암동", "망원동", "연남동", "삼성동", "대치동", "방배동", "반포동", "청담동", "분당동", "판교동", "구로동", "신림동", "서현동", "수내동"]);
/** 성 글자로 시작하는 흔한 낱말 머리 (이번주, 서울역, 최고가, 직거래 같은 말). */
const COMMON_STEM = /^(?:이번|이쪽|이곳|이것|이런|이미|이제|이후|이상|이하|이전|이내|오늘|오전|오후|오래|한번|한참|전혀|전부|전체|정말|정도|정확|조금|조심|주말|주로|주변|서로|서울|신품|신상|신청|최근|최대|최소|최저|최고|안전|안녕|안심|우선|우리|우편|고장|고객|고급|문의|문제|문자|방금|방문|배송|배터|배달|공유|공원|공동|공식|강남|강동|강서|강북|현금|현재|현장|한국|하나|하루|유료|유통|유지|양호|양도|양쪽|사용|사진|사이|선물|선착|선택|성공|성능|소장|소형|손상|연락|연결|여기|여러|구매|구입|구성|가격|거래|택배|정보|나중|남은|성함|성명)/;
/** 장소와 가게를 나타내는 끝말 (강남역, 서초구, 이마트점). 동 이름은 홍길동 같은 이름과 겹쳐 낱말 목록에서 하나씩 거른다. */
const PLACE_END = /[역구시군읍면로길점몰교산]$/;
/** 이름이 아닌 말로 끝나는 꼴 (이쁘다, 이쁘네, 좋아요, 김치야). 이름은 보통 이 글자로 끝나지 않는다. */
const WORD_END = /[다요네까죠야]$/;
/** 한글로 쓴 금액이나 수량 (이천원, 이만원, 이십개). */
const NUMBER_WORD = /^[일이삼사오육칠팔구십백천만]{2}[원개명대]$|^[일이삼사오육칠팔구십백천만]{3}$/;
const isCommonWord = (name: string): boolean => NOT_A_NAME.has(name) || COMMON_STEM.test(name) || PLACE_END.test(name) || WORD_END.test(name) || NUMBER_WORD.test(name);

export function containsRealName(raw: string): boolean {
  const text = normalizeForFilter(raw.trim());
  if (text === "") return false;
  for (const form of NAME_FORMS) {
    const m = form.exec(text);
    const name = m?.[1];
    if (name !== undefined && !isCommonWord(name)) return true;
  }
  return false;
}

export function filterLine(raw: string): FilterResult {
  const text = raw.trim();
  if (text === "") return { text: "" as FilteredText, filtered: false };
  if (containsContact(text) || containsRealName(text)) return { text: MASKED as FilteredText, filtered: true };
  return { text: text as FilteredText, filtered: false };
}
