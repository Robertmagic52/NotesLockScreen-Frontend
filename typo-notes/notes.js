// A note in the iOS Notes app, drawn in the browser: the note itself, the glass buttons, the
// format bar and the whole keyboard. Sizes, colours and motion were measured from screenshots
// and 60 fps recordings of iOS 27. Only the look and the feel are here. Nothing in this file
// decides what a key means: every key goes past you first and you say what lands in the note.
//
//   import { openNotes } from "./notes.js";
//   const note = await openNotes(document.body, {
//     theme: "auto",             // "auto", "light" or "dark"
//     keys: "emoji",             // "emoji" (one language) or "globe" (two or more)
//     key: (k) => undefined,     // return text to put in the note instead, or false for nothing
//     on: (name, detail) => {},  // "change", "press", "release", "done", "back" (see README)
//   });
//   note.close();

import { CAPS } from "./keycaps.js";

const CSS_HREF = new URL("./notes.css", import.meta.url).href;

/* ------------------------------------------------------------------ small helpers */

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const f2 = v => +v.toFixed(3);
// a frame lands on whole device pixels, the way UIKit rounds it
const snap = v => { const d = window.devicePixelRatio || 1; return Math.floor(v * d + 0.5) / d; };
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function loadCss() {
  if (document.querySelector('link[data-mod="notes"]')) return Promise.resolve();
  return new Promise(res => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = CSS_HREF; l.dataset.mod = "notes";
    l.onload = l.onerror = () => res();
    document.head.appendChild(l);
  });
}

/* ------------------------------------------------------------------ motion */

// The keyboard, up and down: an overdamped spring with decay rates of 18 and 40 a second,
// fitted to the top edge of the keyboard frame by frame at 60 fps.
const KB_MS = 420, R1 = 18, R2 = 40;
const kbLeft = t => (R2 * Math.exp(-R1 * t) - R1 * Math.exp(-R2 * t)) / (R2 - R1);
function kbEase() {
  const end = kbLeft(KB_MS / 1000), pts = [];
  for (let i = 0; i <= 42; i++) pts.push(f2((1 - kbLeft(i / 42 * KB_MS / 1000)) / (1 - end)));
  const s = "linear(" + pts.join(", ") + ")";
  try { return CSS.supports("transition-timing-function", s) ? s : "cubic-bezier(.17,.84,.44,1)"; } catch (e) { return "cubic-bezier(.17,.84,.44,1)"; }
}

/* ------------------------------------------------------------------ shapes */

// Apple's corners are not circles: the curve starts about 1.53 radii from the corner.
const CC = [[0, 1.528665, 0, 1.088493, 0, .868407, .074911, .631494], [.074911, .631494, .16906, .372824, .372824, .16906, .631494, .074911], [.631494, .074911, .868407, 0, 1.088493, 0, 1.528665, 0]];
function corner(r, map) {
  return CC.map(s => "C" + [[s[2], s[3]], [s[4], s[5]], [s[6], s[7]]].map(p => map(p[0] * r, p[1] * r).map(f2).join(" ")).join(" ")).join("");
}
// a rounded rectangle with continuous corners: r is one radius, or [top, bottom]
export function roundRect(w, hh, r) {
  const [t, b] = Array.isArray(r) ? r : [r, r], k = 1.528665;
  return `M0 ${f2(t * k)}` + corner(t, (x, y) => [x, y]) + `L${f2(w - t * k)} 0` + corner(t, (x, y) => [w - y, x]) +
    `L${f2(w)} ${f2(hh - b * k)}` + corner(b, (x, y) => [w - x, hh - y]) + `L${f2(b * k)} ${f2(hh)}` + corner(b, (x, y) => [y, hh - x]) + "Z";
}
// a glass pill. Its ends are a little longer than half circles; the three numbers were fitted
// to the outline of the real one, and a round button is simply a circle.
function pill(w, hh, o = 0) {
  const H = hh / 2, wide = w / hh;
  const [a, n, m] = wide < 1.05 ? [H, 2, 2] : wide > 5 ? [25.264 / 24 * H, 1.936, 2.391] : [29.43 / 22 * H, 1.821, 3.183];
  const at = v => a * (1 - Math.pow(1 - Math.pow(v, n), 1 / m)), P = [], N = 40;
  // points crowd towards the flat top, where the curve moves fastest
  for (let i = 0; i <= N; i++) { const s = Math.sin(i / N * Math.PI / 2), v = Math.pow(1 - Math.pow(s, 3), 1 / 1.6); P.push([at(clamp(v, 0, 1)), H - H * clamp(v, 0, 1)]); }
  // o moves the outline out by that much, for the hairline round the edge
  const g = ([x, y]) => { if (!o) return [x, y]; const cx = a, cy = H, d = Math.hypot((x - cx) / a, (y - cy) / H) || 1; return [x + (x - cx) / a / d * o, y + (y - cy) / H / d * o]; };
  const q = P.map(g), L = p => p.map(f2).join(" ");
  const left = q.slice().reverse();                               // from the middle of the side to the top
  const all = [...left, ...q.map(([x, y]) => [w - x, y]), ...left.map(([x, y]) => [w - x, hh - y]), ...q.map(([x, y]) => [x, hh - y])];
  return "M" + all.map(L).join("L") + "Z";
}

/* ------------------------------------------------------------------ glass */

let uid = 0;
// One piece of glass: a soft shadow under it, the fill, and a hairline that is strongest at the
// sides in light mode and at the top and bottom in dark mode.
function glass(w, hh, cls = "") {
  const id = "ntg" + (++uid), d = pill(w, hh);
  const g = h("div", "nt-g " + cls);
  g.style.width = w + "px"; g.style.height = hh + "px";
  g.innerHTML = `<i class="nt-gs"></i><i class="nt-gf" style="-webkit-clip-path:path('${d}');clip-path:path('${d}')"></i>
<svg class="nt-gr" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" aria-hidden="true"><defs>
<linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop class="a" offset="0"/><stop class="b" offset=".2"/><stop class="c" offset=".5"/><stop class="d" offset=".8"/><stop class="e" offset="1"/></linearGradient>
<linearGradient id="${id}d" x1="0" y1="0" x2="0" y2="1"><stop class="a" offset="0"/><stop class="b" offset=".1"/><stop class="c" offset=".34"/><stop class="c" offset=".66"/><stop class="b" offset=".9"/><stop class="a" offset="1"/></linearGradient>
<clipPath id="${id}c"><path d="${d}"/></clipPath></defs>
<path class="nt-rl" d="${pill(w, hh, .333)}" stroke="url(#${id}l)"/>
<g clip-path="url(#${id}c)"><path class="nt-rd" d="${d}" stroke="url(#${id}d)" stroke-width="2"/><path class="nt-rd" d="${d}" stroke="url(#${id}d)" stroke-width=".9"/></g></svg>`;
  return g;
}

/* ------------------------------------------------------------------ icons */
// Drawn in the coordinates of a 402 by 874 pt screen, so each one can be laid over a screenshot.

const S = (box, w, body, cls = "") => `<svg class="nt-i ${cls}" viewBox="${box}" width="${box.split(" ")[2]}" height="${box.split(" ")[3]}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const FACE = "M71.95 781.45Q77.75 783.3 83.55 781.45Q84.1 781.35 84 781.95C83.4 785.1 81 787.05 77.75 787.05S72.1 785.1 71.5 781.95Q71.4 781.35 71.95 781.45Z";
const TEETH = "M73.05 782.75Q77.75 783.85 82.45 782.75Q82.35 783.65 81.7 784.1Q77.75 784.95 73.8 784.1Q73.15 783.65 73.05 782.75Z";
const ICON = {
  back: S("16 62 44 44", 2.45, '<path d="M40.62 76.15 32.45 84.18 40.62 92.35"/>'),
  share: S("229.33 62 46.33 44", 1.72, '<path d="M252.5 86.25V72.45M248.75 75.95 252.5 72.3 256.25 75.95"/><path stroke-linecap="butt" d="M249.75 79.2H247.6A3.75 3.75 0 0 0 243.87 82.95V91.05A3.75 3.75 0 0 0 247.6 94.8H257.45A3.75 3.75 0 0 0 261.2 91.05V82.95A3.75 3.75 0 0 0 257.45 79.2H255.3"/>'),
  more: S("283.67 62 46.33 44", 0, '<g fill="currentColor"><circle cx="299" cy="84.25" r="2.08"/><circle cx="306.83" cy="84.25" r="2.08"/><circle cx="314.62" cy="84.25" r="2.08"/></g>'),
  tick: S("342 62 44 44", 2.25, '<path d="M355.8 85.4 361.62 92.3 372.12 76.45"/>'),
  aa: S("20 517.33 34 48", 1.9, '<path d="M24.95 548 30.1 534.2Q30.6 533.95 31.15 534.2L36.35 548M27 543.4H34.3"/><ellipse cx="43.9" cy="542.75" rx="4.35" ry="5.25"/><path d="M48.7 537.6V548"/>'),
  check: S("96 517.33 30 48", 1.72, '<circle cx="103.33" cy="535" r="4.67" fill="currentColor" stroke="none"/><path class="nt-cut" d="M101.3 535.35 102.75 537.1 105.4 533.05" stroke-width="1.05"/><circle cx="103.33" cy="547.33" r="3.87" stroke-width="1.6"/><path d="M111.2 534.87H122.1M111.2 547.33H122.1"/>'),
  table: S("170 517.33 30 48", 1.72, '<rect x="173.03" y="532.2" width="23.42" height="17.95" rx="2.3"/><path stroke-linecap="butt" d="M173 538.05H196.5M173 544.1H196.5M184.75 532.2V550.1"/>'),
  clip: S("242.17 517.25 28 48", 1.62, '<path d="M258.65 537.1 251 544.8A1.85 1.85 0 0 0 253.6 547.42L264.45 536.98A3.87 3.87 0 0 0 258.95 531.52L248.25 542.1A5.68 5.68 0 0 0 256.28 550.12L263.95 542.05"/>'),
  pen: S("308 517.33 28 48", 1.72, '<circle cx="322.42" cy="541" r="10.08"/><path stroke-width="1.5" d="M319.95 541.75 318 549.7M324.85 541.75 326.85 549.7"/><path fill="currentColor" stroke-width=".9" d="M321.9 536.2Q322.4 535.35 322.95 536.2L324.6 541.35 325.15 542.35H319.65L320.25 541.35Z"/>'),
  bold: S("376 517.33 26 48", 0, '<path fill="currentColor" fill-rule="evenodd" d="M382.33 534.9Q382.33 533.33 383.9 533.33H389.6C392.75 533.33 394.6 534.95 394.6 537.35 394.6 539.05 393.5 540.35 391.8 540.75 393.95 541.05 395.35 542.55 395.35 544.6 395.35 547.25 393.3 548.67 389.95 548.67H383.9Q382.33 548.67 382.33 547.1ZM385.85 535.75V539.75H388.6C390.15 539.75 391.05 539 391.05 537.7 391.05 536.45 390.2 535.75 388.8 535.75ZM385.85 542V546.15H388.95C390.75 546.15 391.7 545.45 391.7 544.1 391.7 542.75 390.7 542 388.9 542Z"/>'),
  italic: S("0 0 26 48", 1.9, '<path d="M11.2 16.6H18.4M7.6 30.8H14.8M15 16.6 11 30.8"/>'),
  under: S("0 0 26 48", 1.9, '<path d="M8 15.8V23.2A5 5 0 0 0 18 23.2V15.8M7 32.4H19"/>'),
  strike: S("0 0 26 48", 1.9, '<path d="M17.6 19.3C17 17.3 15.3 16.2 13 16.2 10.2 16.2 8.4 17.6 8.4 19.8 8.4 21.4 9.4 22.6 11.4 23.4M5 24H21M8 27.6C8.6 29.8 10.4 31 13.1 31 16 31 17.9 29.5 17.9 27.3 17.9 26.4 17.6 25.6 17 25"/>'),
  list: S("0 0 30 48", 1.72, '<g fill="currentColor" stroke="none"><circle cx="5.6" cy="17.6" r="1.6"/><circle cx="5.6" cy="24" r="1.6"/><circle cx="5.6" cy="30.4" r="1.6"/></g><path d="M11 17.6H25M11 24H25M11 30.4H25"/>'),
  inc: S("0 0 30 48", 1.72, '<path d="M4 16.5H26M14 21.5H26M14 26.5H26M4 31.5H26M4.4 21.6 8 24 4.4 26.4Z"/>'),
  dec: S("0 0 30 48", 1.72, '<path d="M4 16.5H26M14 21.5H26M14 26.5H26M4 31.5H26M8 21.6 4.4 24 8 26.4Z"/>'),
  compose: S("326 798 48 48", 1.72, '<path stroke-linecap="butt" d="M354.3 814.15H345.6A4.75 4.75 0 0 0 340.87 818.9V826.55A4.75 4.75 0 0 0 345.6 831.3H353.1A4.75 4.75 0 0 0 357.85 826.55V818"/><path stroke-width="2.05" stroke-linecap="butt" d="M349.05 823.2 358.35 813.9"/><path fill="currentColor" stroke-width=".5" d="M349.7 822.4 347.7 824.55 350 823.7Z"/><path stroke-width="1.95" stroke-linecap="round" d="M359.98 812.27 360.2 812.05"/>'),
  shift: S("6.5 706 45.5 43", 1.55, '<path class="nt-sf" d="M28.25 720.5Q28.85 719.95 29.45 720.5L37.8 728.6Q38.6 729.6 37.4 729.62H33.05V734.7Q33.05 735.82 31.93 735.82H25.97Q24.85 735.82 24.85 734.7V729.62H20.5Q19.3 729.6 20.1 728.6Z"/>'),
  caps: S("6.5 706 45.5 43", 1.55, '<path fill="currentColor" d="M28.4 719.2Q28.98 718.65 29.6 719.2L37.8 726.3Q38.6 727.3 37.4 727.32H33.15V729.9Q33.15 731.02 32.03 731.02H26.1Q25 731.02 25 729.9V727.32H20.5Q19.3 727.3 20.1 726.3Z"/><rect x="25" y="734" width="8.15" height="2.85" rx=".6" fill="currentColor"/>'),
  del: S("350 706 45.5 43", 1.55, '<path class="nt-df" d="M371.2 720.25H380.2Q382.35 720.25 382.35 722.4V733.8Q382.35 735.95 380.2 735.95H371.2Q370.2 735.95 369.5 735.25L363.8 729.3Q362.8 728.1 363.8 726.9L369.5 720.95Q370.2 720.25 371.2 720.25Z"/><path class="nt-dx" d="M371.45 724.95 378.05 731.4M378.05 724.95 371.45 731.4"/>'),
  ret: S("302.75 760 92.75 43", 1.62, '<path d="M350.55 773.42H356.3Q358.05 773.42 358.05 775.17V781.65Q358.05 783.4 356.3 783.4H340.6M345.6 778 340.3 783.4 345.6 788.75"/>'),
  more123: S("6.5 706 45.5 43", 1.15, '<path stroke-linecap="butt" d="M18.7 723.45V730.25M21.68 723.45V730.25M16.7 725.36H23.7M16.7 728.34H23.7"/><path stroke-width="1.24" stroke-linecap="butt" d="M28.82 723.1V730.45M25.25 726.78H32.45M34.05 725.33H40.35M34.05 728.17H40.35"/>'),
  tilde: S("125 652 33.5 43", 1.85, '<path stroke-linecap="butt" d="M137 674.45C137.05 672.3 137.9 671.25 139.3 671.25 141.1 671.25 142 673.6 143.7 673.6 145.1 673.6 145.9 672.5 145.95 670.45"/>'),
  emoji: S("66.25 768.75 23 24", 1.5, `<circle class="nt-ed" cx="77.75" cy="780.75" r="8.72"/><g class="nt-ef" stroke="none"><ellipse cx="75" cy="778.65" rx="1.12" ry="1.38"/><ellipse cx="80.5" cy="778.65" rx="1.12" ry="1.38"/><path d="${FACE}"/><path class="nt-et" d="${TEETH}"/></g>`),
  globe: S("28 819 29 30", 1.55, '<circle cx="42.5" cy="833.83" r="12.65"/><path stroke-linecap="butt" d="M29.9 833.83H55.1M42.5 821.2V846.5M42.5 821.2C38.9 823.4 36.7 828.4 36.7 833.83S38.9 844.3 42.5 846.5M42.5 821.2C46.1 823.4 48.3 828.4 48.3 833.83S46.1 844.3 42.5 846.5M33.1 825.55C38.4 828.95 46.6 828.95 51.9 825.55M33.1 842.1C38.4 838.7 46.6 838.7 51.9 842.1"/>'),
  mic: S("349 816 21 34", 1.62, '<rect class="nt-mf" x="355.38" y="819.55" width="7.8" height="16.8" rx="3.9"/><path d="M350.9 830.05V832.6A8.4 8.4 0 0 0 367.67 832.6V830.05M353.3 845.95H365.25"/><path stroke-linecap="butt" d="M359.28 841V845.9"/>'),
};

/* ------------------------------------------------------------------ keys */

const LETTERS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const NUMBERS = ["1234567890", "-/:;()$&@\"", ".,?!'"];
const SYMBOLS = ["[]{}#%^*+=", "_\\|~<>€£$¥•", ".,?!'"];
// What a held letter offers, in the order iOS 27 lays them out for an English keyboard. The
// second value is where the letter itself sits. "a" has two rows, the lower one first.
const MORE = {
  a: ["aàáâäǎ", 0, "æãåāăą"], c: ["cçćčċ", 0], d: ["dďð", 0], e: ["ëéeèêěẽēėę", 2], g: ["gğġ", 0], h: ["hħ", 0],
  i: ["įıīĩïíìiîǐ", 7], k: ["ķk", 1], l: ["ľļłl", 3], n: ["ňņńñn", 4], o: ["őōõøœǒöóòoô", 9], r: ["rř", 0],
  s: ["sßşșśš", 0], t: ["tțťþ", 0], u: ["ųůűũüúùuûǔū", 7], w: ["wŵ", 0], y: ["ÿŷýy", 3], z: ["zźžż", 0],
};
const up = c => (c === "ß" ? "ẞ" : c === "ı" ? "I" : c.toUpperCase());

// Sets a character the way the key has it: size, width, weight and where its baseline sits from
// the middle of the box. It is SVG text because that puts the baseline exactly where it is told;
// a line box rounds it, and rounds it differently on a phone and on a Mac.
const KIN = { æ: "a", œ: "o", ø: "o", ł: "l", ħ: "h", ı: "i", ð: "d", þ: "p", ß: "b" };
const plain = c => { const b = c.normalize("NFD")[0], l = KIN[b.toLowerCase()]; return l ? (b === b.toLowerCase() ? l : l.toUpperCase()) : b; };
const NS = "http://www.w3.org/2000/svg";
function cut(e, c, k = 1, how = c, dx, dy = 0) {
  if (c === "~") { e.innerHTML = ICON.tilde; if (k !== 1) e.firstChild.style.transform = `translate(0, ${dy / 2}px) scale(${k})`; return; }
  const g = CAPS[how] || CAPS[plain(how)] || [c === c.toLowerCase() ? 24.6 : 21.5, 95, 390, 0, 6];
  const v = document.createElementNS(NS, "svg"), t = document.createElementNS(NS, "text");
  v.setAttribute("class", "nt-ch"); v.setAttribute("width", 1); v.setAttribute("height", 1);
  t.setAttribute("x", f2(.5 + (dx ?? g[3]))); t.setAttribute("y", f2(.5 + g[4] * k + dy));
  t.style.cssText = `font-size:${f2(g[0] * k)}px;font-stretch:${g[1]}%;font-weight:${g[2]}`;
  t.textContent = c; v.append(t); e.replaceChildren(v);
}

// Where everything on the keyboard sits, for a screen w wide. A row is ten keys with 6 pt
// between them and 6.5 pt at the sides. The rows are 54 pt apart with 43 pt keys, and 56 with
// 45 on the bigger phones, which leave more room under the space bar too.
const EDGE = 6.5, GAP = 6, TOP = 24.67;
const tall = w => (w > 408 ? { row: 56, key: 45, all: 319.67 } : { row: 54, key: 43, all: 300.67 });
function plan(w, layout, globe, curr) {
  const { row: ROW, key: KEY } = tall(w);
  const p = (w - 2 * EDGE + GAP) / 10, k = p - GAP, half = EDGE + p / 2, wide = 45.5 + (w - 402) * .127, out = [];
  const add = (id, x, r, kw, extra) => out.push(Object.assign({ id, x, y: TOP + r * ROW, w: kw, h: KEY, row: r }, extra));
  const chars = layout === "abc" ? LETTERS : layout === "123" ? NUMBERS.map(s => s.replace("$", curr)) : SYMBOLS.map(s => s.replace(curr, ""));
  [...chars[0]].forEach((c, i) => add(c, EDGE + p * i, 0, k, { ch: c }));
  [...chars[1]].forEach((c, i) => add(c, (layout === "abc" ? half : EDGE) + p * i, 1, k, { ch: c }));
  if (layout === "abc") [...chars[2]].forEach((c, i) => add(c, half + p * (i + 1), 2, k, { ch: c }));
  else { const x0 = half + p, x1 = half + p * 7 + k, pw = (x1 - x0 + GAP) / 5; [...chars[2]].forEach((c, i) => add(c, x0 + pw * i, 2, pw - GAP, { ch: c })); }
  add(layout === "abc" ? "shift" : layout === "123" ? "sym" : "num", EDGE, 2, wide, layout === "abc" ? {} : { label: layout === "123" ? "#+=" : "123" });
  add("delete", w - EDGE - wide, 2, wide);
  const s0 = half + p * 2, sR = half + p * 6 + k, left = half + p + k - EDGE, r0 = half + p * 7;
  const lab = layout === "abc" ? "123" : "ABC", id = layout === "abc" ? "num" : "abc";
  if (globe) { const m = (left - GAP) / 2; add(id, EDGE, 3, m, { label: lab, big: 1 }); add("emoji", EDGE + m + GAP, 3, m); } else add(id, EDGE, 3, left, { label: lab, big: 1 });
  add("space", s0, 3, sR - s0); add("return", r0, 3, w - EDGE - r0);
  return out;
}

/* ------------------------------------------------------------------ the note */

// iOS text sizes, from the smallest to the largest of the ordinary ones: [title, body]
const SIZES = { xs: [25, 14], s: [26, 15], m: [27, 16], l: [28, 17], xl: [30, 19], xxl: [32, 21], xxxl: [34, 23] };
const LINE = 1.193359;              // the line height of San Francisco, as a share of its size
const PHONE = /iPhone|iPod/.test(navigator.userAgent);

// The phone's own text size (Settings, Display and Brightness), which Safari lets a page read.
function ownSize() {
  if (!PHONE) return SIZES.l;
  const p = h("span", null, "A"); p.style.cssText = "position:absolute;visibility:hidden;font:-apple-system-body";
  document.body.appendChild(p); const b = parseFloat(getComputedStyle(p).fontSize); p.remove();
  return Object.values(SIZES).find(s => s[1] === Math.round(b)) || SIZES.l;
}

// Where a line of text sits in its box is rounded by the browser, and not the same way on a phone
// as on a Mac. This measures it: how far the line has to move, and how far the middle of the
// letters' own box is from where the middle of the line should be.
function settle(root, size, weight) {
  const d = h("div"), dot = h("i"); d.style.cssText = `position:absolute;visibility:hidden;top:0;font-size:${size}px;font-weight:${weight};line-height:${LINE}`;
  d.textContent = "Hx"; dot.style.cssText = "display:inline-block;width:0;height:0"; d.append(dot); root.append(d);
  const r = document.createRange(); r.selectNodeContents(d.firstChild);
  const top = d.getBoundingClientRect().top, base = dot.getBoundingClientRect().bottom - top, q = r.getBoundingClientRect();
  d.remove();
  return { move: size * .9743 - base, mid: size * (.9743 - LINE / 2) - (base - (q.top + q.height / 2 - top)) };
}

export async function openNotes(host = document.body, opts = {}) {
  await loadCss();
  const o = Object.assign({ theme: "auto", keys: "emoji", language: "EN", currency: "$", text: "", textSize: "auto", date: "", keyboard: true,
    preview: true, suggestions: null, autocap: true, dot: true, hold: 550, zIndex: 10 }, opts);
  const say = (n, d) => { if (o.on) o.on(n, d || {}); };
  const mq = matchMedia("(prefers-color-scheme: dark)");

  /* ---- state */
  let text = String(o.text || ""), caret = text.length, marks = [], editing = false, closed = false;
  let layout = "abc", shift = "off", shownInstead = null, words = Array.isArray(o.suggestions) ? o.suggestions : [];
  const strip = o.suggestions != null && o.suggestions !== false;

  /* ---- build */
  const root = h("div", "nt"); root.style.zIndex = o.zIndex;
  const [title, body] = Array.isArray(o.textSize) ? o.textSize : SIZES[o.textSize] || ownSize();
  root.style.setProperty("--t", title + "px"); root.style.setProperty("--b", body + "px");
  const scroll = h("div", "nt-scroll"), page = h("div", "nt-page"), date = h("div", "nt-date"), lines = h("div", "nt-lines"), bar = h("i", "nt-caret");
  page.append(date, lines, bar); scroll.append(page);
  const fade = h("i", "nt-fade");

  const nav = h("div", "nt-nav");
  const button = (g, name, icon, label) => { const b = h("button", "nt-b nt-b-" + name, icon); b.type = "button"; b.setAttribute("aria-label", label); g.append(b); return b; };
  const gBack = glass(44, 44, "nt-back"), gMain = glass(100.67, 44, "nt-main"), gTick = glass(44, 44, "nt-tick");
  const bBack = button(gBack, "back", ICON.back, "Back"), bShare = button(gMain, "share", ICON.share, "Share"), bMore = button(gMain, "more", ICON.more, "More"), bTick = button(gTick, "tick", ICON.tick, "Done");
  nav.append(gBack, gMain, gTick);

  const foot = h("div", "nt-foot"), gTools = glass(167, 48, "nt-tools"), gPen = glass(48, 48, "nt-pen");
  const tools = [["check", "Checklist"], ["clip", "Attachments"], ["pen", "Markup"]].map(([n, l]) => button(gTools, "t-" + n, ICON[n], l));
  const bPen = button(gPen, "compose", ICON.compose, "New Note");
  foot.append(gTools, gPen);

  const kb = h("div", "nt-kb"), fmtBox = h("div", "nt-fmt"), panel = h("div", "nt-panel"), keysBox = h("div", "nt-keys"), wordsBox = h("div", "nt-words"), over = h("div", "nt-over");
  kb.append(fmtBox, panel, over);
  root.append(scroll, fade, foot, nav, kb);
  root.classList.toggle("nt-has-words", strip);
  root.classList.toggle("nt-globe", o.keys === "globe");
  root.style.setProperty("--kb-ease", kbEase()); root.style.setProperty("--kb-ms", (reduced() ? 1 : KB_MS) + "ms");
  if (getComputedStyle(host).position === "static" && host !== document.body) host.style.position = "relative";
  if (host !== document.body) root.style.position = "absolute";
  host.append(root);

  /* ---- theme */
  const themeMeta = document.querySelector('meta[name="theme-color"]:not([media])'), wasTheme = themeMeta && themeMeta.content;
  const wasBar = document.documentElement.style.getPropertyValue("--sbar");
  let theme = o.theme;
  function paint() {
    const d = theme === "dark" || (theme === "auto" && mq.matches);
    root.dataset.theme = d ? "dark" : "light";
    document.documentElement.style.setProperty("--sbar", d ? "#000" : "#fff");
    if (themeMeta) themeMeta.content = d ? "#000000" : "#ffffff";
  }
  paint(); mq.addEventListener("change", paint);

  /* ---- the text */
  const shown = () => (shownInstead == null ? text : shownInstead);
  function draw() {
    const s = shown(); let at = 0;
    lines.textContent = "";
    s.split("\n").forEach((para, i) => {
      const p = h("div", i ? "nt-p" : "nt-t"); p._at = at;
      const cuts = [0, para.length], ms = shownInstead == null ? marks : [];
      ms.forEach(m => { cuts.push(clamp(m.from - at, 0, para.length), clamp(m.to - at, 0, para.length)); });
      const c = [...new Set(cuts)].sort((a, b) => a - b);
      for (let k = 0; k < c.length - 1; k++) {
        const bit = para.slice(c[k], c[k + 1]), m = ms.some(q => q.from - at <= c[k] && q.to - at >= c[k + 1]);
        const n = m ? h("u") : h("span"); n.textContent = bit; p.append(n);
      }
      if (!para) p.append(h("br"));
      lines.append(p); at += para.length + 1;
    });
    root.classList.toggle("nt-empty", !text);
    bShare.disabled = !text; bPen.disabled = !text;
    place();
  }
  // the element and offset a position in the text falls in
  function spot(i) {
    const ps = lines.children; let p = ps[0];
    for (const q of ps) if (q._at <= i) p = q;
    let left = i - p._at;
    for (const n of p.children) { const t = n.firstChild; if (!t || t.nodeType !== 3) continue; if (left <= t.length) return { p, t, o: left }; left -= t.length; }
    return { p, t: null, o: 0 };
  }
  function place(keep) {
    const { p, t, o: off } = spot(clamp(caret, 0, shown().length)), box = page.getBoundingClientRect(), head = p === lines.firstChild;
    const size = head ? title : body, lh = size * LINE;
    let x, y;
    if (t) {
      const r = document.createRange(); r.setStart(t, off); r.setEnd(t, off);
      let q = r.getClientRects(); q = q.length ? q[q.length - 1] : r.getBoundingClientRect();
      x = q.left - box.left; y = q.top + q.height / 2 - box.top - (head ? fitT : fitB).mid;
    } else { const q = p.getBoundingClientRect(); x = q.left - box.left; y = q.top - box.top - (head ? fitT : fitB).move + lh / 2; }
    const ch = (head ? Math.floor : Math.ceil)(lh + 2.62);   // whole points, as UIKit has it
    x = Math.min(x, box.width - 27);
    bar.style.height = ch + "px";
    bar.style.transform = `translate(${snap(x - (off ? .54 : .87))}px, ${Math.ceil(y - ch / 2 - .02)}px)`;
    // starts the blink again, solid, the way typing does
    bar.style.animation = "none"; void bar.offsetWidth; bar.style.animation = "";
    if (editing && !keep) reveal(y + ch / 2 + 8, y - ch / 2 - 8);
  }
  function reveal(bottom, top) {
    const see = scroll.clientHeight - kbHeight() - 56, pageTop = page.offsetTop, st = scroll.scrollTop;
    if (pageTop + bottom - st > see) scroll.scrollTop = pageTop + bottom - see;
    else if (pageTop + top - st < 100) scroll.scrollTop = Math.max(0, pageTop + top - 110);
  }

  // a change to the text between two positions; marks after it move along, marks it touches go
  function edit(from, to, put) {
    from = clamp(from, 0, text.length); to = clamp(to, from, text.length);
    text = text.slice(0, from) + put + text.slice(to);
    const by = put.length - (to - from);
    marks = marks.filter(m => m.to <= from || m.from >= to).map(m => (m.from >= to && to > from || m.from >= to ? { from: m.from + by, to: m.to + by } : m));
    caret = caret >= to ? caret + by : Math.min(caret, from + put.length);
  }
  function changed(quiet) { draw(); if (!quiet) say("change", { text, caret }); autoShift(); }

  /* ---- shift */
  function autoShift() {
    if (shift === "lock") return;
    let want = "off";
    if (o.autocap) { const b = text.slice(0, caret); if (!b || /\n$/.test(b) || /[.!?]["')\]]*\s+$/.test(b)) want = "on"; }
    if (want !== shift) { shift = want; faces(); }
  }

  /* ---- a key goes past the host first */
  function press(id, ch) {
    if (closed) return;
    shownInstead = null;
    const k = { key: id, text: ch, before: text, caret };
    const r = o.key ? o.key(k, api) : undefined;
    if (closed) return;
    if (id === "delete") {
      if (r !== false && caret > 0) { const n = [...text.slice(0, caret)].pop().length; const at = caret - n; edit(at, caret, ""); caret = at; }
    } else if (r !== false) {
      let put = typeof r === "string" ? r : ch;
      // two spaces after a word make a full stop, unless you took the space over yourself
      if (id === "space" && r === undefined && o.dot && /[^\s.,!?;:] $/.test(text.slice(0, caret)) && performance.now() - lastSpace < 700) { edit(caret - 1, caret, "."); }
      if (id === "space") lastSpace = performance.now();
      const at = caret; edit(at, at, put); caret = at + put.length;
    }
    if (shift === "on") shift = "off";
    changed();
    if (layout !== "abc" && (id === "space" || id === "return" || ch === "'")) setLayout("abc"); else faces();
  }
  let lastSpace = -1e9;

  /* ---- the keyboard */
  let W = 0, keys = [];
  const kbHeight = () => (editing ? tall(W).all + (strip ? 28 : 0) : 0);
  function setLayout(l) { layout = l; buildKeys(); }
  function buildKeys() {
    keysBox.textContent = "";
    keys = plan(W, layout, o.keys === "globe", o.currency);
    keys.forEach(k => {
      const x = snap(k.x), y = snap(k.y), w = snap(k.x + k.w) - x, hh = snap(k.y + k.h) - y;
      const e = h("div", "nt-k nt-k-" + (k.ch ? "c" : k.id));
      e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${hh}px`;
      e.innerHTML = `<svg class="nt-kf" width="${w}" height="${hh}" aria-hidden="true"><path d="${roundRect(w, hh, 8.4)}"/></svg>`;
      const f = h("span", "nt-kt"); e.append(f); k.el = e; k.face = f; k.px = { x, y, w, h: hh };
      keysBox.append(e);
    });
    faces();
  }
  function faces() {
    root.classList.toggle("nt-upper", shift !== "off");
    keys.forEach(k => {
      if (k.ch) { const c = layout === "abc" && shift !== "off" ? up(k.ch) : k.ch, s = k.ch === "'" ? "′" : k.ch === '"' ? "″" : c; k.now = c; cut(k.face, s); }
      else if (k.label === "#+=") k.face.innerHTML = ICON.more123;
      else if (k.label) cut(k.face, k.label, 1, k.big ? k.label : "small 123");
      else if (k.id === "shift") { k.face.innerHTML = shift === "lock" ? ICON.caps : ICON.shift; k.el.classList.toggle("nt-on", shift !== "off"); }
      else if (k.id === "delete") { if (!k.face.firstChild) k.face.innerHTML = ICON.del; }
      else if (k.id === "return") { if (!k.face.firstChild) k.face.innerHTML = ICON.ret; }
      else if (k.id === "emoji") { if (!k.face.firstChild) k.face.innerHTML = ICON.emoji; }
      else if (k.id === "space" && o.keys === "globe") { const b = h("b", "nt-lang"); cut(b, o.language, 1, "language"); k.face.replaceChildren(b); }
    });
  }
  function size() {
    const w = root.clientWidth; if (!w || w === W) return;
    W = w;
    root.classList.toggle("nt-big", W > 408);
    // the format bar and the panel behind the keys
    fmtBox.textContent = "";
    const bw = W - 16, g = glass(bw, 48, "nt-bar"), clip = h("div", "nt-bar-c"), run = h("div", "nt-bar-r");
    clip.style.clipPath = clip.style.webkitClipPath = `inset(5px round 19px)`;
    [["aa", 12, 34], ["check", 88, 30], ["table", 162, 30], ["clip", 234, 28], ["pen", 300, 28], ["bold", 368, 26], ["italic", 436, 26], ["under", 504, 26], ["strike", 572, 26], ["list", 638, 30], ["dec", 708, 30], ["inc", 778, 30]].forEach(([n, x]) => {
      const b = h("button", "nt-b", ICON[n]); b.type = "button"; b.tabIndex = -1; b.style.left = x + "px"; b.dataset.f = n; b.addEventListener("click", () => say("format", { name: n })); run.append(b);
    });
    clip.append(run); g.append(clip); fmtBox.append(g);
    const ph = tall(W).all + (strip ? 28 : 0), long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
    // the foot of the keyboard follows the corner of the screen, a little inside it
    const cut = !PHONE ? 59.5 : long / short < 2 ? 0 : { 375: 37, 390: 45, 393: 52.5, 402: 59.5, 414: 37, 420: 59.5, 428: 50.5, 430: 52.5, 440: 59.5 }[short] ?? 45;
    const d = roundRect(W, ph, [26.2, cut]), id = "ntp" + (++uid);
    panel.style.height = ph + "px";
    panel.innerHTML = `<svg class="nt-pf" width="${W}" height="${ph}" viewBox="0 0 ${W} ${ph}" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${ph}"><stop class="a" offset="0"/><stop class="b" offset="${f2(1.4 / ph)}"/><stop class="c" offset="${f2(5 / ph)}"/><stop class="d" offset="${f2(13 / ph)}"/><stop class="d" offset="1"/></linearGradient>
<linearGradient id="${id}r" class="nt-pg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${ph}">${[[0, .14], [5, .22], [17, .37], [45, .42], [ph - 74, .43], [ph - 54, .41], [ph - 19, .31], [ph - 8, .25], [ph, .2]].map(([y, a]) => `<stop offset="${f2(y / ph)}" stop-color="#000" stop-opacity="${a}"/>`).join("")}</linearGradient></defs>
<path class="nt-pr" d="${d}" stroke="url(#${id}r)"/><path d="${d}" fill="url(#${id})"/></svg>`;
    if (strip) panel.append(wordsBox);
    panel.append(keysBox);
    keysBox.style.top = strip ? "28px" : "0";
    const low = h("div", "nt-low"); low.style.top = (ph - 58) + "px";
    low.innerHTML = o.keys === "globe" ? ICON.globe : ICON.emoji.replace('width="23" height="24"', 'width="32.78" height="34.2"');
    low.insertAdjacentHTML("beforeend", ICON.mic);
    low.children[0].classList.add("nt-low-l"); low.children[1].classList.add("nt-low-r");
    panel.append(low);
    buildKeys(); drawWords();
    root.style.setProperty("--kb-h", ph + "px");
    place(true);
  }
  function drawWords() {
    if (!strip) return;
    wordsBox.textContent = "";
    for (let i = 0; i < 3; i++) { const w = h("div", "nt-w"); w.textContent = words[i] || ""; w._w = words[i]; wordsBox.append(w); }
  }

  /* ---- bubbles */
  let pop = null, menu = null;
  const POP = c => (c !== c.toLowerCase() || !/[a-z]/i.test(c) ? 1.65 : 1.533), ALT = .879;    // how much bigger or smaller than on the key the letters are
  const tile = (w, hh, r) => `<i class="nt-ts" style="border-radius:${r * 1.12}px"></i><i class="nt-tf" style="-webkit-clip-path:path('${roundRect(w, hh, r)}');clip-path:path('${roundRect(w, hh, r)}')"></i>`;
  function bubble(k) {
    if (!o.preview || !k || !k.ch) { drop(); return; }
    drop();
    const w = 58, hh = snap(65.75), y = snap((strip ? 28 : 0) + k.px.y - 3 - 65.75), mid = k.px.x + k.px.w / 2, x = snap(clamp(mid - w / 2, 0, W - w));
    pop = h("div", "nt-pop" + (k.row || strip ? "" : " nt-high")); pop.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${hh}px`;
    pop.innerHTML = tile(w, hh, 14.5) + "<span></span>";
    const c = k.face.textContent || "~", low = /[a-z]/.test(c);
    cut(pop.lastChild, c, POP(c), c, low ? .17 : -.12, low ? 3.87 : 2.68); over.append(pop);
  }
  function drop() { if (pop) pop.remove(); pop = null; }
  function openMenu(k) {
    const m = layout === "abc" && MORE[k.ch]; if (!m) return null;
    drop();
    const rows = [[...m[0]]].concat(m[2] ? [[...m[2]]] : []), n = rows[0].length, pad = 10;
    const cell = Math.min(37.33, (W - 1.33 - 2 * pad) / n), w = cell * n + 2 * pad, side = Math.min(1.33, (W - w) / 2), hh = 67.67 * rows.length, mid = k.px.x + k.px.w / 2;
    let x = mid - pad - cell * (m[1] + .5);
    if (n > 9) x = mid < W / 2 ? W - side - w : side; else x = clamp(x, side, W - side - w);
    const y = (strip ? 28 : 0) + k.px.y - 3 - hh, e = h("div", "nt-menu" + (k.row || strip ? "" : " nt-high"));
    e.style.cssText = `left:${snap(x)}px;top:${snap(y)}px;width:${snap(w)}px;height:${snap(hh)}px`;
    e.innerHTML = tile(snap(w), snap(hh), 20);
    const cells = [];
    rows.forEach((r, ri) => r.forEach((c, i) => {
      const q = h("span", "nt-mc"), l = shift !== "off" ? up(c) : c, ty = hh - 67.67 * (ri + 1) + 10.2; cut(q, l, ALT, l, .27, 1.9);
      q.style.cssText = `left:${f2(pad + cell * i)}px;top:${f2(ty)}px;width:${f2(cell)}px`; e.append(q); cells.push({ el: q, x: x + pad + cell * i, ri, c: l });
    }));
    over.append(e);
    menu = { el: e, cells, cell, k, y, hh, rows: rows.length, at: -1 };
    pick(m[1]); return menu;
  }
  function pick(i) { if (!menu || menu.at === i) return; if (menu.at >= 0) menu.cells[menu.at].el.classList.remove("nt-hot"); menu.at = i; menu.cells[i].el.classList.add("nt-hot"); }
  function slide(px, py) {
    const n = menu.cells.filter(c => c.ri === 0).length, col = clamp(Math.floor((px - menu.cells[0].x) / menu.cell), 0, n - 1);
    const row = menu.rows > 1 && py < menu.y + menu.hh / 2 ? 1 : 0;
    pick(row * n + col);
  }
  function shut() { if (menu) menu.el.remove(); menu = null; }

  /* ---- fingers on the keyboard */
  const downs = new Map();
  function hit(x, y) {
    const { row: ROW, key: KEY } = tall(W);
    const r = Math.floor((y - (TOP - (ROW - KEY) / 2)) / ROW);
    if (r > 3) return null;
    const row = keys.filter(k => k.row === clamp(r, 0, 3)); let best = null, d = 1e9;
    row.forEach(k => { const q = x < k.x ? k.x - x : x > k.x + k.w ? x - k.x - k.w : 0; if (q < d) { d = q; best = k; } });
    return best;
  }
  const local = e => { const b = panel.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top - (strip ? 28 : 0)]; };
  const lit = (k, on) => k && k.el.classList.toggle("nt-dn", on);
  function wait(d) {
    clearTimeout(d.t);
    if (d.k && d.k.ch) d.t = setTimeout(() => { if (downs.has(d.id)) d.menu = openMenu(d.k); }, 480);
    if (d.k && d.k.id === "space") d.t = setTimeout(() => { if (downs.has(d.id) && !d.moved) { d.pad = true; lit(d.k, false); root.classList.add("nt-track"); d.px = d.x; d.py = d.y; } }, 480);
  }
  function finish(d) {
    clearTimeout(d.t); clearInterval(d.r); downs.delete(d.id); lit(d.k, false);
    if (d.pad) { root.classList.remove("nt-track"); return; }
    if (d.menu) { const c = menu && menu.cells[menu.at]; shut(); if (c) press(c.c.toLowerCase(), c.c); back(d); return; }
    drop();
    const k = d.k; if (!k) return;
    if (k.ch) { press(k.ch, k.now); back(d); } else if (k.id === "space") press("space", " "); else if (k.id === "return") press("return", "\n");
    else if (k.id === "emoji") say("key", { key: "emoji" });
  }
  // 123, slide to a character, let go: the letters come back, as on the phone
  const back = d => { if (d.from123 && layout !== "abc") setLayout("abc"); };
  let lastShift = -1e9;
  panel.addEventListener("pointerdown", e => {
    e.preventDefault(); if (e.button) return;
    const [x, y] = local(e);
    if (strip && y < TOP - 14) { const w = wordsBox.children[clamp(Math.floor(x / (W / 3)), 0, 2)]; if (w && w._w) { w.classList.add("nt-dn"); const off = () => { w.classList.remove("nt-dn"); choose(w._w); }; addEventListener("pointerup", off, { once: true }); } return; }
    if (y > TOP + tall(W).row * 4 - 5) { say("key", { key: x < W / 2 ? (o.keys === "globe" ? "globe" : "emoji") : "dictate" }); return; }
    // the second thumb is down before the first is up: the first key lands now
    [...downs.values()].forEach(d => { if (d.k && (d.k.ch || d.k.id === "space") && !d.pad && !d.menu) finish(d); });
    const k = hit(x, y), d = { id: e.pointerId, k, x, y, x0: x, y0: y };
    if (!k) return;
    try { panel.setPointerCapture(e.pointerId); } catch (_) {}
    downs.set(e.pointerId, d); say("down", { key: k.id });
    if (k.id === "shift") {
      const t = performance.now();
      if (shift === "lock") shift = "off"; else if (t - lastShift < 300) shift = "lock"; else shift = shift === "on" ? "off" : "on";
      lastShift = shift === "lock" ? -1e9 : t; downs.delete(e.pointerId); faces(); return;
    }
    if (k.id === "num" || k.id === "abc" || k.id === "sym") { d.from123 = k.id === "num" && layout === "abc"; setLayout(k.id === "num" ? "123" : k.id === "sym" ? "#+=" : "abc"); d.k = null; return; }
    lit(k, true);
    if (k.id === "delete") {
      press("delete", "");
      let n = 0; d.t = setTimeout(() => { d.r = setInterval(() => { n++; if (n > 20) { if (n % 3) return; const b = text.slice(0, caret), m = b.match(/\S+\s*$|\s+$/), c = m ? m[0].length : 1; for (let i = 1; i < c; i++) press("delete", ""); } press("delete", ""); }, 100); }, 500);
      return;
    }
    if (k.ch) bubble(k);
    wait(d);
  });
  panel.addEventListener("pointermove", e => {
    const d = downs.get(e.pointerId); if (!d) return;
    const [x, y] = local(e); d.x = x; d.y = y;
    if (Math.hypot(x - d.x0, y - d.y0) > 10) d.moved = true;
    if (d.pad) {
      // the space bar as a trackpad: the caret follows the finger
      const dx = x - d.px, dy = y - d.py;
      if (Math.abs(dx) >= 8) { const s = Math.trunc(dx / 8); caret = clamp(caret + s, 0, text.length); d.px += s * 8; place(); }
      if (Math.abs(dy) >= 22) { const b = bar.getBoundingClientRect(); const at = point(b.left + 1, b.top + b.height / 2 + Math.sign(dy) * b.height); if (at != null) { caret = at; place(); } d.py = y; }
      return;
    }
    if (d.menu) { slide(x, y + (strip ? 28 : 0)); return; }
    if (d.k && d.k.id === "delete") return;
    const k = hit(x, y);
    if (k && k !== d.k && (k.ch || (d.k && d.k.id === k.id))) { lit(d.k, false); d.k = k; lit(k, true); bubble(k); wait(d); }
    else if (k !== d.k && d.k && !d.k.ch) { lit(d.k, false); d.k = null; }
    else if (k !== d.k && d.k && y < -12) { lit(d.k, false); drop(); clearTimeout(d.t); d.k = null; }
  });
  const lift = e => { const d = downs.get(e.pointerId); if (d) finish(d); };
  panel.addEventListener("pointerup", lift);
  panel.addEventListener("pointercancel", e => { const d = downs.get(e.pointerId); if (!d) return; clearTimeout(d.t); clearInterval(d.r); downs.delete(d.id); lit(d.k, false); drop(); if (d.menu) shut(); root.classList.remove("nt-track"); });
  panel.addEventListener("touchstart", e => e.preventDefault(), { passive: false });
  panel.addEventListener("contextmenu", e => e.preventDefault());

  function choose(w) {
    say("suggestion", { word: w });
    if (o.takeWord === false) return;
    const b = text.slice(0, caret), n = (b.match(/\S+$/) || [""])[0].length, put = w.replace(/^[“"]|[”"]$/g, "") + " ";
    const at = caret - n; edit(at, caret, put); caret = at + put.length; changed();
  }

  /* ---- fingers on the note */
  function point(cx, cy) {
    // the caret layer is above the text but takes no touches, so the browser can find the place
    let n, off;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(cx, cy); if (p) { n = p.offsetNode; off = p.offset; } }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(cx, cy); if (r) { n = r.startContainer; off = r.startOffset; } }
    if (!n || !lines.contains(n)) return null;
    let p = n; while (p && p.parentNode !== lines) p = p.parentNode;
    if (!p) return null;
    if (n.nodeType !== 3) return p._at;
    let at = p._at; for (const s of p.children) { if (s.contains(n)) break; at += s.textContent.length; }
    return at + off;
  }
  let touch = null;
  scroll.addEventListener("pointerdown", e => {
    if (touch) { clearTimeout(touch.t); if (touch.held) say("release"); touch = null; return; }
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
    touch.t = setTimeout(() => { if (touch) { touch.held = true; say("press", { x: touch.x, y: touch.y }); } }, o.hold);
  });
  const lost = tap => e => {
    if (!touch || touch.id !== e.pointerId) return;
    clearTimeout(touch.t); const q = touch; touch = null;
    if (q.held) { say("release"); return; }
    if (!tap) return;
    // a tap puts the caret at the nearer end of the word, as iOS does, or at the end of the note
    let at = point(e.clientX, e.clientY); const last = lines.lastChild.getBoundingClientRect();
    if (at == null || e.clientY > last.bottom) at = text.length;
    else {
      const a = (text.slice(0, at).match(/[^\s]+$/) || [""])[0].length, b = (text.slice(at).match(/^[^\s]+/) || [""])[0].length;
      if (a && b) at = a < b ? at - a : at + b;
    }
    if (shownInstead == null) caret = at;
    if (editing) place(); else raise();
    autoShift();
  };
  scroll.addEventListener("pointerup", lost(true)); scroll.addEventListener("pointercancel", lost(false));
  scroll.addEventListener("pointermove", e => { if (touch && touch.id === e.pointerId && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 14) { clearTimeout(touch.t); if (touch.held) say("release"); touch = null; } });
  root.addEventListener("contextmenu", e => e.preventDefault());
  root.addEventListener("selectstart", e => e.preventDefault());

  /* ---- up and down */
  function raise(still) {
    if (editing || closed) return;
    editing = true; root.classList.toggle("nt-still", !!still); root.classList.add("nt-up"); autoShift(); place(); say("keyboard", { up: true });
    if (still) requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("nt-still")));
  }
  function lower() {
    if (!editing) return;
    [...downs.values()].forEach(d => { clearTimeout(d.t); clearInterval(d.r); lit(d.k, false); }); downs.clear(); drop(); shut();
    editing = false; if (layout !== "abc") setLayout("abc"); root.classList.remove("nt-up", "nt-track"); say("keyboard", { up: false });
  }
  bTick.addEventListener("click", () => { lower(); say("done", { text }); });
  bBack.addEventListener("click", () => say("back", { text }));
  bShare.addEventListener("click", () => say("share", { text }));
  bMore.addEventListener("click", () => say("more"));
  bPen.addEventListener("click", () => say("compose", { text }));
  tools.forEach((b, i) => b.addEventListener("click", () => { raise(); say("tool", { name: ["checklist", "attachment", "markup"][i] }); }));
  // a button swells under the finger and stays swollen while it is held
  [gBack, gMain, gTick, gTools, gPen].forEach(g => {
    g.addEventListener("pointerdown", e => { if (!e.target.closest("button:disabled")) g.classList.add("nt-dn"); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(n => g.addEventListener(n, () => g.classList.remove("nt-dn")));
  });
  // a hold on the back button or the pen, for whoever wants a way out nobody sees
  [[bBack, "back"], [bPen, "compose"], [bTick, "done"]].forEach(([b, name]) => {
    let t, held; const g = b.parentNode;
    g.addEventListener("pointerdown", () => { held = false; t = setTimeout(() => { held = true; say("hold", { button: name }); }, 600); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(n => g.addEventListener(n, () => clearTimeout(t)));
    b.addEventListener("click", e => { if (held) { held = false; e.stopImmediatePropagation(); } }, true);
  });

  const ro = new ResizeObserver(size); ro.observe(root);
  const setDate = s => { date.textContent = s || ""; root.classList.toggle("nt-dated", !!s); place(true); };

  const api = {
    root,
    get text() { return text; }, get caret() { return caret; }, get up() { return editing; },
    setText(s, at) { text = String(s); marks = []; shownInstead = null; caret = at == null ? text.length : clamp(at, 0, text.length); changed(true); },
    // put different text between two positions, keeping the caret and everything else in place
    replace(from, to, put, how = {}) { edit(from, to, String(put)); if (how.underline) marks.push({ from, to: from + String(put).length }); changed(true); },
    underline(from, to) { marks.push({ from, to }); draw(); },
    clearUnderlines() { marks = []; draw(); },
    // other text in the note's own hand until hide(), with the real text untouched
    show(s) { shownInstead = String(s); draw(); }, hide() { shownInstead = null; draw(); },
    setDate, setTheme(t) { theme = t; paint(); },
    suggest(list) { words = list || []; drawWords(); },
    raise() { raise(); }, lower, clear() { api.setText(""); },
    close() {
      if (closed) return; closed = true; lower(); ro.disconnect(); mq.removeEventListener("change", paint); root.remove();
      if (wasBar) document.documentElement.style.setProperty("--sbar", wasBar); else document.documentElement.style.removeProperty("--sbar");
      if (themeMeta) themeMeta.content = wasTheme;
      if (o.onClose) o.onClose();
    },
  };
  const fitT = settle(root, title, 700), fitB = settle(root, body, 400);
  root.style.setProperty("--tm", f2(fitT.move) + "px"); root.style.setProperty("--bm", f2(fitB.move) + "px");
  draw(); setDate(o.date); size(); autoShift();
  if (o.keyboard) raise(true);
  return api;
}
