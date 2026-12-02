/**
 * 통화에서 상담원에게 말해도 되는 정보의 종류 (privacy.md, legal.md L-04). 이 목록 밖은 말할 수 없다:
 * 전화번호, 이메일, 주소, 지갑 주소, 카드 번호, 계좌, 비밀번호는 목록에 없고 앞으로도 넣지 않는다 (call-agent.md "하지 말 것").
 * - `profile`: 서버가 사용자 프로필에서 채운다 (이름). 모델이 준 값은 쓰지 않는다.
 * - `user`: 사용자가 대화에서 직접 쓴 말에 글자 그대로 있는 값만 쓴다 (모델이 지어낸 값은 거른다).
 * 글(label)은 RefundConfirm, RefundAsk 보드의 항목 이름이다 ("예약번호", "이름", "생년월일").
 */
export const SHARE_FIELDS = {
  name: { label: "이름", source: "profile" },
  reservationNumber: { label: "예약번호", source: "user" },
  birthDate: { label: "생년월일", source: "user" },
} as const;

export type ShareKey = keyof typeof SHARE_FIELDS;
export const SHARE_KEYS = Object.keys(SHARE_FIELDS) as ShareKey[];

export const isShareKey = (key: string): key is ShareKey => Object.hasOwn(SHARE_FIELDS, key);

/** 공백을 하나로 접어 비교한다 (사용자가 "AB 123"이라 썼고 모델이 "AB  123"을 넘겨도 같은 값). */
export const normalizeShareValue = (value: string): string => value.replace(/\s+/g, " ").trim();

/** 사용자가 직접 쓴 말들 안에 이 값이 글자 그대로 있는가 (너무 짧은 값은 우연히 들어 있을 수 있어 3자 이상만). */
export function appearsInUserTexts(value: string, userTexts: readonly string[]): boolean {
  const v = normalizeShareValue(value);
  return v.length >= 3 && v.length <= 60 && userTexts.some((t) => normalizeShareValue(t).includes(v));
}

/**
 * 말로 읽힌 값을 같은 모양으로 맞춘다 (통화 자막은 사람 말이라 같은 값이 여러 모양으로 온다):
 * 구분 글자(공백, 하이픈, 점, 쉼표, 슬래시, 년, 월, 날짜 뒤 일)는 없애고, 우리말로 읽은 숫자(공, 영, 일, 이, 삼, 사, 오, 육, 칠, 팔, 구)는 아라비아 숫자로,
 * 알파벳 이름(에이, 비, 씨, 디 ...)은 그 글자로 바꾼다. 나머지 글자는 그대로 둔다 (소문자). 바뀐 글자마다 원문 자리를 적어 둔다.
 * 범위 밖 (보고): 알파벳 E를 "이"로, O를 "오"로 읽는 것은 숫자 2, 5와 같은 소리라 가리지 못한다.
 */
const SPOKEN_DIGITS: Record<string, string> = { 공: "0", 영: "0", 일: "1", 이: "2", 삼: "3", 사: "4", 오: "5", 육: "6", 칠: "7", 팔: "8", 구: "9" };
const SPOKEN_LETTERS: [string, string][] = [
  ["더블유", "w"], ["에이치", "h"], ["에이", "a"], ["에프", "f"], ["에스", "s"], ["엑스", "x"], ["제이", "j"], ["케이", "k"], ["브이", "v"], ["제트", "z"], ["와이", "y"],
  ["엘", "l"], ["엠", "m"], ["엔", "n"], ["큐", "q"], ["알", "r"], ["티", "t"], ["피", "p"], ["유", "u"], ["씨", "c"], ["디", "d"], ["비", "b"], ["지", "g"],
];
const SEPARATORS = /[\s\-./,~·:]/;

export function normalizeSpeech(text: string): { norm: string; spans: [number, number][] } {
  let norm = "";
  const spans: [number, number][] = [];
  const chars = [...text];
  // 원문 위치(UTF-16 인덱스)를 지켜야 해서 코드 단위로 센다
  let idx = 0;
  const pos: number[] = [];
  for (const c of chars) {
    pos.push(idx);
    idx += c.length;
  }
  // 바로 앞 글자(원문): 아라비아 숫자 뒤의 일만 날짜 뒤 일이다 ("공일"의 일은 숫자 1)
  let prevOrig = "";
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i] as string;
    const at = pos[i] as number;
    if (SEPARATORS.test(c) || c === "년" || c === "월") continue;
    // 날짜 뒤의 일("2일")은 구분 글자, 그냥 일("일구구공")은 숫자 1
    if (c === "일" && /[0-9]/.test(prevOrig)) {
      continue;
    }
    const letter = SPOKEN_LETTERS.find(([name]) => chars.slice(i, i + name.length).join("") === name);
    if (letter !== undefined) {
      const len = [...letter[0]].length;
      norm += letter[1];
      spans.push([at, (pos[i + len - 1] as number) + (chars[i + len - 1] as string).length]);
      i += len - 1;
      prevOrig = chars[i] as string;
      continue;
    }
    const digit = SPOKEN_DIGITS[c];
    const out = digit ?? c.toLowerCase();
    norm += out;
    spans.push([at, at + c.length]);
    prevOrig = c;
  }
  return { norm, spans };
}

/**
 * 글 안에 동의한 정보의 값이 있으면 끝 4자리만 남기고 가린다 (call-refund.md: 요약에는 끝 4자리만, privacy.md: 값은 저장하지 않는다). 4자 이하 값은 통째로 가린다.
 * 값은 `normalizeSpeech`로 맞춘 모양에서 찾는다: "AB 12-CD", "1990.01.02", "1990년 1월 2일", "일구구공 공일 공이", "에이비 일이삼사"가 모두 같은 값으로 잡힌다.
 * 가리는 곳은 찾은 자리의 원문 전체이고, 남기는 끝 4자리는 값의 글자 그대로다 (대소문자 포함).
 */
export function maskShared(text: string, values: readonly string[]): string {
  let out = text;
  for (const raw of values) {
    const keep4 = raw.replace(/[\s\-./,~·:]/g, "");
    // 날짜 값은 말로 읽을 때 0을 붙이지 않는다("1월 2일"): 앞 0이 있는 모양과 없는 모양을 다 찾는다
    const date = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})$/.exec(raw.trim());
    const variants = date === null ? [normalizeSpeech(raw).norm] : [...new Set([date[1] + date[2]!.padStart(2, "0") + date[3]!.padStart(2, "0"), date[1] + String(Number(date[2])) + String(Number(date[3])), date[1] + date[2]!.padStart(2, "0") + String(Number(date[3])), date[1] + String(Number(date[2])) + date[3]!.padStart(2, "0")])];
    for (const target of variants.sort((a, b) => b.length - a.length)) {
    if (target.length === 0) continue;
    const keep = target.length > 4 ? keep4.slice(-4) : "";
    for (;;) {
      const { norm, spans } = normalizeSpeech(out);
      const at = norm.indexOf(target);
      if (at < 0) break;
      const from = (spans[at] as [number, number])[0];
      const to = (spans[at + target.length - 1] as [number, number])[1];
      const masked = "*".repeat(Math.max(target.length - keep.length, 1)) + keep;
      if (out.slice(from, to) === masked) break;
      out = out.slice(0, from) + masked + out.slice(to);
      // 같은 값이 또 있으면 이어서 (가린 글자는 값이 아니라 다시 잡히지 않는다)
      if (!normalizeSpeech(out).norm.includes(target)) break;
    }
    }
  }
  return out;
}
