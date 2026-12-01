/** 걸린 시간 글자: 분:초 (4:12), 한 시간이 넘으면 시:분:초. 글은 숫자뿐이라 번역할 것이 없다. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  const two = (value: number) => (value < 10 ? `0${value}` : `${value}`);
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}
