/**
 * 같은 곳에서 온 요청을 묶는 이름. IPv4는 주소 그대로, IPv6는 앞 64비트만 쓴다.
 * IPv6는 집 한 곳이 주소를 셀 수 없이 많이 받아서, 그대로 쓰면 바꿔 가며 제한을 피한다.
 */
export function networkOf(ip: string | null): string {
  if (!ip) return "unknown";
  const v4 = ip.match(/(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1];
  const [head, tail] = ip.toLowerCase().split("%")[0].split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - front.length - back.length);
  const groups = [...front, ...Array<string>(zeros).fill("0"), ...back];
  return groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":");
}
