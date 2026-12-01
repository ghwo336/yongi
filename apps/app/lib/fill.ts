/** 틀의 `{이름}` 빈칸을 서버 값으로 채운다 (structure.md MUST). 조사 붙이기는 서버가 한다. 값이 없으면 그대로 던진다. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error("틀의 빈칸 값이 없다: " + name);
    return value;
  });
}
