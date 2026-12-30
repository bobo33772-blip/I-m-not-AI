import { HEIGHT, paint, WIDTH, type Stroke } from "./drawing";
import { BOX, EYE_Y, EYES } from "./mascot";
import { MAX_STARS, NAMELESS, type Model } from "./model";

/** 공유 카드. 서버를 거치지 않고 브라우저에서 PNG 한 장을 그린다. */

const W = 1080;
const PAD = 72;
const C = {
  bg: "#dfe7ea",
  paper: "#f8fafa",
  ink: "#17232e",
  soft: "#4a5a66",
  box: "#d2a262",
  boxDark: "#b98548",
  boxLight: "#e3bd86",
  tape: "#1f5fbf",
  star: "#7a4f12",
  noStar: "#a9b7be",
};
// 캔버스는 CSS 변수를 읽지 못한다. app/globals.css의 --sans, --hand와 맞춘다.
const SANS = '"NaeAI Sans", "Pretendard Variable", sans-serif';
const hand = (px: number) => `700 ${px}px "NaeAI Hand", Gaegu, ${SANS}`;
const sans = (px: number, weight = 500) => `${weight} ${px}px ${SANS}`;
const SLOGAN = "인공지능 0%, 상자 안의 사람 100%";
const TITLE = "내 AI임다";

/**
 * 카드에 쓸 글자를 보이지 않게 한 번 적어 둔다. 합친 글꼴에 없는 글자가 있으면 브라우저가 그 조각만
 * 받는다. document.fonts.load에 글꼴을 모두 넘기면 합친 글꼴에 있는 글자의 조각까지 받는다.
 */
async function loadFonts(byHand: string, plain: string) {
  const lines = [
    { core: '700 40px "NaeAI Hand"', font: hand(40), text: `${byHand}${TITLE}저 이런 웃긴 답번0123456789` },
    { core: '500 40px "NaeAI Sans"', font: sans(40), text: `${plain}${SLOGAN}★…` },
  ];
  // 글꼴을 못 받아도 기본 글꼴로 그린다.
  await Promise.allSettled(lines.map(({ core, text }) => document.fonts.load(core, text)));
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;visibility:hidden";
  for (const { font, text } of lines) {
    const line = document.createElement("p");
    line.style.font = font;
    line.textContent = text;
    box.append(line);
  }
  document.body.append(box);
  box.getBoundingClientRect(); // 여기서 글자를 배치하고 빠진 조각을 받기 시작한다.
  await document.fonts.ready;
  box.remove();
}

const names = (model: Model) => model.strengths.map((s) => s.name).join("");

function canvas(width: number, height: number) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return { el, ctx: el.getContext("2d")! };
}

const toPng = (el: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    el.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("그림을 만들지 못했습니다."))), "image/png"),
  );

function round(
  ctx: CanvasRenderingContext2D,
  fill: string,
  box: [x: number, y: number, w: number, h: number],
  radii: number | number[],
) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(...box, radii);
  ctx.fill();
}

function mascot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 120, size / 120);
  for (const { d, fill } of BOX) {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(d));
  }
  for (const eye of EYES) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(eye, EYE_Y, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(eye, EYE_Y + 0.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = hand(21);
  ctx.textAlign = "center";
  ctx.fillText("AI임다", 60, 97);
  ctx.restore();
}

/** 낱말 단위로 줄을 나눈다. 한 낱말이 한 줄보다 길면 글자 단위로 나눈다. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const fits = (s: string) => ctx.measureText(s).width <= width;
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/(?<=\s)/)) {
      if (fits((line + word).trimEnd())) {
        line += word;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = "";
      for (const char of word) {
        if (line && !fits(line + char)) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** 길면 글자를 줄이고, 그래도 길면 끝을 자른다. */
function fitText(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const compact = text.replace(/\n{3,}/g, "\n\n");
  for (const px of [42, 36, 32]) {
    ctx.font = sans(px);
    const lines = wrap(ctx, compact, width);
    const room = Math.floor((maxLines * 42) / px);
    if (lines.length <= room || px === 32) {
      if (lines.length > room) {
        lines.length = room;
        lines[room - 1] = `${lines[room - 1].slice(0, -1)}…`;
      }
      const lineHeight = Math.round(px * 1.5);
      return {
        font: ctx.font,
        lines,
        lineHeight,
        width: Math.max(...lines.map((l) => ctx.measureText(l).width)),
        height: lines.length * lineHeight,
      };
    }
  }
  throw new Error("닿지 않는 곳");
}
type Fitted = ReturnType<typeof fitText>;

function drawLines(ctx: CanvasRenderingContext2D, fit: Fitted, x: number, y: number, color: string) {
  ctx.font = fit.font;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  fit.lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * fit.lineHeight));
  ctx.textBaseline = "alphabetic";
}

function stars(ctx: CanvasRenderingContext2D, count: number, x: number, y: number, px: number) {
  ctx.font = sans(px);
  for (let i = 0; i < MAX_STARS; i++) {
    ctx.fillStyle = i < count ? C.star : C.noStar;
    ctx.fillText("★", x + i * px, y);
  }
  return MAX_STARS * px;
}

/** 이름이 길면 칸에 들어올 때까지 글자를 줄인다. */
function name(ctx: CanvasRenderingContext2D, text: string, width: number, px: number) {
  do ctx.font = hand(px);
  while (ctx.measureText(text).width > width && (px -= 4) > 40);
}

export async function answerCard(input: {
  question: string;
  answer: { text: string } | { strokes: Stroke[] };
  model: Model;
  host: string;
}): Promise<Blob> {
  const { question, answer, model, host } = input;
  const title = model.name ?? NAMELESS;
  await loadFonts(title, `${question}${"text" in answer ? answer.text : ""}${names(model)}${host}`);

  const measure = canvas(1, 1).ctx;
  const left = PAD + 190; // 답변은 상자 캐릭터 오른쪽에 선다.
  const inner = W - PAD - left;
  const ask = fitText(measure, question, 700, 9);
  const reply = "text" in answer ? fitText(measure, answer.text, inner - 72, 18) : null;
  const drawingHeight = Math.round((inner * HEIGHT) / WIDTH);

  const askHeight = ask.height + 52;
  const replyHeight = reply ? reply.height + 52 : drawingHeight;
  const footer = 150;
  const content = askHeight + 64 + 132 + replyHeight;
  const height = Math.max(W, PAD * 2 + content + footer);
  const { el, ctx } = canvas(W, height);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, height);
  let y = (height - footer - content) / 2;

  const askWidth = ask.width + 72;
  round(ctx, C.ink, [W - PAD - askWidth, y, askWidth, askHeight], [36, 36, 6, 36]);
  drawLines(ctx, ask, W - PAD - askWidth + 36, y + 26, "#fff");
  y += askHeight + 64;

  mascot(ctx, PAD - 10, y - 16, 168);
  ctx.fillStyle = C.ink;
  name(ctx, title, inner, 60);
  ctx.fillText(title, left, y + 40);
  let x = left;
  for (const s of model.strengths) {
    ctx.font = sans(27);
    ctx.fillStyle = C.ink;
    ctx.fillText(s.name, x, y + 94);
    x += ctx.measureText(s.name).width + 8;
    x += stars(ctx, s.stars, x, y + 94, 24) + 22;
  }
  y += 132;

  if (reply) {
    round(ctx, C.paper, [left, y, reply.width + 72, replyHeight], [6, 36, 36, 36]);
    drawLines(ctx, reply, left + 36, y + 26, C.ink);
  } else if ("strokes" in answer) {
    const picture = canvas(WIDTH, HEIGHT);
    paint(picture.ctx, answer.strokes);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, y, inner, drawingHeight, 20);
    ctx.clip();
    ctx.drawImage(picture.el, left, y, inner, drawingHeight);
    ctx.restore();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(left, y, inner, drawingHeight, 20);
    ctx.stroke();
  }

  ctx.fillStyle = C.box;
  ctx.fillRect(0, height - footer, W, footer);
  ctx.fillStyle = C.ink;
  ctx.font = hand(68);
  ctx.fillText(TITLE, PAD, height - footer / 2 + 22);
  ctx.textAlign = "right";
  ctx.font = sans(28, 700);
  ctx.fillText(SLOGAN, W - PAD, height - footer / 2 - 8);
  ctx.font = sans(28);
  ctx.fillText(host, W - PAD, height - footer / 2 + 34);
  return toPng(el);
}

/** 카드 전체가 상자다. 눈구멍 아래에 모델 이름표를 붙인다. */
export async function modelCard(input: {
  model: Model;
  laughs: number;
  host: string;
}): Promise<Blob> {
  const { model, laughs, host } = input;
  const title = model.name ?? NAMELESS;
  await loadFonts(title, `${names(model)}${host}`);
  const height = 1350;
  const { el, ctx } = canvas(W, height);

  ctx.fillStyle = C.box;
  ctx.fillRect(0, 0, W, height);
  // 위쪽 날개와 가운데 이음매
  ctx.fillStyle = C.boxLight;
  ctx.fill(new Path2D("M0 0h528L484 104H0zM1080 0H552l44 104h484z"));
  ctx.fillStyle = C.boxDark;
  ctx.fillRect(536, 0, 8, 420);

  for (const eye of [300, 780]) {
    round(ctx, C.ink, [eye - 150, 190, 300, 190], 30);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(eye, 285, 94, 70, 0, 0, Math.PI * 2);
    ctx.fill();
    // 이름표를 내려다본다.
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(eye + (eye < W / 2 ? 14 : -14), 308, 40, 0, Math.PI * 2);
    ctx.fill();
  }

  const label = { x: 110, y: 500, w: 860, h: laughs > 0 ? 640 : 560 };
  round(ctx, C.paper, [label.x, label.y, label.w, label.h], 10);
  for (const [cx, turn] of [[label.x + 30, -0.6], [label.x + label.w - 30, 0.6]]) {
    ctx.save();
    ctx.translate(cx, label.y + 24);
    ctx.rotate(turn);
    ctx.fillStyle = C.tape;
    ctx.fillRect(-90, -26, 180, 52);
    ctx.restore();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = C.soft;
  ctx.font = hand(50);
  ctx.fillText("저 이런 AI임다", W / 2, label.y + 98);
  ctx.fillStyle = C.ink;
  name(ctx, title, label.w - 120, 116);
  ctx.fillText(title, W / 2, label.y + 214);
  model.strengths.forEach((s, i) => {
    const y = label.y + 320 + i * 84;
    ctx.textAlign = "left";
    ctx.fillStyle = C.ink;
    ctx.font = sans(46, 700);
    ctx.fillText(s.name, label.x + 110, y);
    stars(ctx, s.stars, label.x + label.w - 110 - MAX_STARS * 56, y + 4, 56);
  });
  ctx.textAlign = "center";
  if (laughs > 0) {
    ctx.fillStyle = C.ink;
    ctx.font = hand(54);
    ctx.fillText(`웃긴 답 ${laughs.toLocaleString("ko-KR")}번`, W / 2, label.y + 588);
  }

  ctx.fillStyle = C.ink;
  ctx.font = hand(72);
  ctx.fillText(TITLE, W / 2, height - 96);
  ctx.font = sans(28);
  ctx.fillText(host, W / 2, height - 48);
  return toPng(el);
}
