/** 그림 답변. 이미지 파일이 아니라 획만 주고받아서 사진을 올릴 수 없다. */

export const WIDTH = 1000;
export const HEIGHT = 750;

/** 저장된 그림이 번호로 가리키므로 순서를 바꾸지 말고 뒤에만 더한다. 0번은 종이색, 곧 지우개다. */
export const COLORS = [
  { name: "지우개", hex: "#ffffff" },
  { name: "검정", hex: "#17232e" },
  { name: "빨강", hex: "#d43a2f" },
  { name: "주황", hex: "#ee8a2a" },
  { name: "노랑", hex: "#f5cc3d" },
  { name: "초록", hex: "#2f9454" },
  { name: "파랑", hex: "#1f5fbf" },
  { name: "보라", hex: "#7d4bb3" },
  { name: "분홍", hex: "#f2a3b3" },
] as const;
export const ERASER = 0;

export const SIZES = [
  { name: "가늘게", width: 6 },
  { name: "보통", width: 14 },
  { name: "굵게", width: 34 },
] as const;

export const MAX_STROKES = 300;
export const MAX_POINTS = 5000;
/** 지우개를 뺀 획을 모두 이은 길이가 이만큼은 되어야 한다. 가로폭의 5분의 1이다. */
const MIN_INK = 200;

/** points는 x, y를 번갈아 담은 16비트 정수(리틀 엔디언)다. 숫자 배열보다 4배 작다. */
export type Stroke = { color: number; size: number; points: ArrayBuffer };

export function pack(points: number[]): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(points.length * 2));
  points.forEach((n, i) => view.setUint16(i * 2, n, true));
  return view.buffer;
}

export function unpack(buffer: ArrayBuffer): number[] {
  const view = new DataView(buffer);
  return Array.from({ length: buffer.byteLength / 2 }, (_, i) => view.getUint16(i * 2, true));
}

export const countPoints = (strokes: Stroke[]) =>
  strokes.reduce((sum, s) => sum + s.points.byteLength / 4, 0);

/** 획의 길이. 점만 찍어도 붓 굵기만큼은 그린 것으로 친다. */
function inkOf({ size, points }: Stroke): number {
  const p = unpack(points);
  let ink: number = SIZES[size].width;
  for (let i = 2; i < p.length; i += 2) ink += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return ink;
}

export type DrawingRejection = "empty" | "too_big" | "too_simple" | "broken";

/** 보낼 수 없는 그림이면 이유를, 보내도 되면 null을 돌려준다. */
export function screenDrawing(strokes: Stroke[]): DrawingRejection | null {
  if (strokes.length > MAX_STROKES || countPoints(strokes) > MAX_POINTS) return "too_big";
  for (const { color, size, points } of strokes) {
    if (!COLORS[color] || !SIZES[size]) return "broken";
    if (points.byteLength === 0 || points.byteLength % 4 !== 0) return "broken";
    if (unpack(points).some((n, i) => n > (i % 2 ? HEIGHT : WIDTH))) return "broken";
  }
  const drawn = strokes.filter((s) => s.color !== ERASER);
  if (drawn.length === 0) return "empty";
  return drawn.reduce((sum, s) => sum + inkOf(s), 0) < MIN_INK ? "too_simple" : null;
}

/** 그리는 화면과 받는 화면이 같은 함수로 그려서 모양이 똑같다. */
export function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.fillStyle = COLORS[ERASER].hex;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const { color, size, points } of strokes) {
    const p = unpack(points);
    ctx.strokeStyle = ctx.fillStyle = COLORS[color].hex;
    ctx.lineWidth = SIZES[size].width;
    ctx.beginPath();
    if (p.length === 2) {
      ctx.arc(p[0], p[1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(p[0], p[1]);
    // 점 사이의 가운데를 이어 부드럽게 만든다.
    for (let i = 2; i < p.length - 2; i += 2) {
      ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke();
  }
}
