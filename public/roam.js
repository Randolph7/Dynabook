// Shared by the model adapter and the canvas. No classroom commands cross this boundary.
export const sides = ["right", "below", "left", "above"];
// Estimate glyph boundaries in pen order. Keep the original crop too, since
// spaced radicals and cursive handwriting can break this heuristic.
export function glyphRuns(boxes) {
  const runs = [];
  for (const [i,[x,y,w,h]] of boxes.entries()) {
    let r = runs.at(-1);
    const gap = r && (r.right-r.x < 36 ? 32 : 9);
    if (!r || x > r.right+gap || x+w < r.x-gap || y > r.bottom+35 || y+h < r.y-35) {
      r = { x, y, right:x+w, bottom:y+h, indices:[] };
      runs.push(r);
    }
    r.indices.push(i);
    r.x = Math.min(r.x,x);
    r.y = Math.min(r.y,y);
    r.right = Math.max(r.right,x+w);
    r.bottom = Math.max(r.bottom,y+h);
  }
  return runs;
}
export function repeats(a, previous) {
  if (previous?.tool !== a.tool) return false;
  if (a.tool === "write") return a.text.trim() === previous.text.trim();
  if (a.tool === "echo") return a.transform === previous.transform;
  if (a.tool === "extend") return a.shape === previous.shape;
  return JSON.stringify(a.lines) === JSON.stringify(previous.lines);
}
export function validAction(a, trigger, canEcho) {
  if (!a || typeof a !== "object") return false;
  if (a.tool === "wait") return trigger === "idle";
  if (!sides.includes(a.side)) return false;
  if (a.tool === "extend") return canEcho && ["wave","curl","zigzag"].includes(a.shape);
  if (a.tool === "write") return typeof a.text === "string" && !!a.text.trim()
    && !/[\r\n]/.test(a.text) && [...a.text].length <= 96;
  if (a.tool === "echo") return canEcho && ["mirror", "flip", "turn", "shrink"].includes(a.transform);
  if (a.tool !== "sketch" || !Array.isArray(a.lines) || !a.lines.length || a.lines.length > 10) return false;
  return a.lines.every(line => Array.isArray(line) && line.length >= 2 && line.length <= 32
    && line.every(p => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && v >= 0 && v <= 100))
    && line.some(([x,y]) => Math.hypot(x-line[0][0],y-line[0][1]) >= 2));
}

export function echo(strokes, [x,y,w,h], transform) {
  const scale = 100 / Math.max(1,w,h);
  return strokes.map(it => it.pts.map(([px,py]) => {
    const u = (px-x)*scale, v = (py-y)*scale;
    if (transform === "mirror") return [w*scale-u,v];
    if (transform === "flip") return [u,h*scale-v];
    if (transform === "turn") return [h*scale-v,u];
    return [u,v];
  }));
}

// Generate an unfinished curve. Its shape depends on the user's aspect ratio and a fresh phase.
export function localAction(box, canEcho, last, random = Math.random) {
  const pick = list => list[Math.floor(random()*list.length)];
  const side = pick(sides);
  if (canEcho && last !== "extend" && random() < .33)
    return {tool:"extend", shape:pick(["wave","curl","zigzag"]), side};
  if (canEcho && last !== "echo" && (last === "sketch" || random() < .6))
    return {tool:"echo", transform:pick(["turn","flip","mirror","shrink"]), side};
  const phase = random()*Math.PI*2, turns = 1.4+random()*4;
  const tall = box[3] > box[2];
  const line = Array.from({length:32}, (_,i) => {
    const t = i/31, u = 50+43*Math.cos(phase+turns*t)*(1-.45*t), v = 50+44*Math.sin(phase+turns*t);
    return tall ? [v,u] : [u,v];
  });
  return {tool:"sketch", side, lines:[line]};
}

// Start at a real pen endpoint. Only allow the join to touch existing ink.
export function extend(stroke, shape, side, occupied) {
  const [x,y] = stroke.pts.at(-1);
  const distance = Math.hypot(x-stroke.pts[0][0], y-stroke.pts[0][1]);
  const len = Math.max(92,Math.min(225,distance));
  const [dx,dy] = {left:[-1,0],right:[1,0],above:[0,-1],below:[0,1]}[side];
  const pts = [];
  for (let i=0; i<=80; i++) {
    const t = i/80, angle = t*3*Math.PI;
    const u = shape === "curl" ? .55*t + .22*Math.sin(angle) : t;
    const v = shape === "curl" ? .22*(1-Math.cos(angle)) :
      shape === "wave" ? .16*Math.sin(angle) : .11*(2/Math.PI)*Math.asin(Math.sin(angle*2));
    const a = x+len*(dx*u-dy*v), b = y+len*(dy*u+dx*v);
    if (a<10 || b<10 || a>1190 || b>1590) return null;
    if (i>3 && occupied.some(([l,top,w,h]) => a>=l-2 && a<=l+w+2 && b>=top-2 && b<=top+h+2)) return null;
    pts.push([a,b,.5]);
  }
  return pts;
}

export function place(anchor, width, height, side, occupied) {
  const [x,y,w,h] = anchor;
  const cx = x+w/2-width/2, cy = y+h/2-height/2;
  for (const gap of [20, 80, 160]) {
    const slots = {right:[x+w+gap,cy], left:[x-gap-width,cy], above:[cx,y-gap-height], below:[cx,y+h+gap]};
    for (const dir of new Set([side,...sides])) {
      const [a,b] = slots[dir];
      const l = Math.max(20,Math.min(1180-width,a)), t = Math.max(20,Math.min(1580-height,b));
      if (occupied.every(([ox,oy,ow,oh]) => l+width+10 < ox || t+height+10 < oy || l > ox+ow+10 || t > oy+oh+10))
        return [l,t];
    }
  }
  return null;
}
