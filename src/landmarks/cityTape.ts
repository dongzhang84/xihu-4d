/**
 * 杭州城布局记录（2026-12-08 普通电脑优化 Part VI 第 9 节，第三方意见 D）。
 * 院落“这块地放不放得下”（cityHouses.ts fits）、巷子“这一点能不能有巷子”（cityStreets.ts laneOK）占杭州城生成一半多的时间，
 * 结果只是一串是或否。录一遍存成 public/data/city-plan.json（tools/city-plan.mjs），以后照着这串是或否走，不用一个个重算。
 * 照着走的时候每 64 次实算 1 次对照，对不上就扔掉记录、整段现算（TapeMismatch）。
 * 另外三道：构建时代码和数据的指纹（__CITY_PLAN_KEY__）、网址里影响杭州城的开关、运行时在城里抽样取的输入，有一样对不上就不用记录。
 */
export class TapeMismatch extends Error {}

const CHECK_EVERY = 64;

export interface TapeFile {
  /** 做旧墙贴图清单（第一次用到的顺序，tools/city-plan.mjs 录完杭州城再读 __aged.order 加进来）。和指纹无关，过期了只是后台线程白画几张 */
  aged?: string[];
  /** 生成时代码和数据的指纹（vite.config.ts 算，见 tools/city-plan-key.mjs） */
  key: string;
  /** 网址里影响杭州城的开关 */
  ctx: string;
  /** 城里抽样取的输入（Gat、地面高、离河、城墙圈、湖、保留地、不补巷子）的哈希 */
  input: string;
  /** 每一串：共 n 次，第一段是 first（0 否 1 是），runs = 一段段连着几个一样的（变长整数，base64）。院落 1080 万次判断大多是一长串“放不下”，这样存 70 KB 上下 */
  streams: Record<string, { n: number; first: 0 | 1; runs: string }>;
}

interface Play { n: number; pos: number; runs: number[]; ri: number; left: number; val: number }

export class PlanTape {
  readonly mode: 'record' | 'replay';
  input = '';
  /** 放的时候：这一次要实算对照（每 64 次一次） */
  due = false;
  checked = 0;
  private recs: Record<string, { n: number; first: number; runs: number[]; last: number }> = {};
  private play: Record<string, Play> = {};

  constructor(mode: 'record' | 'replay', file?: TapeFile) {
    this.mode = mode;
    if (file) {
      this.input = file.input;
      for (const [k, s] of Object.entries(file.streams)) {
        const raw = atob(s.runs), runs: number[] = [];
        for (let i = 0, v = 0, sh = 0; i < raw.length; i++) { const c = raw.charCodeAt(i); v += (c & 127) * 2 ** sh; sh += 7; if (c < 128) { runs.push(v); v = 0; sh = 0; } }
        this.play[k] = { n: s.n, pos: 0, runs, ri: 0, left: runs[0] ?? 0, val: s.first };
      }
    }
  }

  /** 下一个：录的时候返回 −1（调用方现算再 rec），放的时候返回记下的 0 或 1，due 为真时调用方要实算一遍交给 check */
  bit(stream: string): number {
    if (this.mode === 'record') return -1;
    const s = this.play[stream];
    if (!s || s.pos >= s.n) throw new TapeMismatch(`${stream} 记录不够长`);
    while (s.left === 0) { s.ri++; if (s.ri >= s.runs.length) throw new TapeMismatch(`${stream} 记录坏了`); s.left = s.runs[s.ri]; s.val ^= 1; }
    this.due = s.pos % CHECK_EVERY === 0;
    s.pos++; s.left--;
    return s.val;
  }
  rec(stream: string, v: boolean): boolean {
    const r = (this.recs[stream] ??= { n: 0, first: v ? 1 : 0, runs: [], last: -1 }), b = v ? 1 : 0;
    if (b === r.last) r.runs[r.runs.length - 1]++; else { r.runs.push(1); r.last = b; }
    r.n++; return v;
  }
  check(stream: string, real: boolean, b: number): void {
    this.checked++;
    if ((real ? 1 : 0) !== b) throw new TapeMismatch(`${stream} 第 ${this.play[stream].pos - 1} 次对不上`);
  }
  /** 一般用法：现算函数 f 包一层 */
  bool(stream: string, f: () => boolean): boolean {
    const b = this.bit(stream);
    if (b < 0) return this.rec(stream, f());
    if (this.due) this.check(stream, f(), b);
    return b === 1;
  }

  /** 放完以后：记录里每一串都要正好用完（多了少了都说明走的路不一样） */
  finish(): void {
    if (this.mode !== 'replay') return;
    for (const [k, s] of Object.entries(this.play)) if (s.pos !== s.n) throw new TapeMismatch(`${k} 用了 ${s.pos} / ${s.n}`);
  }

  export(key: string, ctx: string): TapeFile {
    const streams: TapeFile['streams'] = {};
    for (const [k, r] of Object.entries(this.recs)) {
      let out = '';
      for (let v of r.runs) { for (;;) { const c = v % 128; v = Math.floor(v / 128); if (v > 0) out += String.fromCharCode(c | 128); else { out += String.fromCharCode(c); break; } } }
      streams[k] = { n: r.n, first: r.first as 0 | 1, runs: btoa(out) };
    }
    return { key, ctx, input: this.input, streams };
  }
}

/** 输入抽样的哈希：在框里 64 × 64 个点上取一串数，按位做 FNV */
export function sampleHash(box: [number, number, number, number], fns: ((x: number, z: number) => number | boolean)[]): string {
  const [x0, z0, x1, z1] = box, N = 64, buf = new Float64Array(1), u8 = new Uint8Array(buf.buffer);
  let h = 0x811c9dc5;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.37)) / N, z = z0 + ((z1 - z0) * (j + 0.61)) / N;
    for (const f of fns) { const v = f(x, z); buf[0] = typeof v === 'boolean' ? (v ? 1 : 0) : v; for (let q = 0; q < 8; q++) h = Math.imul(h ^ u8[q], 16777619); }
  }
  return (h >>> 0).toString(16);
}
