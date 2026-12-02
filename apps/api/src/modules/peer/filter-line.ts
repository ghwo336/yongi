/**
 * 용이끼리 말 거르기 (safety/privacy.md "중고 거래", peer.md). 전화번호, 이메일, 링크, 계좌, 메신저 아이디, "따로 연락" 같은 말이
 * 한 줄에 하나라도 있으면 그 줄 전체를 `[가려짐]`으로 바꾼다. 원문은 어디에도 저장하지 않는다.
 * 저장소는 `FilteredText`만 받는다 (이 함수를 거치지 않은 글이 DB에 들어갈 수 없게).
 */
declare const filteredBrand: unique symbol;
export type FilteredText = string & { readonly [filteredBrand]: true };

export const MASKED = "[가려짐]";
export type FilterResult = { text: FilteredText; filtered: boolean };

const KOREAN_DIGITS: Record<string, string> = { 공: "0", 영: "0", 일: "1", 이: "2", 삼: "3", 사: "4", 오: "5", 육: "6", 칠: "7", 팔: "8", 구: "9" };

/** 숫자 사이에 끼는 글자 (공백, 하이픈, 점, 쉼표, 슬래시, 괄호, 밑줄, 가운뎃점). */
const SEPARATORS = /[\s\-.,/()_·ㆍ~*]/g;

function digitsOnly(text: string): string {
  return text.replace(SEPARATORS, "").replace(/[^0-9]/g, "");
}

/** "공일공 일이삼사" 같은 한글 숫자 읽기를 숫자로 풀어 본다 (한글 숫자 글자만 이어진 토막). */
function spokenDigits(text: string): string {
  const compact = text.replace(SEPARATORS, "");
  let best = "";
  let run = "";
  for (const ch of compact) {
    const d = KOREAN_DIGITS[ch];
    if (d !== undefined) {
      run += d;
      if (run.length > best.length) best = run;
    } else {
      run = "";
    }
  }
  return best;
}

const PATTERNS: readonly RegExp[] = [
  // 링크
  /https?:\/\//i,
  /\bwww\./i,
  /\b[a-z0-9-]+\.(?:com|net|org|kr|co\.kr|io|me|ly|gl|app|link|be|to|xyz)\b/i,
  /(?:open\.kakao|kakao\.com|t\.me|bit\.ly|naver\.me|instagram|youtu\.?be)/i,
  // 이메일
  /[\w.+-]+\s*(?:@|\(at\)|\[at\]|골뱅이)\s*[\w-]+\s*(?:\.|점|dot)\s*\w+/i,
  // 메신저, 연락 우회
  /(?:카톡|카카오\s*톡|카카오톡|카카오\s*아이디|라인\s*아이디|텔레그램|텔레\s*그램|위챗|왓츠앱|whatsapp|telegram|signal|오픈\s*채팅|오픈\s*톡|dm\s*주|디엠|인스타\s*(?:그램)?\s*(?:아이디|id|dm|디엠)?)/i,
  /(?:따로|별도로|밖에서|직접|개인적으로)\s*(?:연락|문자|톡|통화|전화|얘기|이야기)/,
  /(?:연락처|번호\s*(?:알려|줄게|드릴|좀)|전화\s*주세요|문자\s*주세요|전화번호|휴대폰\s*번호|핸드폰\s*번호)/,
  // 계좌, 입금 우회
  /(?:계좌|입금|송금|이체|무통장|(?:국민|신한|우리|하나|농협|기업|카카오뱅크|토스뱅크|케이뱅크|새마을|우체국|sc제일|씨티)\s*은행?\s*\d)/,
  /토스\s*(?:아이디|id|로\s*보내)/i,
];

const PHONE_START = /^(?:82)?0?1[016789]/;

export function filterLine(raw: string): FilterResult {
  const text = raw.trim();
  const masked = (): FilterResult => ({ text: MASKED as FilteredText, filtered: true });
  if (text === "") return { text: "" as FilteredText, filtered: false };
  if (PATTERNS.some((p) => p.test(text))) return masked();
  // 숫자가 이어진 덩어리를 따로 본다: 문장 전체에서 숫자만 뽑으면 "3개월 2번 4만원"이 합쳐져 오탐이 많다
  for (const chunk of text.split(/[^\d\s\-.,/()_·ㆍ~*]+/)) {
    const d = digitsOnly(chunk);
    if (d.length >= 9) return masked(); // 전화번호, 계좌번호 길이
    if (PHONE_START.test(d) && d.length >= 7) return masked();
  }
  const spoken = spokenDigits(text);
  if (spoken.length >= 7) return masked();
  return { text: text as FilteredText, filtered: false };
}
