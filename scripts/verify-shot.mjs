// Dev tool: decode a headless-Chrome screenshot and assert the game rendered.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`unsupported bit depth ${bitDepth}`);
  const channels = { 2: 3, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported color type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const row = raw.subarray(p, p + stride);
    p += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

function analyze(path) {
  const img = decodePng(readFileSync(path));
  const { width, height, channels, data } = img;
  const at = (x, y) => {
    const i = (y * width + x) * channels;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const near = (px, target, tol) => Math.abs(px[0] - target[0]) <= tol && Math.abs(px[1] - target[1]) <= tol && Math.abs(px[2] - target[2]) <= tol;
  const count = {
    grass: 0, // #3f8f4b
    sky: 0, // first-person view gradient mid-tone
    road: 0, // #4a4e55
    curb: 0, // #d94436
    yellow: 0, // #ffd23e / #e8c93e
    white: 0,
    playerRed: 0, // #e5382c
    dimGreen: 0, // title screen: base green under the 45% dim overlay
    dimRoad: 0, // title screen: road under the dim overlay
    distinct: new Set(),
  };
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const px = at(x, y);
      count.distinct.add((px[0] >> 3) + "," + (px[1] >> 3) + "," + (px[2] >> 3));
      if (near(px, [63, 143, 75], 14)) count.grass++;
      if (near(px, [150, 200, 230], 30)) count.sky++;
      if (near(px, [74, 78, 85], 12)) count.road++;
      if (near(px, [217, 68, 54], 14)) count.curb++;
      if (near(px, [255, 210, 62], 24) || near(px, [232, 201, 62], 24)) count.yellow++;
      if (px[0] > 225 && px[1] > 225 && px[2] > 225) count.white++;
      if (near(px, [229, 56, 44], 16)) count.playerRed++;
      if (near(px, [28, 70, 37], 10)) count.dimGreen++;
      if (near(px, [45, 53, 53], 8)) count.dimRoad++;
    }
  }
  const sampled = Math.ceil(height / 2) * Math.ceil(width / 2);
  return { path, width, height, sampled, ...count, distinct: count.distinct.size };
}

const [title, race] = process.argv.slice(2);
const t = analyze(title);
const r = analyze(race);
for (const s of [t, r]) {
  console.log(`${s.path}: ${s.width}x${s.height}`);
  console.log(`  distinct colors: ${s.distinct}`);
  console.log(
    `  grass ${s.grass} road ${s.road} curb ${s.curb} yellow ${s.yellow} white ${s.white} playerRed ${s.playerRed} dimGreen ${s.dimGreen} dimRoad ${s.dimRoad} sky ${s.sky} (of ${s.sampled})`,
  );
}

const problems = [];
if (t.distinct < 30) problems.push("title shot nearly blank");
if (t.dimGreen < 5000 || t.dimRoad < 500) problems.push("title shot missing track");
if (t.yellow < 50) problems.push("title shot missing title text");
if (r.grass < 5000 || r.road < 1000) problems.push("race shot missing track");
if (r.sky < 500) problems.push("race shot missing sky (not first-person view?)");
if (r.playerRed < 80) problems.push("race shot missing player kart");
if (r.white < 100) problems.push("race shot missing HUD");
if (r.distinct < 30) problems.push("race shot nearly blank");
if (problems.length) {
  console.log("FAIL: " + problems.join("; "));
  process.exit(1);
}
console.log("OK: both screenshots show the rendered game");
