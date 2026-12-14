(function bundle() {
  // r/lib/kit.js
  var clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  var lerp = (a, b, t) => a + (b - a) * t;
  var smooth = (t) => t * t * (3 - 2 * t);
  var TAU = Math.PI * 2;
  function rng(seed = 1) {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hash2(x, y, s) {
    let h = x * 374761393 + y * 668265263 + s * 2147483647 | 0;
    h = Math.imul(h ^ h >>> 13, 1274126177);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
  }
  function noise2(x, y, seed = 0) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, xf), lerp(c, d, xf), yf);
  }
  function fbm(x, y, octaves = 4, seed = 0) {
    let v = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      v += amp * noise2(x * f, y * f, seed + i * 17);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return v / norm;
  }
  var KEYS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  function palette(hexes) {
    const p = {};
    hexes.forEach((h, i) => p[KEYS[i]] = h);
    return p;
  }
  function gradient(stops, n = 10) {
    const toRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const rgb = stops.map(toRgb);
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) * (rgb.length - 1);
      const j = Math.min(rgb.length - 2, Math.floor(t)), f = t - j;
      const c = rgb[j].map((v, k) => Math.round(lerp(v, rgb[j + 1][k], f)));
      out.push("#" + c.map((v) => v.toString(16).padStart(2, "0")).join(""));
    }
    return out;
  }
  var Grid = class {
    constructor(cols, rows) {
      this.cols = cols;
      this.rows = rows;
      this.ch = new Array(cols * rows).fill(" ");
      this.co = new Array(cols * rows).fill(" ");
      this.z = new Float32Array(cols * rows);
    }
    clear(ch = " ", co = " ") {
      this.ch.fill(ch);
      this.co.fill(co);
      this.z.fill(-Infinity);
      return this;
    }
    inside(x, y) {
      return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
    }
    /** Put a character (and optional colour key) at integer x,y. */
    set(x, y, ch, co) {
      x = Math.floor(x);
      y = Math.floor(y);
      if (!this.inside(x, y)) return;
      const i = x + y * this.cols;
      this.ch[i] = ch;
      if (co !== void 0) this.co[i] = co;
    }
    /** Depth-tested put: only draws when z is nearer (larger) than what is there. */
    setZ(x, y, z, ch, co) {
      x = Math.floor(x);
      y = Math.floor(y);
      if (!this.inside(x, y)) return;
      const i = x + y * this.cols;
      if (z <= this.z[i]) return;
      this.z[i] = z;
      this.ch[i] = ch;
      if (co !== void 0) this.co[i] = co;
    }
    get(x, y) {
      return this.inside(x, y) ? this.ch[Math.floor(x) + Math.floor(y) * this.cols] : " ";
    }
    /** Write a string left to right. */
    text(x, y, s, co) {
      for (let i = 0; i < s.length; i++) this.set(x + i, y, s[i], co);
    }
    /** Write a multi-line block (lines split on \n). Spaces are transparent unless solid. */
    block(x, y, s, co, solid = false) {
      s.split("\n").forEach((line, r) => {
        for (let i = 0; i < line.length; i++) if (solid || line[i] !== " ") this.set(x + i, y + r, line[i], co);
      });
    }
    hline(x0, x1, y, ch = "─", co) {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, ch, co);
    }
    vline(x, y0, y1, ch = "│", co) {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.set(x, y, ch, co);
    }
    /** Box with light, heavy, double or round corners. */
    box(x, y, w, h, style = "light", co) {
      const S = {
        light: "┌┐└┘─│",
        heavy: "┏┓┗┛━┃",
        double: "╔╗╚╝═║",
        round: "╭╮╰╯─│",
        ascii: "++++-|"
      }[style] || style;
      this.hline(x + 1, x + w - 2, y, S[4], co);
      this.hline(x + 1, x + w - 2, y + h - 1, S[4], co);
      this.vline(x, y + 1, y + h - 2, S[5], co);
      this.vline(x + w - 1, y + 1, y + h - 2, S[5], co);
      this.set(x, y, S[0], co);
      this.set(x + w - 1, y, S[1], co);
      this.set(x, y + h - 1, S[2], co);
      this.set(x + w - 1, y + h - 1, S[3], co);
    }
    fill(x, y, w, h, ch = " ", co) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, ch, co);
    }
    /** Bresenham line. */
    line(x0, y0, x1, y1, ch = "*", co) {
      x0 = Math.round(x0);
      y0 = Math.round(y0);
      x1 = Math.round(x1);
      y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let e = dx + dy;
      for (let n = 0; n < 4e3; n++) {
        this.set(x0, y0, typeof ch === "function" ? ch(x0, y0) : ch, co);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * e;
        if (e2 >= dy) {
          e += dy;
          x0 += sx;
        }
        if (e2 <= dx) {
          e += dx;
          y0 += sy;
        }
      }
    }
    /** Ellipse outline, corrected for tall cells when aspect=0.5. */
    circle(cx, cy, r, ch = "o", co, aspect = 0.5) {
      const n = Math.max(12, Math.ceil(r * 8));
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        this.set(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * aspect), ch, co);
      }
    }
    /** Call fn(x, y, u, v) for every cell; u,v in 0..1. Write via the return value [ch, co]. */
    shade(fn) {
      for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
        const r = fn(x, y, x / (this.cols - 1), y / (this.rows - 1));
        if (r) this.set(x, y, r[0], r[1]);
      }
    }
    /** The frame a piece returns: plain text when no colours were used, else {text, color}. */
    frame() {
      const lines = [], cl = [];
      let colored = false;
      for (let y = 0; y < this.rows; y++) {
        lines.push(this.ch.slice(y * this.cols, (y + 1) * this.cols).join(""));
        const c = this.co.slice(y * this.cols, (y + 1) * this.cols).join("");
        if (!colored && c.trim()) colored = true;
        cl.push(c);
      }
      return colored ? { text: lines.join("\n"), color: cl.join("\n") } : lines.join("\n");
    }
  };

  // r/pieces/penguin-waddle-slide.js
  var P = [];
  var add = (c) => {
    const o = P.length;
    P.push(...c);
    return o;
  };
  var SKY = add(gradient(["#0e2a5a", "#22488e", "#3c6ab0", "#6a92cc", "#94b4dc"], 10));
  var BERG = add(gradient(["#7a9ccc", "#b4ccec", "#e4eefc", "#ffffff"], 6));
  var ICE = add(gradient(["#7a94c0", "#a4bcdc", "#cadcf0", "#eef4ff"], 8));
  var SEA = add(gradient(["#06203e", "#0c3460", "#164c84", "#2a6aa8"], 6));
  var FOAM = add(["#c4dcf4", "#ffffff"]);
  var PEN = add(["#0e1018", "#1e2230", "#343a4c", "#f4f6fa", "#c8ccd8", "#ff9a1a", "#ffd23a", "#ffffff"]);
  var meta = {
    slug: "penguin-waddle-slide",
    name: "Penguin Belly Slide",
    category: "animals",
    note: "A penguin waddles across the ice shelf past its friends, flops onto its belly and toboggans down the slope into the sea with a splash.",
    tags: ["penguin", "antarctic", "ice", "animals", "funny", "loader"],
    cols: 92,
    rows: 32,
    fps: 24,
    palette: palette(P)
  };
  var PER = 11;
  var groundY = (x) => x < 52 ? 23 : x < 76 ? 23 + smooth((x - 52) / 24) * 5 : 28;
  function create() {
    const { cols, rows } = meta;
    const g = new Grid(cols, rows);
    const ell = (cx, cy, rx, ry, fn) => {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) fn(x, y, dx, dy);
      }
    };
    const stand = (x, y, dir, tilt, step, flap, scale = 1, look = 0) => {
      const H = 8 * scale, W = 3.4 * scale;
      for (let j = 0; j < H; j++) {
        const yy = y - 1 - j;
        const u = j / H;
        const off = tilt * (j / H) * 2;
        const w = W * (u < 0.65 ? Math.sqrt(1 - ((u - 0.35) / 0.42) ** 2 * 0.7) : 0.62 + (0.75 - u) * 0.5);
        for (let i = Math.floor(-w); i <= Math.ceil(w); i++) {
          const xx = x + off + i;
          const front = i * dir > w * 0.05 - (u < 0.72 ? w * 0.55 : -1);
          const k = u > 0.72 ? i * dir > w * 0.25 ? 2 : 0 : front ? 3 : i * dir < -w * 0.6 ? 0 : 1;
          g.set(xx, yy, "█", KEYS[PEN + k]);
        }
      }
      const hy = y - 1 - H * 0.83, hx = x + tilt * 1.7;
      g.set(hx + dir * (W * 0.45 + look), hy, "●", KEYS[PEN + 7]);
      g.set(hx + dir * (W * 0.62 + 1 + look), hy + 0.6, dir > 0 ? "►" : "◄", KEYS[PEN + 5]);
      g.set(hx + dir * (W * 0.62 + look), hy + 0.6, "█", KEYS[PEN + 5]);
      g.set(hx + dir * W * 0.2, hy + 1.2, "▄", KEYS[PEN + 6]);
      const fx = x + tilt - dir * 0.5, fy = y - H * 0.55;
      g.line(fx, fy, fx - dir * (1 + flap * 1.5), fy + 2.5 - flap * 1.5, "█", KEYS[PEN + 1]);
      g.text(x - 1 + (step > 0 ? 1 : 0), y - 0.5, dir > 0 ? "▀▀▄" : "▄▀▀", KEYS[PEN + 5]);
    };
    const R = rng(3);
    const flakes = Array.from({ length: 50 }, () => [R() * cols, R() * rows, 0.6 + R()]);
    return (t) => {
      g.clear();
      const SEAY = 28;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) g.set(x, y, "█", KEYS[SKY + Math.min(9, Math.floor(y / SEAY * 10))]);
      for (let x = 0; x < cols; x++) {
        const wx = x + t * 0.6;
        const h = Math.max(0, fbm(wx * 0.04, 2, 3, 4) - 0.36) * 30;
        for (let y = Math.floor(SEAY - h); y < SEAY; y++) g.set(x, y, y < SEAY - h + 1.5 ? "█" : "▓", KEYS[BERG + Math.min(5, Math.floor(clamp(0.9 - (y - (SEAY - h)) * 0.06 + noise2(wx * 0.3, y * 0.3, 1) * 0.3) * 6))]);
      }
      for (let y = SEAY; y < rows; y++) for (let x = 0; x < cols; x++) {
        const wv = Math.sin(x * 0.35 - t * 2.5 + y * 0.8);
        g.set(x, y, wv > 0.7 ? "▀" : "█", KEYS[wv > 0.7 ? FOAM : SEA + 1 + Math.floor((wv + 1) * 1.4)]);
      }
      for (let x = 0; x < 80; x++) {
        const gy = groundY(x);
        for (let y = Math.floor(gy); y < rows; y++) {
          if (x >= 76 && y < SEAY) continue;
          const v = clamp(0.95 - (y - gy) * 0.07 - noise2(x * 0.2, y * 0.5, 2) * 0.25);
          const cliff = x > 74;
          g.set(x, y, cliff ? "▓" : "█", KEYS[ICE + (y < gy + 1 ? 7 : Math.min(7, Math.floor(v * 8)))]);
        }
      }
      stand(10, 23, 1, 0, 0, 0.1, 0.9, Math.sin(t * 0.7) > 0.3 ? -1 : 0);
      stand(19, 23.4, -1, 0, 0, 0.1 + Math.max(0, Math.sin(t * 2.2)) * 0.6, 0.8, 0);
      const p = (t % PER + PER) % PER;
      if (p < 6) {
        const x = 22 + p * 5;
        const ph = p * 7;
        stand(x, 23, 1, Math.sin(ph) * 0.5, Math.sin(ph), Math.abs(Math.sin(ph)) * 0.6);
      } else if (p < 6.6) {
        const u = (p - 6) / 0.6;
        const x = 52 + u * 3;
        ell(x, 21.5 + u * 0.8, 4 + u * 2, 3.5 - u * 1.2, (xx, yy, dx, dy) => g.set(xx, yy, "█", KEYS[PEN + (dy > 0.2 ? 3 : 0)]));
        g.set(x + 4 + u * 2, 21 + u, "►", KEYS[PEN + 5]);
      } else if (p < 8.8) {
        const u = (p - 6.6) / 2.2;
        const x = 55 + smooth(u) * 22 + u * 2;
        const y = groundY(x) - 1.2;
        const ang = (groundY(x + 1) - groundY(x - 1)) / 2;
        for (let k = -6; k <= 6; k++) for (let w = -1; w <= 0; w++) {
          const xx = x + k, yy = y + k * ang + w;
          g.set(xx, yy, "█", KEYS[PEN + (w === 0 ? 3 : k > 4 ? 0 : 1)]);
        }
        g.set(x + 6, y + 6 * ang - 1, "●", KEYS[PEN + 7]);
        g.set(x + 7, y + 7 * ang - 0.5, "►", KEYS[PEN + 5]);
        g.text(x - 8, y - 6 * ang, "▀▄", KEYS[PEN + 5]);
        g.line(x - 1, y - 1.5, x - 4, y - 2.6, "█", KEYS[PEN + 1]);
        for (let k = 1; k <= 6; k++) g.set(x - 6 - k * 1.5, groundY(x - 6 - k * 1.5) - 0.2 - k % 2, k < 3 ? "*" : "·", KEYS[FOAM + (k < 3 ? 1 : 0)]);
      } else {
        const u = (p - 8.8) / (PER - 8.8);
        const x = 80 + u * 6;
        if (u < 0.6) {
          for (let k = 0; k < 14; k++) {
            const a = k / 13 * Math.PI;
            const r = 2 + u * 14;
            g.set(x + Math.cos(a) * r, 28 - Math.sin(a) * r * 0.45 * (1 - u), u < 0.3 ? "█" : "▒", KEYS[FOAM + k % 2]);
          }
          g.text(x - 3, 28, "≈≈≈≈≈≈", KEYS[FOAM + 1]);
        } else {
          const hx = 82 + (u - 0.6) * 10;
          g.text(hx, 28.6, "▄█▄", KEYS[PEN]);
          g.set(hx + 2, 28.6, "●", KEYS[PEN + 7]);
          g.set(hx + 3, 29, "►", KEYS[PEN + 5]);
          g.text(hx - 2, 29.6, "≈≈≈≈≈≈", KEYS[FOAM]);
        }
      }
      for (const [fx, fy, sp] of flakes) {
        const y = (fy + t * sp * 1.8) % rows, x = (fx + Math.sin(t + fy) * 1.2 + cols) % cols;
        const i = Math.floor(x) + Math.floor(y) * cols;
        if (y < 21) g.co[i] = KEYS[FOAM + 1];
      }
      return g.frame();
    };
  }

  // r/runtime/glyphs.js
  var PACKED = "0L1@2C3D4E5E6H7?8J9H!9\":#I$G%F&H'5(<)<*@+<,7-7.5/<:8;:<===>=?=@NAFBKCADIEFFCGFHHIBJ@KHL?MMNNOHPEQJRISET@UFVDWLXEY@ZE[=\\<]>^:_7`2aDbGc=dGeCf@gIhDi>j@kDl=mFnAoBpGqFr;s@t?uAv?wDx@yCz?{@|=}@~:─7━=│=┃G┄6┅:┆;┇E┈5┉9┊:┋C┌:┍=┎@┏C┐:┑=┒@┓C└:┕=┖?┗A┘:┙=┚?┛A├@┝C┞E┟E┠J┡G┢H┣L┤@┥C┦E┧E┨J┩G┪H┫L┬>┭@┮@┯C┰C┱E┲E┳H┴=┵@┶@┷B┸A┹D┺D┻F┼C┽E┾E┿H╀H╁H╂M╃J╄J╅K╆K╇K╈M╉N╊N╋Q╌7╍<╎;╏D═?║I╒?╓B╔E╕?╖B╗E╘=╙@╚C╛=╜@╝C╞C╟K╠M╡C╢K╣M╤D╥D╦H╧C╨B╩F╪I╫N╬Q╭:╮:╯9╰9╱>╲>╳K╴4╵6╶4╷7╸7╹;╺7╻=╼:╽C╾:╿B▀V▁:▂C▃L▄V▅_▆h▇q█z▉s▊j▋`▌V▍M▎C▏9▐V░C▒[▓p▔:▕9▖C▗C▘C▙h▚V▛h▜h▝C▞V▟h·3•9●T○@◦5■\\□C▪C▫<◆H◇?▲H△?▼H▽@◀G▶G►@◄@≈=≡C°7✓8✗@♥N×=÷;±A→9←9↑9↓:↗:↘:↙:↖:";
  var COVER = { " ": 0 };
  for (let i = 0; i < PACKED.length; i += 2) COVER[PACKED[i]] = (PACKED.charCodeAt(i + 1) - 48) / 0.74;
  Object.assign(COVER, { "░": 25, "▒": 50, "▓": 75, "█": 100 });
  var cover = (ch) => {
    if (ch in COVER) return COVER[ch];
    const c = ch.codePointAt(0);
    if (c >= 10240 && c <= 10495) {
      let n = 0, b = c - 10240;
      while (b) {
        n += b & 1;
        b >>= 1;
      }
      return n * 7;
    }
    return 30;
  };
  var LOOKS = {
    original: { label: "Original", chars: null },
    dots: { label: "Halftone dots", chars: " ·•●" },
    ascii: { label: "ASCII", chars: " .,-~:;=!*#$@" },
    dense: { label: "Dense ASCII", chars: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" },
    numbers: { label: "Numbers", chars: " 1723456980" },
    binary: { label: "Binary", chars: " 01" },
    letters: { label: "Letters", chars: " ilcoeaxkdbAHMW" },
    blocks: { label: "Blocks", chars: " ░▒▓█" },
    squares: { label: "Squares", chars: " ·▪■" },
    lines: { label: "Lines", chars: " ╌─━═" },
    // On canvas: square pixels switched on and off by an 8x8 Bayer pattern. As text
    // (terminal, Copy as text): the same ordered dither in full blocks and spaces.
    dither: { label: "Dither", chars: " █", sample: "▚▞▚▞" }
  };
  var BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  var ditherCh = (d, x, y) => d > (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 ? "█" : " ";
  var rampCache = /* @__PURE__ */ new Map();
  function ramp(chars) {
    if (rampCache.has(chars)) return rampCache.get(chars);
    const uniq = [.../* @__PURE__ */ new Set([...chars])].filter((c) => c !== "\n" && c !== "	");
    const r = uniq.sort((a, b) => cover(a) - cover(b));
    if (r[0] !== " ") r.unshift(" ");
    rampCache.set(chars, r);
    return r;
  }
  var lumCache = /* @__PURE__ */ new Map();
  var lum = (hex) => {
    if (!hex) return 0.88;
    if (lumCache.has(hex)) return lumCache.get(hex);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lumCache.set(hex, L);
    return L;
  };
  var liftCache = /* @__PURE__ */ new Map();
  function lift(palette2) {
    if (!palette2) return palette2;
    if (liftCache.has(palette2)) return liftCache.get(palette2);
    const out = {};
    for (const [k, hex] of Object.entries(palette2)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
      let h = 0;
      if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      const L = Math.max(l, 0.2 + 0.5 * Math.sqrt(l)), C = (1 - Math.abs(2 * L - 1)) * sat, X = C * (1 - Math.abs(h % 2 - 1)), m = L - C / 2;
      const [R, G, B] = h < 1 ? [C, X, 0] : h < 2 ? [X, C, 0] : h < 3 ? [0, C, X] : h < 4 ? [0, X, C] : h < 5 ? [X, 0, C] : [C, 0, X];
      out[k] = "#" + [R, G, B].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
    }
    liftCache.set(palette2, out);
    return out;
  }
  var isShade = (c) => c >= 9600 && c <= 9631;
  var RAMP_PUNCT = new Set(".,:;-~=+*!#%@$&");
  function rampShaded(T) {
    let ink = 0, ramp2 = 0, alnum = 0;
    for (const row of T) for (const ch of row) {
      if (ch === " ") continue;
      ink++;
      if (RAMP_PUNCT.has(ch)) ramp2++;
      else {
        const c = ch.charCodeAt(0);
        if (c >= 48 && c <= 57 || c >= 65 && c <= 90 || c >= 97 && c <= 122) alnum++;
      }
    }
    return ink > 0 && ramp2 >= ink * 0.5 && alnum < ink * 0.05;
  }
  function shadeTester(T) {
    const rs = rampShaded(T);
    return (ch) => isShade(ch.codePointAt(0)) || rs && RAMP_PUNCT.has(ch);
  }
  function densityGrid(frame, palette2, opts = {}) {
    const str = typeof frame === "string";
    const T = (str ? frame : frame.text).split("\n").map((r) => [...r]);
    const C = str ? null : frame.color.split("\n").map((r) => [...r]);
    const shade = opts.all ? null : shadeTester(T);
    const D = T.map((row, y) => row.map((ch, x) => {
      if (ch === " " || !opts.all && !shade(ch)) return -1;
      const k = C && C[y][x];
      return cover(ch) / 100 * lum(k && k !== " " && palette2 ? palette2[k] : null);
    }));
    let max = 0, min = Infinity;
    for (const row of D) for (const d of row) {
      if (d > max) max = d;
      if (d >= 4e-3 && d < min) min = d;
    }
    const span = max - min > 0.05 ? max - min : max, lo = max - min > 0.05 ? min : 0, gamma = opts.gamma ?? 0.35;
    for (const row of D) for (let x = 0; x < row.length; x++) {
      const d = row[x];
      if (d < 0) continue;
      row[x] = d < 4e-3 || !span ? 0 : Math.max(1e-4, Math.pow(Math.max(0, d - lo) / span, gamma));
    }
    return { T, C, D, w: T[0] ? T[0].length : 0, h: T.length };
  }
  function restyle(frame, palette2, opts = {}) {
    const chars = opts.chars || (LOOKS[opts.look] || LOOKS.original).chars;
    const str = typeof frame === "string";
    if (!chars) return opts.mono && !str ? frame.text : frame;
    const R = ramp(chars), n = R.length - 1;
    if (opts.look === "dither" && !opts.chars) opts = { ...opts, all: true };
    if (opts.merge > 1 && !str) return restyleMerged(frame, palette2, opts, R, opts.merge);
    const { T, D } = densityGrid(frame, palette2, opts);
    const dither = opts.look === "dither" && !opts.chars;
    const out = T.map((row, y) => row.map((ch, x) => {
      const d = D[y][x];
      return d < 0 ? ch : d === 0 ? " " : dither ? ditherCh(d, x, y) : R[1 + Math.min(n - 1, Math.floor(d * n))];
    }).join("")).join("\n");
    return str || opts.mono ? out : { text: out, color: frame.color, palette: opts.lift === false ? palette2 : lift(palette2) };
  }
  function restyleMerged(frame, palette2, opts, R, k) {
    const n = R.length - 1, { T, C, D, w, h } = densityGrid(frame, palette2, opts);
    const W = Math.ceil(w / k), H = Math.ceil(h / k), text = [], color = [];
    for (let by = 0; by < H; by++) {
      let tr = "", cr = "";
      for (let bx = 0; bx < W; bx++) {
        let sum = 0, cnt = 0, best = -1, key = " ", keep = null;
        for (let y = by * k; y < Math.min(h, by * k + k); y++) for (let x = bx * k; x < Math.min(w, bx * k + k); x++) {
          const d2 = D[y][x];
          if (d2 < 0) {
            if (T[y][x] !== " " && keep === null) keep = [T[y][x], C ? C[y][x] : " "];
            continue;
          }
          sum += d2;
          cnt++;
          if (d2 > best) {
            best = d2;
            key = C ? C[y][x] : " ";
          }
        }
        if (!cnt && keep) {
          tr += keep[0];
          cr += keep[1];
          continue;
        }
        const d = cnt ? sum / cnt : 0;
        tr += d === 0 ? " " : opts.look === "dither" && !opts.chars ? ditherCh(d, bx, by) : R[1 + Math.min(n - 1, Math.floor(d * n))];
        cr += key;
      }
      text.push(tr);
      color.push(cr);
    }
    const out = text.join("\n");
    return opts.mono ? out : { text: out, color: color.join("\n"), palette: opts.lift === false ? palette2 : lift(palette2) };
  }

  // r/runtime/canvas.js
  var FONT = 'Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';
  var CELL_W = 0.602;
  var cellAspect = (meta2) => meta2 && meta2.cell === "square" ? 1 : 1 / CELL_W;
  var SHAPE_LOOKS = { dots: "circle", squares: "square", dither: "dither" };
  function renderMode(meta2, look = {}) {
    if (look.chars) return "text";
    const k = !look.look || look.look === "original" ? meta2 && meta2.look || "original" : look.look;
    return SHAPE_LOOKS[k] || "text";
  }
  var hexCache = /* @__PURE__ */ new Map();
  function toHex(c) {
    if (!c || c[0] === "#" && c.length === 7) return c;
    let h = hexCache.get(c);
    if (h) return h;
    if (c[0] === "#" && c.length === 4) h = "#" + [1, 2, 3].map((i) => c[i] + c[i]).join("");
    else {
      const m = c.match(/\d+(\.\d+)?/g);
      h = m && m.length >= 3 ? "#" + m.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(+v))).toString(16).padStart(2, "0")).join("") : "#e4e4e7";
    }
    hexCache.set(c, h);
    return h;
  }
  function paint(ctx, frame, palette2, opts) {
    if (opts.ink && !(opts.ink[0] === "#" && opts.ink.length === 7)) opts = { ...opts, ink: toHex(opts.ink) };
    const { x = 0, y = 0, cw, ch, ink = "#e4e4e7", mode = "text", size = 0.85, steps = 3 } = opts;
    if (frame.palette) palette2 = frame.palette;
    if (mode === "text") return paintText(ctx, frame, palette2, x, y, cw, ch, ink, opts.atlas, opts.dpr);
    if (mode === "dither") return cw === ch ? paintTone(ctx, frame, palette2, { ...opts, dither: true }) : paintDitherImage(ctx, frame, palette2, opts);
    if (!opts.invert && mode === "circle") return paintTone(ctx, frame, palette2, opts);
    const { T, C, D } = densityGrid(frame, palette2, { ...opts, gamma: (opts.gamma ?? 0.75) * (opts.dotCurve ?? 1.9) });
    const minDot = opts.dotMin ?? 0.22;
    const inv = !!opts.invert, pal = opts.mono ? null : inv || opts.lift === false ? palette2 : lift(palette2);
    const sub = Math.max(1, Math.round(ch / cw)), sh = ch / sub;
    const unit = Math.min(cw, sh), paths = /* @__PURE__ */ new Map();
    const pathFor = (k) => {
      const col = k && k !== " " && pal && pal[k] || ink;
      let p = paths.get(col);
      if (!p) {
        p = new Path2D();
        paths.set(col, p);
      }
      return p;
    };
    const text = [];
    for (let r = 0; r < T.length; r++) {
      const row = T[r], dr = D[r];
      for (let c = 0; c < row.length; c++) {
        const d = dr[c];
        if (d < 0) {
          if (row[c] !== " ") text.push([r, c]);
          continue;
        }
        if (d === 0 && !inv) continue;
        const p = pathFor(C && C[r][c]);
        const v0 = inv ? 1 - d : d, v = steps ? Math.ceil(v0 * steps) / steps : v0;
        if (inv && v0 < 0.06) continue;
        const half = 0.5 * unit * size * (minDot + (1 - minDot) * v);
        if (half < 0.15) continue;
        for (let s = 0; s < sub; s++) {
          const cx = x + (c + 0.5) * cw, cy = y + r * ch + (s + 0.5) * sh;
          if (mode === "circle") {
            p.moveTo(cx + half, cy);
            p.arc(cx, cy, half, 0, Math.PI * 2);
          } else p.rect(cx - half, cy - half, half * 2, half * 2);
        }
      }
    }
    if (opts.backing && !inv) {
      ctx.globalAlpha = opts.backing;
      for (let r = 0; r < T.length; r++) for (let c = 0; c < T[r].length; c++) {
        if (D[r][c] <= 0) continue;
        const k = C && C[r][c];
        ctx.fillStyle = k && k !== " " && pal && pal[k] || ink;
        ctx.fillRect(x + c * cw, y + r * ch, cw + 0.5, ch + 0.5);
      }
      ctx.globalAlpha = 1;
    }
    for (const [col, p] of paths) {
      ctx.fillStyle = opts.boost ? boostHex(col, opts.boost) : col;
      ctx.fill(p);
    }
    if (text.length) {
      ctx.font = `${cw / CELL_W}px ${FONT}`;
      ctx.textBaseline = "middle";
      for (const [r, c] of text) {
        const k = C && C[r][c];
        ctx.fillStyle = !opts.mono && k && k !== " " && palette2 && palette2[k] || ink;
        ctx.fillText(T[r][c], x + c * cw, y + (r + 0.5) * ch);
      }
    }
  }
  var GlyphAtlas = class {
    constructor() {
      this.key = "";
      this.map = /* @__PURE__ */ new Map();
    }
    reset(cw, ch, dpr) {
      this.tw = Math.max(1, Math.ceil(cw * dpr));
      this.th = Math.max(1, Math.ceil(ch * dpr));
      this.cols = Math.max(1, Math.floor(2048 / this.tw));
      this.n = 0;
      this.map.clear();
      this.canvas = document.createElement("canvas");
      this.canvas.width = this.cols * this.tw;
      this.canvas.height = this.th * 8;
      this.ctx = this.canvas.getContext("2d");
      this.font = `${cw / CELL_W * dpr}px ${FONT}`;
    }
    tile(g, col) {
      const k = g + col;
      let t = this.map.get(k);
      if (t) return t;
      const i = this.n++, sx = i % this.cols * this.tw, sy = Math.floor(i / this.cols) * this.th;
      if (sy + this.th > this.canvas.height) {
        const old = this.canvas;
        this.canvas = document.createElement("canvas");
        this.canvas.width = old.width;
        this.canvas.height = old.height * 2;
        this.ctx = this.canvas.getContext("2d");
        this.ctx.drawImage(old, 0, 0);
      }
      const c = this.ctx;
      c.save();
      c.beginPath();
      c.rect(sx, sy, this.tw, this.th);
      c.clip();
      c.font = this.font;
      c.textBaseline = "middle";
      c.fillStyle = col;
      c.fillText(g, sx, sy + this.th / 2);
      c.restore();
      t = [sx, sy];
      this.map.set(k, t);
      return t;
    }
  };
  var LV = { "▁": 0.135, "▂": 0.257, "▃": 0.378, "▄": 0.51, "▅": 0.635, "▆": 0.757, "▇": 0.878, "█": 1 };
  var brightCache = /* @__PURE__ */ new Map();
  function brighten(h, k) {
    const key = h + k;
    let o = brightCache.get(key);
    if (o) return o;
    const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), mx = Math.max(...v, 1);
    const f = 255 / mx * k + (1 - k);
    o = "#" + v.map((c) => Math.round(Math.min(255, c * f)).toString(16).padStart(2, "0")).join("");
    brightCache.set(key, o);
    return o;
  }
  function paintTone(ctx, frame, palette2, opts) {
    const { x = 0, y = 0, cw, ch, tone = {} } = opts, size = (opts.size ?? 0.51) / 0.85;
    const density = Math.max(0.3, opts.density ?? 1.31);
    const dpr = opts.dpr || 1;
    const lo = tone.lo ?? 0.04, hi = tone.hi ?? 0.985, g = (tone.curve ?? 1.1) * Math.max(1, (opts.gamma ?? 0.35) / 0.35), sat = tone.sat ?? 0.85;
    const T = (typeof frame === "string" ? frame : frame.text).split("\n").map((r) => [...r]);
    const C = typeof frame === "string" || !frame.color ? null : frame.color.split("\n").map((r) => [...r]);
    const rows = T.length, cols = T[0] ? T[0].length : 0;
    const lum2 = /* @__PURE__ */ new Map();
    const L = (h) => {
      if (!h) return 0.88;
      let v = lum2.get(h);
      if (v === void 0) {
        const [r, gg, b2] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
        v = 0.2126 * r + 0.7152 * gg + 0.0722 * b2;
        lum2.set(h, v);
      }
      return v;
    };
    const vals = new Float32Array(rows * cols), keys = new Array(rows * cols), text = [];
    const pictureLike = opts.all || cw === ch, shade = pictureLike ? null : shadeTester(T);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const gch = T[r][c], k = C && C[r][c], hx = k && k !== " " && palette2 ? palette2[k] : null, i = r * cols + c;
      if (gch === " ") {
        vals[i] = -1;
        continue;
      }
      if (!pictureLike && !shade(gch)) {
        vals[i] = -1;
        text.push([r, c, gch, hx]);
        continue;
      }
      vals[i] = (LV[gch] ?? cover(gch) / 100) * L(hx);
      keys[i] = hx || opts.ink;
    }
    let vmax = 0, n = 0;
    for (let i = 0; i < vals.length; i++) if (vals[i] > vmax) vmax = vals[i];
    const HB = 512, hist = new Uint32Array(HB);
    for (let i = 0; i < vals.length; i++) if (vals[i] >= 0) {
      hist[Math.min(HB - 1, Math.floor(vals[i] / (vmax || 1) * HB))]++;
      n++;
    }
    const P2 = (q) => {
      let acc = 0;
      const want = q * n;
      for (let k = 0; k < HB; k++) {
        acc += hist[k];
        if (acc >= want) return (k + 0.5) / HB * vmax;
      }
      return vmax;
    };
    const a = P2(lo), b = Math.max(P2(hi), a + 1e-4);
    const SIZES = tone.sizes || [0.2, 0.5, 0.85, 1.32];
    const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const step = Math.min(cw, ch) / density, unit = Math.min(cw, ch);
    const W = cols * cw, H = rows * ch, gx = Math.max(1, Math.round(W / step)), gy = Math.max(1, Math.round(H / step));
    const sx = W / gx, sy = H / gy, layers = SIZES.map(() => /* @__PURE__ */ new Map());
    const maxRadDev = 0.5 * unit * size * SIZES[SIZES.length - 1] * dpr;
    const stamp = maxRadDev <= 6 && typeof ImageData !== "undefined" && !opts.noStamp;
    const dots = stamp ? SIZES.map(() => []) : null;
    const pix = opts.dither ? [] : null;
    const sample = (fx, fy) => {
      const c0 = Math.min(cols - 1, Math.max(0, Math.floor(fx))), r0 = Math.min(rows - 1, Math.max(0, Math.floor(fy)));
      const c1 = Math.min(cols - 1, c0 + 1), r1 = Math.min(rows - 1, r0 + 1), tx = Math.min(1, Math.max(0, fx - c0)), ty = Math.min(1, Math.max(0, fy - r0));
      const v = (i) => vals[i] < 0 ? 0 : vals[i];
      const val = v(r0 * cols + c0) * (1 - tx) * (1 - ty) + v(r0 * cols + c1) * tx * (1 - ty) + v(r1 * cols + c0) * (1 - tx) * ty + v(r1 * cols + c1) * tx * ty;
      const ni = Math.min(rows - 1, Math.round(fy)) * cols + Math.min(cols - 1, Math.round(fx));
      return [val, keys[ni] || keys[r0 * cols + c0], vals[ni] < 0 && vals[r0 * cols + c0] < 0];
    };
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      const px = (i + 0.5) * sx, py = (j + 0.5) * sy;
      const [v, hx, empty] = density === 1 && cw === ch ? [vals[j * cols + i], keys[j * cols + i], vals[j * cols + i] < 0] : sample(px / cw - 0.5, py / ch - 0.5);
      if (empty || !hx) continue;
      const t = Math.pow(Math.min(1, Math.max(0, (v - a) / (b - a))), g);
      if (pix) {
        if (t > (B8[(j & 7) * 8 + (i & 7)] + 0.5) / 64) pix.push(i, j, opts.mono ? opts.ink : brighten(hx, sat));
        continue;
      }
      let lvl = Math.floor(t * SIZES.length - 0.5);
      const frac = t * SIZES.length - 0.5 - lvl;
      if (frac > (B4[(j & 3) * 4 + (i & 3)] + 0.5) / 16) lvl++;
      if (lvl < 0) continue;
      lvl = Math.min(SIZES.length - 1, lvl);
      const rad = 0.5 * unit * size * SIZES[lvl];
      if (rad < 0.3) continue;
      const fill = opts.mono ? opts.ink : brighten(hx, sat);
      if (stamp) {
        dots[lvl].push((x + px) * dpr, (y + py) * dpr, rad * dpr, fill);
        continue;
      }
      const m = layers[lvl];
      let p = m.get(fill);
      if (!p) m.set(fill, p = new Path2D());
      p.moveTo(x + px + rad, y + py);
      p.arc(x + px, y + py, rad, 0, Math.PI * 2);
    }
    if (pix) stampPixels(ctx, pix, x, y, sx, sy, dpr, opts.over);
    else if (stamp) stampDots(ctx, dots, opts.over);
    else for (const m of layers) for (const [fill, p] of m) {
      ctx.fillStyle = fill;
      ctx.fill(p);
    }
    if (text.length) {
      ctx.font = `${cw / CELL_W}px ${FONT}`;
      ctx.textBaseline = "middle";
      for (const [r, c, gch, hx] of text) {
        ctx.fillStyle = !opts.mono && hx || opts.ink;
        ctx.fillText(gch, x + c * cw, y + (r + 0.5) * ch);
      }
    }
  }
  var B8 = [
    0,
    32,
    8,
    40,
    2,
    34,
    10,
    42,
    48,
    16,
    56,
    24,
    50,
    18,
    58,
    26,
    12,
    44,
    4,
    36,
    14,
    46,
    6,
    38,
    60,
    28,
    52,
    20,
    62,
    30,
    54,
    22,
    3,
    35,
    11,
    43,
    1,
    33,
    9,
    41,
    51,
    19,
    59,
    27,
    49,
    17,
    57,
    25,
    15,
    47,
    7,
    39,
    13,
    45,
    5,
    37,
    63,
    31,
    55,
    23,
    61,
    29,
    53,
    21
  ];
  function pixelBuffer(ctx, over) {
    const cv = ctx.canvas, W = cv.width, H = cv.height;
    if (over) return ctx.getImageData(0, 0, W, H);
    let img = cv._apImg;
    if (!img || img.width !== W || img.height !== H) img = cv._apImg = new ImageData(W, H);
    img.data.fill(0);
    return img;
  }
  var LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  var PACKED2 = /* @__PURE__ */ new Map();
  var pack = (r, g, b) => (LE ? 255 << 24 | b << 16 | g << 8 | r : r << 24 | g << 16 | b << 8 | 255) >>> 0;
  function stampPixels(ctx, pix, x, y, sx, sy, dpr, over) {
    const cv = ctx.canvas, W = cv.width, H = cv.height;
    const img = pixelBuffer(ctx, over), d32 = new Uint32Array(img.data.buffer);
    for (let k = 0; k < pix.length; k += 3) {
      const i = pix[k], j = pix[k + 1], hex = pix[k + 2];
      let c = PACKED2.get(hex);
      if (c === void 0) {
        const [r, g, b] = [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));
        c = pack(r, g, b);
        PACKED2.set(hex, c);
      }
      const x0 = Math.max(0, Math.round((x + i * sx) * dpr)), x1 = Math.min(W, Math.round((x + (i + 1) * sx) * dpr));
      const y0 = Math.max(0, Math.round((y + j * sy) * dpr)), y1 = Math.min(H, Math.round((y + (j + 1) * sy) * dpr));
      for (let yy = y0; yy < y1; yy++) d32.fill(c, yy * W + x0, yy * W + x1);
    }
    ctx.putImageData(img, 0, 0);
  }
  function paintDitherImage(ctx, frame, palette2, opts) {
    const { x = 0, y = 0, cw, ch, ink = "#e4e4e7", dpr = 1, density = 1.31 } = opts, sat = (opts.tone && opts.tone.sat) ?? 0.85;
    const T = (typeof frame === "string" ? frame : frame.text).split("\n");
    const cols = T[0] ? [...T[0]].length : 0, rows = T.length;
    const px = Math.max(1 / dpr, Math.min(cw, ch) / (2.6 * Math.max(0.3, density)));
    const kc = Math.max(1, (opts.gamma ?? 0.35) / 0.35);
    const gw = Math.max(1, Math.ceil(cols * cw / px)), gh = Math.max(1, Math.ceil(rows * ch / px));
    const cv = ctx.canvas;
    let off = cv._apDither;
    if (!off) off = cv._apDither = document.createElement("canvas");
    if (off.width !== gw || off.height !== gh) {
      off.width = gw;
      off.height = gh;
    }
    const o = off.getContext("2d", { willReadFrequently: true });
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, gw, gh);
    o.setTransform(1 / px, 0, 0, 1 / px, 0, 0);
    const atlas = opts.atlas || (cv._apDitherAtlas ||= new GlyphAtlas());
    paintText(o, frame, opts.mono ? null : palette2, 0, 0, cw, ch, ink, atlas, dpr);
    const src = o.getImageData(0, 0, gw, gh).data;
    const img = pixelBuffer(ctx, opts.over), d32 = new Uint32Array(img.data.buffer), W = cv.width, H = cv.height;
    for (let j = 0; j < gh; j++) {
      const y0 = Math.max(0, Math.round((y + j * px) * dpr)), y1 = Math.min(H, Math.round((y + (j + 1) * px) * dpr));
      if (y1 <= y0) continue;
      for (let i = 0; i < gw; i++) {
        const q = (j * gw + i) * 4, a = src[q + 3];
        if (a < 6 || Math.pow(a / 255, kc) <= (B8[(j & 7) * 8 + (i & 7)] + 0.5) / 64) continue;
        const r = src[q], g = src[q + 1], b = src[q + 2], mx = Math.max(r, g, b, 1), f = 255 / mx * sat + (1 - sat);
        const c = pack(Math.min(255, Math.round(r * f)), Math.min(255, Math.round(g * f)), Math.min(255, Math.round(b * f)));
        const x0 = Math.max(0, Math.round((x + i * px) * dpr)), x1 = Math.min(W, Math.round((x + (i + 1) * px) * dpr));
        for (let yy = y0; yy < y1; yy++) d32.fill(c, yy * W + x0, yy * W + x1);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  var MASKS = /* @__PURE__ */ new Map();
  var RGB = /* @__PURE__ */ new Map();
  function maskFor(r, fx, fy) {
    const q = Math.round(r * 4) / 4, ox = Math.round(fx * 4) / 4, oy = Math.round(fy * 4) / 4, key = q * 100 + ox * 10 + oy;
    let m = MASKS.get(key);
    if (m) return m;
    const R = Math.ceil(q + 1), n = R * 2 + 1, a = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let c = 0;
      for (let sj = 0; sj < 4; sj++) for (let si = 0; si < 4; si++) {
        const dx = i - R + (si + 0.5) / 4 - ox, dy = j - R + (sj + 0.5) / 4 - oy;
        if (dx * dx + dy * dy <= q * q) c++;
      }
      a[j * n + i] = c / 16;
    }
    m = { R, n, a };
    MASKS.set(key, m);
    return m;
  }
  var rgbOf = (h) => {
    let v = RGB.get(h);
    if (!v) {
      v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      RGB.set(h, v);
    }
    return v;
  };
  function stampDots(ctx, layers, over) {
    const cv = ctx.canvas, W = cv.width, H = cv.height;
    const img = pixelBuffer(ctx, over), d = img.data;
    for (const L of layers) for (let k = 0; k < L.length; k += 4) {
      const cx = L[k], cy = L[k + 1], bx = Math.floor(cx), by = Math.floor(cy);
      const m = maskFor(L[k + 2], cx - bx - 0.5, cy - by - 0.5), [r, g, b] = rgbOf(L[k + 3]);
      const x0 = bx - m.R, y0 = by - m.R;
      for (let j = 0; j < m.n; j++) {
        const yy = y0 + j;
        if (yy < 0 || yy >= H) continue;
        for (let i = 0; i < m.n; i++) {
          const xx = x0 + i;
          if (xx < 0 || xx >= W) continue;
          const cov = m.a[j * m.n + i];
          if (cov <= 0) continue;
          const o = (yy * W + xx) * 4, A = d[o + 3] / 255, na = cov + A * (1 - cov);
          d[o] = (r * cov + d[o] * A * (1 - cov)) / na;
          d[o + 1] = (g * cov + d[o + 1] * A * (1 - cov)) / na;
          d[o + 2] = (b * cov + d[o + 2] * A * (1 - cov)) / na;
          d[o + 3] = na * 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  function paintText(ctx, frame, palette2, x, y, cw, ch, ink, atlas, dpr = 1) {
    const T = (typeof frame === "string" ? frame : frame.text).split("\n");
    const C = typeof frame === "string" ? null : frame.color.split("\n");
    if (atlas) {
      const key = cw + "x" + ch + "@" + dpr;
      if (atlas.key !== key) {
        atlas.reset(cw, ch, dpr);
        atlas.key = key;
      }
      const blocks = /* @__PURE__ */ new Map();
      for (let r = 0; r < T.length; r++) {
        const row = T[r], col = C ? C[r] : null;
        let ci = 0;
        for (const g of row) {
          const k = col && col[ci], c = ci++;
          if (g === " ") continue;
          const fill = k && k !== " " && palette2 && palette2[k] || ink;
          if (g === "█") {
            let p = blocks.get(fill);
            if (!p) blocks.set(fill, p = new Path2D());
            p.rect(x + c * cw, y + r * ch, cw + 0.5, ch + 0.5);
            continue;
          }
          const [sx, sy] = atlas.tile(g, fill);
          ctx.drawImage(atlas.canvas, sx, sy, atlas.tw, atlas.th, x + c * cw, y + r * ch, cw, ch);
        }
      }
      for (const [fill, p] of blocks) {
        ctx.fillStyle = fill;
        ctx.fill(p);
      }
      return;
    }
    ctx.font = `${cw / CELL_W}px ${FONT}`;
    ctx.textBaseline = "middle";
    for (let r = 0; r < T.length; r++) {
      const row = [...T[r]], col = C ? [...C[r]] : null;
      for (let c = 0; c < row.length; c++) {
        const g = row[c];
        if (g === " ") continue;
        const k = col && col[c];
        ctx.fillStyle = k && k !== " " && palette2 && palette2[k] || ink;
        if (g === "█") {
          ctx.fillRect(x + c * cw, y + r * ch, Math.ceil(cw), Math.ceil(ch));
          continue;
        }
        ctx.fillText(g, x + c * cw, y + (r + 0.5) * ch);
      }
    }
  }
  function frameFor(frame, palette2, meta2, look = {}) {
    const mode = renderMode(meta2, look);
    if (mode !== "text") return { frame, mode };
    const restyled = look.chars || look.look && look.look !== "original";
    return { frame: restyled ? restyle(frame, palette2, look) : look.mono && typeof frame !== "string" ? frame.text : frame, mode };
  }
  function renderTo(canvas2, frame, palette2, { width, height, bg = "#09090b", ink = "#e4e4e7", fit = "contain", margin = 0.08, meta: meta2, look = {} }) {
    canvas2.width = width;
    canvas2.height = height;
    const ctx = canvas2.getContext("2d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    const T = (typeof frame === "string" ? frame : frame.text).split("\n");
    const cols = [...T[0]].length, rows = T.length, aspect = cellAspect(meta2);
    const m = fit === "cover" ? 1 : 1 - margin * 2;
    const sx = width * m / cols, sy = height * m / (rows * aspect);
    const cw = fit === "cover" ? Math.max(sx, sy) : Math.min(sx, sy), ch = cw * aspect;
    if (meta2 && meta2.cell === "square" && look.lift === void 0) look = { ...look, lift: false };
    if (meta2 && meta2.dots) look = { ...meta2.dots, ...look };
    const { frame: f, mode } = frameFor(frame, palette2, meta2, look);
    const light = /^#?[0-9a-f]{6}$/i.test(bg.replace("#", "")) && lumHex(bg) > 0.6;
    paint(ctx, f, palette2, { ...look, invert: look.invert ?? light, x: (width - cols * cw) / 2, y: (height - rows * ch) / 2, cw, ch, ink, mode, over: true });
    return canvas2;
  }
  var boostCache = /* @__PURE__ */ new Map();
  function boostHex(h, f) {
    const key = h + f;
    if (boostCache.has(key)) return boostCache.get(key);
    const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), mx = Math.max(...v, 1);
    const k = Math.min(f, 255 / mx), out = "#" + v.map((c) => Math.round(c * k).toString(16).padStart(2, "0")).join("");
    boostCache.set(key, out);
    return out;
  }
  function lumHex(h) {
    h = h.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // entry.js
  function run(canvas, dpr, animate, paused) {
    const WIDTH = 340;
    const HEIGHT = Math.round(WIDTH * meta.rows * cellAspect(meta) / meta.cols);
    const draw = create();
    const show = (t) => renderTo(canvas, draw(t), meta.palette, {
      width: WIDTH * dpr,
      height: HEIGHT * dpr,
      bg: "#09090b",
      margin: 0,
      meta,
      look: { look: "dots" }
    });
    show(2);
    if (!animate) return;
    let last = 0;
    const loop = (now) => {
      if (!paused() && now - last >= 1e3 / meta.fps) {
        last = now;
        show(now / 1e3);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  let visible = true;
  if (typeof document === "undefined") {
    // Inside the worker: the first message hands over the canvas, later ones say if it is on screen.
    onmessage = ({ data }) => {
      if (data.canvas) run(data.canvas, data.dpr, data.animate, () => !visible);
      else visible = data.visible;
    };
    return;
  }

  const canvas = document.querySelector(".hero-penguin");
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let worker = null;
  let scrolledAt = -1e3;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    worker?.postMessage({ visible });
  }).observe(canvas);

  // Drawing a frame is heavy, so it runs in a worker and cannot make scrolling stutter.
  if (canvas.transferControlToOffscreen) {
    worker = new Worker(URL.createObjectURL(new Blob([`(${bundle})()`], { type: "text/javascript" })));
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage({ canvas: offscreen, dpr, animate }, [offscreen]);
  } else {
    // Older browsers draw on the page itself, holding still while it scrolls.
    window.addEventListener("scroll", () => { scrolledAt = performance.now(); }, { passive: true });
    run(canvas, dpr, animate, () => !visible || performance.now() - scrolledAt < 150);
  }
})();
