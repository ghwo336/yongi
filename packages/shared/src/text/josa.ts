/** 한국어 조사 고르기. 받침 유무로 두 모양 중 하나를 붙인다. */
export type Particle = "이/가" | "은/는" | "을/를" | "과/와" | "이랑/랑" | "으로/로" | "이에요/예요";

type Final = "none" | "ieung-or-other" | "rieul";

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const RIEUL_INDEX = 8;

// 숫자는 읽는 소리로 본다: 영 일 이 삼 사 오 육 칠 팔 구
const DIGIT_FINAL: Record<string, Final> = {
  "0": "ieung-or-other",
  "1": "rieul",
  "2": "none",
  "3": "ieung-or-other",
  "4": "none",
  "5": "none",
  "6": "ieung-or-other",
  "7": "rieul",
  "8": "rieul",
  "9": "none",
};

/** 마지막 글자의 받침. 한글, 숫자만 안다. 그 밖(영문, 기호)은 undefined (모르면 괄호 표기). */
function finalOf(word: string): Final | undefined {
  const trimmed = word.trimEnd();
  const last = Array.from(trimmed).pop();
  if (last === undefined) return undefined;
  const code = last.codePointAt(0) ?? 0;
  if (code >= HANGUL_BASE && code <= HANGUL_LAST) {
    const jong = (code - HANGUL_BASE) % 28;
    if (jong === 0) return "none";
    return jong === RIEUL_INDEX ? "rieul" : "ieung-or-other";
  }
  return DIGIT_FINAL[last];
}

/** 받침이 있는가. 알 수 없으면 undefined. */
export function hasFinalConsonant(word: string): boolean | undefined {
  const f = finalOf(word);
  return f === undefined ? undefined : f !== "none";
}

const WITH_FINAL: Record<Particle, string> = {
  "이/가": "이",
  "은/는": "은",
  "을/를": "을",
  "과/와": "과",
  "이랑/랑": "이랑",
  "으로/로": "으로",
  "이에요/예요": "이에요",
};
const WITHOUT_FINAL: Record<Particle, string> = {
  "이/가": "가",
  "은/는": "는",
  "을/를": "를",
  "과/와": "와",
  "이랑/랑": "랑",
  "으로/로": "로",
  "이에요/예요": "예요",
};
const UNKNOWN: Record<Particle, string> = {
  "이/가": "이(가)",
  "은/는": "은(는)",
  "을/를": "을(를)",
  "과/와": "과(와)",
  "이랑/랑": "(이)랑",
  "으로/로": "(으)로",
  "이에요/예요": "(이)에요",
};

/** 단어 뒤에 조사를 붙인 글. withParticle("꽃용이", "은/는") === "꽃용이는". 받침을 알 수 없으면 "(이)가" 같은 괄호 표기. */
export function withParticle(word: string, particle: Particle): string {
  const f = finalOf(word);
  if (f === undefined) return word + UNKNOWN[particle];
  if (particle === "으로/로") {
    return word + (f === "ieung-or-other" ? "으로" : "로");
  }
  return word + (f === "none" ? WITHOUT_FINAL[particle] : WITH_FINAL[particle]);
}

/** MeUser.yongiNameForms: "꽃용이가", "꽃용이는", "꽃용이를". */
export function nameForms(name: string): { subject: string; topic: string; object: string } {
  return {
    subject: withParticle(name, "이/가"),
    topic: withParticle(name, "은/는"),
    object: withParticle(name, "을/를"),
  };
}
