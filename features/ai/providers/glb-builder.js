import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { inspectGlb, sniffImageMime } from '@/features/storage/file-inspection';

const GRID_MAX_W = 180;
const GRID_MAX_H = 260;
const MAX_TEX_SIDE = 1024;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function pad4(length) {
  return (4 - (length % 4)) % 4;
}

/**
 * Decodes PNG or JPEG bytes into a straight RGBA Uint8Array.
 */
export function decodeImageRgba(buffer) {
  const mime = sniffImageMime(buffer);
  if (mime === 'image/png') {
    const parsed = PNG.sync.read(buffer);
    return { width: parsed.width, height: parsed.height, data: parsed.data };
  }
  if (mime === 'image/jpeg') {
    const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    return { width: decoded.width, height: decoded.height, data: decoded.data };
  }
  throw new Error(
    `2D-to-3D reconstruction supports PNG and JPEG images (received ${mime || 'unknown format'}).`
  );
}

function sampleRgbaBilinear(src, sx, sy) {
  const x0 = clamp(Math.floor(sx), 0, src.width - 1);
  const y0 = clamp(Math.floor(sy), 0, src.height - 1);
  const x1 = clamp(x0 + 1, 0, src.width - 1);
  const y1 = clamp(y0 + 1, 0, src.height - 1);
  const fx = sx - x0;
  const fy = sy - y0;

  const out = [0, 0, 0, 0];
  const idx00 = (y0 * src.width + x0) * 4;
  const idx10 = (y0 * src.width + x1) * 4;
  const idx01 = (y1 * src.width + x0) * 4;
  const idx11 = (y1 * src.width + x1) * 4;

  for (let c = 0; c < 4; c += 1) {
    const top = src.data[idx00 + c] * (1 - fx) + src.data[idx10 + c] * fx;
    const bot = src.data[idx01 + c] * (1 - fx) + src.data[idx11 + c] * fx;
    out[c] = Math.round(top * (1 - fy) + bot * fy);
  }
  return out;
}

function resizeRgba(src, targetW, targetH) {
  const data = new Uint8Array(targetW * targetH * 4);
  const scaleX = src.width / targetW;
  const scaleY = src.height / targetH;
  for (let y = 0; y < targetH; y += 1) {
    const sy = (y + 0.5) * scaleY - 0.5;
    for (let x = 0; x < targetW; x += 1) {
      const sx = (x + 0.5) * scaleX - 0.5;
      const [r, g, b, a] = sampleRgbaBilinear(src, sx, sy);
      const off = (y * targetW + x) * 4;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
      data[off + 3] = a;
    }
  }
  return { width: targetW, height: targetH, data };
}

/**
 * Isolates the primary garment foreground while keeping ivory/white interior
 * fabrics intact and discarding exterior floor shadows and stray speckles.
 */
function segmentGarmentMask(grid) {
  const { width: w, height: h, data } = grid;
  const total = w * h;

  let transparentCorners = 0;
  for (const idx of [0, w - 1, (h - 1) * w, total - 1]) {
    if (data[idx * 4 + 3] < 40) transparentCorners += 1;
  }

  let rawMask = new Uint8Array(total);
  if (transparentCorners >= 2) {
    for (let i = 0; i < total; i += 1) {
      rawMask[i] = data[i * 4 + 3] >= 48 ? 1 : 0;
    }
  } else {
    // Estimate background color from outer border pixels (using median-like mode)
    const borderSamples = [];
    for (let x = 0; x < w; x += 2) {
      borderSamples.push(x * 4, ((h - 1) * w + x) * 4);
    }
    for (let y = 1; y < h - 1; y += 2) {
      borderSamples.push(y * w * 4, (y * w + w - 1) * 4);
    }
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    for (const off of borderSamples) {
      bgR += data[off];
      bgG += data[off + 1];
      bgB += data[off + 2];
    }
    bgR /= borderSamples.length;
    bgG /= borderSamples.length;
    bgB /= borderSamples.length;

    // Barrier map: color delta OR local edge contrast stops border flood-fill cleanly
    // right at garment outlines, even when interior cloth matches background brightness.
    const barrier = new Uint8Array(total);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x;
        const off = idx * 4;
        if (data[off + 3] < 40) continue;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        const dr = r - bgR;
        const dg = g - bgG;
        const db = b - bgB;
        const bgDistSq = dr * dr + dg * dg + db * db;
        const maxCh = Math.max(r, g, b);
        const minCh = Math.min(r, g, b);
        const sat = maxCh - minCh;

        let localGrad = 0;
        if (x > 0 && x + 1 < w && y > 0 && y + 1 < h) {
          const lOff = (idx - 1) * 4;
          const rOff = (idx + 1) * 4;
          const uOff = (idx - w) * 4;
          const dOff = (idx + w) * 4;
          localGrad = Math.max(
            Math.abs(data[lOff] - data[rOff]) + Math.abs(data[lOff + 1] - data[rOff + 1]) + Math.abs(data[lOff + 2] - data[rOff + 2]),
            Math.abs(data[uOff] - data[dOff]) + Math.abs(data[uOff + 1] - data[dOff + 1]) + Math.abs(data[uOff + 2] - data[dOff + 2])
          );
        }

        // Never treat pure-background pixels as contour barriers (keeps narrow
        // gaps between sleeves/torso and between legs open for border flood-fill).
        if (bgDistSq < 10 * 10) continue;

        // Only diffuse low-gradient floor smudges near the bottom are shadows;
        // drawn garment contours keep localGrad >= 24 or higher contrast.
        const nearFloor = y > h * 0.87;
        const isFaintShadow = nearFloor && bgDistSq < 56 * 56 && sat < 24 && localGrad < 60;
        if (!isFaintShadow && (bgDistSq >= 15 * 15 || localGrad >= 24)) {
          barrier[idx] = 1;
        }
      }
    }

    // Bridge 1-pixel orthogonal and diagonal gaps inside contour strokes
    const closedBarrier = new Uint8Array(barrier);
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const idx = y * w + x;
        if (barrier[idx]) continue;
        const off = idx * 4;
        const dr = data[off] - bgR;
        const dg = data[off + 1] - bgG;
        const db = data[off + 2] - bgB;
        if (dr * dr + dg * dg + db * db < 10 * 10) continue;
        const horiz = barrier[idx - 1] && barrier[idx + 1];
        const vert = barrier[idx - w] && barrier[idx + w];
        const diag1 = barrier[idx - w - 1] && barrier[idx + w + 1];
        const diag2 = barrier[idx - w + 1] && barrier[idx + w - 1];
        if (horiz || vert || diag1 || diag2) closedBarrier[idx] = 1;
      }
    }

    const bgVisited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const pushBg = (idx) => {
      if (!bgVisited[idx] && !closedBarrier[idx]) {
        bgVisited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x += 1) {
      pushBg(x);
      pushBg((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y += 1) {
      pushBg(y * w);
      pushBg(y * w + (w - 1));
    }

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      if (cx > 0) pushBg(cur - 1);
      if (cx + 1 < w) pushBg(cur + 1);
      if (cy > 0) pushBg(cur - w);
      if (cy + 1 < h) pushBg(cur + w);
    }

    // Reclaim large (>= 28 px) pure-background pockets trapped behind floor shadows
    // or touching pant hems without touching warm/ivory cloth highlights.
    const pocketVisited = new Uint8Array(total);
    const pocketQueue = new Int32Array(total);
    for (let start = 0; start < total; start += 1) {
      if (bgVisited[start] || pocketVisited[start]) continue;
      const sOff = start * 4;
      const sr = data[sOff], sg = data[sOff + 1], sb = data[sOff + 2];
      const sDistSq = (sr - bgR) ** 2 + (sg - bgG) ** 2 + (sb - bgB) ** 2;
      const sSat = Math.max(sr, sg, sb) - Math.min(sr, sg, sb);
      if (sDistSq > 4 * 4 || sSat > 4) continue;

      let pqh = 0;
      let pqt = 0;
      pocketVisited[start] = 1;
      pocketQueue[pqt++] = start;
      while (pqh < pqt) {
        const cur = pocketQueue[pqh++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const nbs = [];
        if (cx > 0) nbs.push(cur - 1);
        if (cx + 1 < w) nbs.push(cur + 1);
        if (cy > 0) nbs.push(cur - w);
        if (cy + 1 < h) nbs.push(cur + w);
        for (const nb of nbs) {
          if (bgVisited[nb] || pocketVisited[nb]) continue;
          const nOff = nb * 4;
          const nr = data[nOff], ng = data[nOff + 1], nbv = data[nOff + 2];
          const nDistSq = (nr - bgR) ** 2 + (ng - bgG) ** 2 + (nbv - bgB) ** 2;
          const nSat = Math.max(nr, ng, nbv) - Math.min(nr, ng, nbv);
          if (nDistSq <= 6 * 6 && nSat <= 6) {
            pocketVisited[nb] = 1;
            pocketQueue[pqt++] = nb;
          }
        }
      }
      if (pqt >= 28) {
        for (let k = 0; k < pqt; k += 1) {
          bgVisited[pocketQueue[k]] = 1;
        }
      }
    }

    for (let i = 0; i < total; i += 1) {
      rawMask[i] = bgVisited[i] ? 0 : 1;
    }
  }

  // Keep only the largest 4-connected foreground component (removes detached artifacts)
  const labels = new Int32Array(total);
  let bestLabel = 0;
  let bestSize = 0;
  let currentLabel = 0;
  const bfsQueue = new Int32Array(total);

  for (let start = 0; start < total; start += 1) {
    if (!rawMask[start] || labels[start]) continue;
    currentLabel += 1;
    let qh = 0;
    let qt = 0;
    labels[start] = currentLabel;
    bfsQueue[qt++] = start;
    while (qh < qt) {
      const cur = bfsQueue[qh++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const nbs = [];
      if (cx > 0) nbs.push(cur - 1);
      if (cx + 1 < w) nbs.push(cur + 1);
      if (cy > 0) nbs.push(cur - w);
      if (cy + 1 < h) nbs.push(cur + w);
      for (const nb of nbs) {
        if (rawMask[nb] && !labels[nb]) {
          labels[nb] = currentLabel;
          bfsQueue[qt++] = nb;
        }
      }
    }
    if (qt > bestSize) {
      bestSize = qt;
      bestLabel = currentLabel;
    }
  }

  const mask = new Uint8Array(total);
  if (bestLabel > 0) {
    for (let i = 0; i < total; i += 1) {
      mask[i] = labels[i] === bestLabel ? 1 : 0;
    }
  }

  // Lightly smooth ragged 1px silhouette hairs
  const cleaned = new Uint8Array(total);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      let n = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          n += mask[(y + dy) * w + (x + dx)];
        }
      }
      cleaned[idx] = mask[idx] ? (n >= 4 ? 1 : 0) : n >= 6 ? 1 : 0;
    }
  }
  return cleaned;
}

/**
 * Extracts horizontal foreground runs per scanline, merging 1px hairline gaps.
 */
function extractScanlineRuns(mask, w, h) {
  let minGy = h - 1;
  let maxGy = 0;
  let minGx = w - 1;
  let maxGx = 0;
  const rows = new Array(h);

  for (let y = 0; y < h; y += 1) {
    const runs = [];
    let x = 0;
    while (x < w) {
      while (x < w && !mask[y * w + x]) x += 1;
      if (x >= w) break;
      const start = x;
      while (x < w && mask[y * w + x]) x += 1;
      const end = x - 1;
      if (end - start + 1 >= 2) {
        if (runs.length > 0 && start - runs[runs.length - 1][1] <= 2) {
          runs[runs.length - 1][1] = end;
        } else {
          runs.push([start, end]);
        }
      }
    }
    rows[y] = runs;
    if (runs.length > 0) {
      if (y < minGy) minGy = y;
      if (y > maxGy) maxGy = y;
      for (const [rx0, rx1] of runs) {
        if (rx0 < minGx) minGx = rx0;
        if (rx1 > maxGx) maxGx = rx1;
      }
    }
  }
  return { rows, minGx, maxGx, minGy, maxGy };
}

function smoothSeries(arr, passes = 2) {
  const out = arr.slice();
  const tmp = arr.slice();
  for (let p = 0; p < passes; p += 1) {
    for (let i = 0; i < out.length; i += 1) {
      let sum = 0;
      let wt = 0;
      for (let d = -2; d <= 2; d += 1) {
        const j = clamp(i + d, 0, out.length - 1);
        const weight = 3 - Math.abs(d);
        sum += out[j] * weight;
        wt += weight;
      }
      tmp[i] = sum / wt;
    }
    for (let i = 0; i < out.length; i += 1) out[i] = tmp[i];
  }
  return out;
}

/**
 * Analyzes the 2D garment silhouette into tailored anatomical 3D components:
 *   - Open hollow neckline & upper straps / collar
 *   - Sculpted bodice / kurti tunic
 *   - Left & right cylindrical flared sleeves (when detected)
 *   - Left & right cylindrical pant/palazzo legs (when split below waist)
 *     or continuous flared dress skirt
 */
function analyzeGarmentAnatomy(scan, w, h) {
  const { rows, minGy, maxGy, minGx, maxGx } = scan;
  const spanY = Math.max(8, maxGy - minGy);
  const centerGx = (minGx + maxGx) / 2;

  // 1. Detect top open neckline region (2 shoulder runs merging into 1 chest run)
  let neckJoinY = minGy + Math.round(spanY * 0.04);
  const neckWindowEnd = minGy + Math.round(spanY * 0.28);
  let sawTwoShoulders = false;
  for (let y = minGy; y <= neckWindowEnd && y < h; y += 1) {
    const r = rows[y];
    if (r.length === 2 && r[1][0] - r[0][1] >= 4) {
      sawTwoShoulders = true;
      neckJoinY = y + 1;
    } else if (sawTwoShoulders && r.length >= 1) {
      break;
    }
  }
  if (!sawTwoShoulders) {
    // Crew / scoop curve hint: open collar top 4% of height
    neckJoinY = minGy + Math.max(2, Math.round(spanY * 0.05));
  }

  // Track smooth inner neck opening bounds per row above neckJoinY
  const neckYs = [];
  const neckRawL = [];
  const neckRawR = [];
  for (let y = minGy; y <= neckJoinY && y < h; y += 1) {
    const r = rows[y];
    if (r.length >= 2) {
      neckYs.push(y);
      neckRawL.push(r[0][1]);
      neckRawR.push(r[r.length - 1][0]);
    }
  }
  const neckInnerL = {};
  const neckInnerR = {};
  if (neckYs.length > 0) {
    const smL = smoothSeries(neckRawL, 3);
    const smR = smoothSeries(neckRawR, 3);
    neckYs.forEach((y, i) => {
      neckInnerL[y] = smL[i];
      neckInnerR[y] = smR[i];
    });
  }

  // 2. Detect sleeve zone (3 runs from armpit downwards, plus flared cuff step-in below)
  const sleeveStartRowSearch = Math.max(minGy + Math.round(spanY * 0.08), neckJoinY);
  const sleeveEndRowSearch = minGy + Math.round(spanY * 0.56);
  const threeRunRows = [];
  let missStreak = 0;
  for (let y = sleeveStartRowSearch; y <= sleeveEndRowSearch && y < h; y += 1) {
    const r = rows[y];
    const validThree =
      r.length === 3 && r[0][1] - r[0][0] >= 3 && r[1][1] - r[1][0] >= 8 && r[2][1] - r[2][0] >= 3;
    if (validThree) {
      threeRunRows.push(y);
      missStreak = 0;
    } else if (threeRunRows.length > 0) {
      missStreak += 1;
      if (missStreak >= 6) break;
    }
  }

  const hasSleeves = threeRunRows.length >= Math.max(5, Math.round(spanY * 0.04));
  let armpitY = null;
  let sleeveEndY = null;
  let chestHalfW = (maxGx - minGx) * 0.25;

  if (hasSleeves) {
    armpitY = threeRunRows[0];
    let lastThreeY = threeRunRows[threeRunRows.length - 1];
    const midRunRow = rows[threeRunRows[Math.floor(threeRunRows.length * 0.25)]];
    chestHalfW = (midRunRow[1][1] - midRunRow[1][0]) / 2;

    // Detect if flared bell cuffs briefly touched the hip/skirt before stepping inward at cuff bottom
    let peakL = rows[lastThreeY][0][0];
    let peakR = rows[lastThreeY][2][1];
    let cuffCandidateY = lastThreeY;
    const cuffLimitY = Math.min(h - 1, minGy + Math.round(spanY * 0.52));
    for (let y = lastThreeY + 1; y <= cuffLimitY; y += 1) {
      const r = rows[y];
      if (r.length === 0) break;
      const outL = r[0][0];
      const outR = r[r.length - 1][1];
      if (outL < peakL) peakL = outL;
      if (outR > peakR) peakR = outR;
      // Stop right where outer silhouette steps decisively inward from the cuff tip onto the skirt hem
      if (outL - peakL >= 5 && peakR - outR >= 5) {
        cuffCandidateY = y - 1;
        break;
      }
      if (r.length === 3 || outL <= peakL + 3 || outR >= peakR - 3) {
        cuffCandidateY = y;
      }
    }
    sleeveEndY = Math.max(lastThreeY, cuffCandidateY);
  }

  // 3. Detect lower pant/palazzo leg split (contiguous 2-leg runs below vNorm >= 0.45)
  const legSearchStart = minGy + Math.round(spanY * 0.44);
  const legSearchEnd = maxGy - Math.round(spanY * 0.02);
  const twoLegRows = [];
  for (let y = legSearchStart; y <= legSearchEnd && y < h; y += 1) {
    const r = rows[y];
    if (r.length === 2) {
      const [l, rt] = r;
      const gap = rt[0] - l[1];
      if (gap >= 2 && l[1] - l[0] >= 4 && rt[1] - rt[0] >= 4) {
        twoLegRows.push(y);
      }
    }
  }

  const hasLegs = twoLegRows.length >= Math.max(8, Math.round(spanY * 0.14));
  const tunicBottomY = hasLegs ? Math.max(sleeveEndY || neckJoinY + 10, twoLegRows[0] - 1) : maxGy;

  // 4. Build smooth per-row bodice left/right profile from minGy to tunicBottomY.
  // Where sleeves touch the tunic above sleeveEndY, interpolate cleanly down to
  // the unobstructed tunic hem width below sleeveEndY.
  const bodyRowsY = [];
  const bodyLeftRaw = [];
  const bodyRightRaw = [];

  const armpitRun = hasSleeves ? rows[armpitY] : null;
  const shoulderTorsoL = hasSleeves ? armpitRun[1][0] : minGx + (maxGx - minGx) * 0.18;
  const shoulderTorsoR = hasSleeves ? armpitRun[1][1] : maxGx - (maxGx - minGx) * 0.18;

  // Sample unobstructed torso width just below sleeve cuffs (if cuffs touched)
  let postCuffY = null;
  let postCuffL = shoulderTorsoL;
  let postCuffR = shoulderTorsoR;
  if (hasSleeves) {
    for (let y = sleeveEndY + 2; y <= tunicBottomY && y < h; y += 1) {
      const r = rows[y];
      if (r.length === 1) {
        postCuffY = y;
        postCuffL = r[0][0];
        postCuffR = r[0][1];
        break;
      }
    }
  }

  let lastThreeBodyY = armpitY ?? minGy;
  let lastThreeBodyL = shoulderTorsoL;
  let lastThreeBodyR = shoulderTorsoR;
  if (hasSleeves) {
    const lastRow3 = rows[threeRunRows[threeRunRows.length - 1]];
    lastThreeBodyY = threeRunRows[threeRunRows.length - 1];
    lastThreeBodyL = lastRow3[1][0];
    lastThreeBodyR = lastRow3[1][1];
  }

  for (let y = minGy; y <= tunicBottomY && y < h; y += 1) {
    const r = rows[y];
    if (r.length === 0) continue;
    let bl;
    let br;
    if (hasSleeves && y < armpitY) {
      const tShoulder = smoothstep(minGy, armpitY, y);
      const outerL = r[0][0];
      const outerR = r[r.length - 1][1];
      bl = lerp(Math.max(outerL, centerGx - chestHalfW * 1.18), shoulderTorsoL, tShoulder);
      br = lerp(Math.min(outerR, centerGx + chestHalfW * 1.18), shoulderTorsoR, tShoulder);
    } else if (hasSleeves && r.length === 3 && y <= lastThreeBodyY) {
      bl = r[1][0];
      br = r[1][1];
    } else if (hasSleeves && y > lastThreeBodyY && y <= sleeveEndY + 1) {
      // Sleeve cuff touches/overlaps side of A-line skirt: smoothly interpolate torso contour
      const endY = postCuffY ?? tunicBottomY;
      const t = smoothstep(lastThreeBodyY, Math.max(lastThreeBodyY + 1, endY), y);
      bl = lerp(lastThreeBodyL, postCuffL, t);
      br = lerp(lastThreeBodyR, postCuffR, t);
    } else if (r.length === 2 && y <= neckJoinY) {
      bl = r[0][0];
      br = r[1][1];
    } else if (r.length === 1) {
      bl = r[0][0];
      br = r[0][1];
    } else {
      const middle = r.reduce((best, cur) => {
        const mc = Math.abs((cur[0] + cur[1]) / 2 - centerGx);
        const bc = Math.abs((best[0] + best[1]) / 2 - centerGx);
        return mc < bc ? cur : best;
      }, r[0]);
      bl = middle[0];
      br = middle[1];
    }
    bodyRowsY.push(y);
    bodyLeftRaw.push(bl);
    bodyRightRaw.push(br);
  }

  const bodyLeft = smoothSeries(bodyLeftRaw, 3);
  const bodyRight = smoothSeries(bodyRightRaw, 3);

  // 5. Build Left & Right Sleeve profiles from shoulder seam down to sleeveEndY
  const buildSleeveProfile = (side) => {
    if (!hasSleeves) return null;
    const shoulderStartY = minGy + Math.round(spanY * 0.02);
    const ys = [];
    const x0s = [];
    const x1s = [];

    const bodyEdgeAt = (y) => {
      const idx = clamp(y - bodyRowsY[0], 0, bodyLeft.length - 1);
      return side === 'left' ? bodyLeft[idx] : bodyRight[idx];
    };

    for (let y = shoulderStartY; y <= sleeveEndY && y < h; y += 1) {
      const r = rows[y];
      if (r.length === 0) continue;
      let sx0;
      let sx1;
      if (y < armpitY) {
        const outer = side === 'left' ? r[0][0] : r[r.length - 1][1];
        const seam = bodyEdgeAt(y);
        if (side === 'left') {
          sx0 = outer;
          sx1 = Math.max(outer + 5, seam + 3.0);
        } else {
          sx0 = Math.min(outer - 5, seam - 3.0);
          sx1 = outer;
        }
      } else if (r.length === 3) {
        const target = side === 'left' ? r[0] : r[2];
        const armInset = y < armpitY + 5 ? lerp(2.5, 0, smoothstep(armpitY, armpitY + 5, y)) : 0;
        sx0 = side === 'left' ? target[0] : target[0] - armInset;
        sx1 = side === 'left' ? target[1] + armInset : target[1];
      } else {
        // Cuff zone touching tunic sides: outer boundary is crisp silhouette edge,
        // inner boundary hugs the interpolated torso side cleanly without gaps or overlap.
        const outer = side === 'left' ? r[0][0] : r[r.length - 1][1];
        const seam = bodyEdgeAt(y);
        if (side === 'left') {
          sx0 = outer;
          sx1 = Math.max(outer + 6, seam + 1.5);
        } else {
          sx0 = Math.min(outer - 6, seam - 1.5);
          sx1 = outer;
        }
      }
      ys.push(y);
      x0s.push(sx0);
      x1s.push(sx1);
    }

    if (ys.length < 4) return null;
    return {
      ys,
      x0: smoothSeries(x0s, 3),
      x1: smoothSeries(x1s, 3),
    };
  };

  // 6. Build Left & Right Leg profiles (extend smoothly upward under kurti hem)
  const buildLegProfile = (side) => {
    if (!hasLegs) return null;
    const ys = [];
    const x0s = [];
    const x1s = [];
    const tuckRows = Math.max(4, Math.round(spanY * 0.06));
    const firstLegY = twoLegRows[0];
    const startY = Math.max(minGy, firstLegY - tuckRows);

    const firstPair = rows[firstLegY];
    const topTarget = side === 'left' ? firstPair[0] : firstPair[1];
    const topCenter = (topTarget[0] + topTarget[1]) / 2;
    const topHalf = (topTarget[1] - topTarget[0]) / 2;

    for (let y = startY; y <= maxGy && y < h; y += 1) {
      let lx0;
      let lx1;
      if (y < firstLegY) {
        // Concealed upper leg tucking cleanly under tunic hem
        lx0 = topCenter - topHalf * 0.92;
        lx1 = topCenter + topHalf * 0.92;
      } else {
        const r = rows[y];
        if (r.length >= 2) {
          const legRun = side === 'left' ? r[0] : r[r.length - 1];
          lx0 = legRun[0];
          lx1 = legRun[1];
        } else if (x0s.length > 0) {
          lx0 = x0s[x0s.length - 1];
          lx1 = x1s[x1s.length - 1];
        } else {
          continue;
        }
      }
      ys.push(y);
      x0s.push(lx0);
      x1s.push(lx1);
    }

    if (ys.length < 4) return null;
    return {
      ys,
      x0: smoothSeries(x0s, 3),
      x1: smoothSeries(x1s, 3),
    };
  };

  return {
    minGy,
    maxGy,
    minGx,
    maxGx,
    spanY,
    centerGx,
    neckJoinY,
    neckInnerL,
    neckInnerR,
    hasSleeves,
    armpitY,
    sleeveEndY,
    hasLegs,
    tunicBottomY,
    body: { ys: bodyRowsY, x0: bodyLeft, x1: bodyRight },
    leftSleeve: buildSleeveProfile('left'),
    rightSleeve: buildSleeveProfile('right'),
    leftLeg: buildLegProfile('left'),
    rightLeg: buildLegProfile('right'),
  };
}

/**
 * Dilates garment interior colors outward past contour strokes so UV lookups
 * on curved 3D shells never sample background pixels or dark pen outlines.
 */
function buildCleanGarmentTexture(decoded, mask, w, h) {
  const highResMax = MAX_TEX_SIDE;
  const maxSrc = Math.max(decoded.width, decoded.height);
  let tex = decoded;
  if (maxSrc > highResMax) {
    const scale = highResMax / maxSrc;
    tex = resizeRgba(
      decoded,
      Math.max(64, Math.round(decoded.width * scale)),
      Math.max(64, Math.round(decoded.height * scale))
    );
  }

  const tw = tex.width;
  const th = tex.height;
  const sx = w / tw;
  const sy = h / th;

  // Compute eroded interior mask (1..2 grid px inside) so outer pen-stroke border is replaced
  const interior = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if (mask[i] && mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w]) {
        interior[i] = 1;
      }
    }
  }

  // Fallback to raw mask if garment is super thin
  let intCount = 0;
  for (let i = 0; i < interior.length; i += 1) intCount += interior[i];
  const srcMask = intCount > 40 ? interior : mask;

  // Nearest-interior-pixel jump/BFS dilation at texture resolution
  const texFg = new Uint8Array(tw * th);
  const visited = new Uint8Array(tw * th);
  const q = new Int32Array(tw * th);
  let qh = 0;
  let qt = 0;

  for (let y = 0; y < th; y += 1) {
    const gy = clamp(Math.floor(y * sy), 0, h - 1);
    for (let x = 0; x < tw; x += 1) {
      const gx = clamp(Math.floor(x * sx), 0, w - 1);
      const tidx = y * tw + x;
      if (srcMask[gy * w + gx]) {
        texFg[tidx] = 1;
        visited[tidx] = 1;
        q[qt++] = tidx;
      }
    }
  }

  const outData = new Uint8Array(tex.data);
  while (qh < qt) {
    const cur = q[qh++];
    const cx = cur % tw;
    const cy = (cur - cx) / tw;
    const cOff = cur * 4;
    const nbs = [];
    if (cx > 0) nbs.push(cur - 1);
    if (cx + 1 < tw) nbs.push(cur + 1);
    if (cy > 0) nbs.push(cur - tw);
    if (cy + 1 < th) nbs.push(cur + tw);
    for (const nb of nbs) {
      if (!visited[nb]) {
        visited[nb] = 1;
        const nOff = nb * 4;
        outData[nOff] = outData[cOff];
        outData[nOff + 1] = outData[cOff + 1];
        outData[nOff + 2] = outData[cOff + 2];
        outData[nOff + 3] = 255;
        q[qt++] = nb;
      }
    }
  }

  // Reserve a clean soft-shaded inner cloth swatch (bright cloth * 0.86) in bottom-right
  let clothR = 0, clothG = 0, clothB = 0, clothCnt = 0;
  for (let i = 0; i < tw * th; i += 13) {
    if (!texFg[i]) continue;
    const pr = outData[i * 4], pg = outData[i * 4 + 1], pb = outData[i * 4 + 2];
    if (pr + pg + pb > 450) {
      clothR += pr;
      clothG += pg;
      clothB += pb;
      clothCnt += 1;
    }
  }
  if (clothCnt > 0) {
    const shadeR = Math.round((clothR / clothCnt) * 0.84);
    const shadeG = Math.round((clothG / clothCnt) * 0.84);
    const shadeB = Math.round((clothB / clothCnt) * 0.84);
    for (let y = Math.max(0, th - 12); y < th; y += 1) {
      for (let x = Math.max(0, tw - 12); x < tw; x += 1) {
        const off = (y * tw + x) * 4;
        outData[off] = shadeR;
        outData[off + 1] = shadeG;
        outData[off + 2] = shadeB;
        outData[off + 3] = 255;
      }
    }
  }

  const encoded = jpeg.encode({ data: outData, width: tw, height: th }, 92);
  return {
    buffer: Buffer.from(encoded.data),
    mimeType: 'image/jpeg',
    width: tw,
    height: th,
  };
}

/**
 * Packs POSITION, NORMAL, TEXCOORD_0, INDICES and embedded texture into a
 * valid glTF 2.0 binary GLB buffer.
 */
export function packGlb({ positions, normals, uvs, indices, textureBuffer, textureMimeType, materialExtras = {} }) {
  const posBuf = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength);
  const normBuf = Buffer.from(normals.buffer, normals.byteOffset, normals.byteLength);
  const uvBuf = Buffer.from(uvs.buffer, uvs.byteOffset, uvs.byteLength);
  const idxBuf = Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength);

  const chunks = [posBuf, normBuf, uvBuf, idxBuf, textureBuffer];
  const offsets = [];
  let byteOffset = 0;
  for (const c of chunks) {
    offsets.push(byteOffset);
    byteOffset += c.length + pad4(c.length);
  }

  const binBuf = Buffer.alloc(byteOffset);
  chunks.forEach((c, i) => c.copy(binBuf, offsets[i]));

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const vertexCount = positions.length / 3;
  const gltf = {
    asset: { version: '2.0', generator: 'rixa-garment-sculpt@2.0.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'RIXA_Garment' }],
    meshes: [
      {
        name: 'GarmentMesh',
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'GarmentMaterial',
        doubleSided: true,
        alphaMode: 'OPAQUE',
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: materialExtras.metallicFactor ?? 0,
          roughnessFactor: materialExtras.roughnessFactor ?? 0.78,
          baseColorTexture: { index: 0, texCoord: 0 },
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ mimeType: textureMimeType, bufferView: 4 }],
    bufferViews: [
      { buffer: 0, byteOffset: offsets[0], byteLength: posBuf.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[1], byteLength: normBuf.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[2], byteLength: uvBuf.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[3], byteLength: idxBuf.length, target: 34963 },
      { buffer: 0, byteOffset: offsets[4], byteLength: textureBuffer.length },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertexCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      { bufferView: 1, componentType: 5126, count: vertexCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vertexCount, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonRaw.length);
  const jsonChunk = Buffer.alloc(jsonRaw.length + jsonPad, 0x20);
  jsonRaw.copy(jsonChunk);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuf.length;
  const glb = Buffer.alloc(totalLength);
  glb.write('glTF', 0, 4, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLength, 8);
  glb.writeUInt32LE(jsonChunk.length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(glb, 20);

  const binHeaderOffset = 20 + jsonChunk.length;
  glb.writeUInt32LE(binBuf.length, binHeaderOffset);
  glb.writeUInt32LE(0x004e4942, binHeaderOffset + 4);
  binBuf.copy(glb, binHeaderOffset + 8);
  return glb;
}

/**
 * Emits a smooth 3D elliptical tubular shell with optional flared drape folds,
 * tucked lower hem lining, and clean front/back garment texture UVs.
 */
function appendEllipticalTube(
  mesh,
  {
    profile,
    gw,
    gh,
    minGy,
    spanY,
    centerGx,
    pxPerGrid,
    worldH,
    radialSegments = 36,
    depthRatio = 0.72,
    maxDepth = 0.24,
    zCenterOffset = () => 0,
    zWave = () => 0,
    tuckBottom = true,
    tuckTop = false,
    depthScaleTop = 1,
    skipVertex = null,
    mirrorNeckBackUv = null,
  }
) {
  const { ys, x0, x1 } = profile;
  const rowCount = ys.length;
  if (rowCount < 2) return;

  const { posList, uvList, indexList } = mesh;
  const rings = [];

  for (let r = 0; r < rowCount; r += 1) {
    const gy = ys[r];
    const vNorm = (gy - minGy) / spanY;
    const py = (0.5 - vNorm) * worldH;

    const left = x0[r];
    const right = x1[r];
    const halfGridW = Math.max(1.5, (right - left) / 2);
    const cxWorld = ((left + right) / 2 - centerGx) * pxPerGrid;
    const rx = halfGridW * pxPerGrid;

    const progress = r / (rowCount - 1);
    const topBlend = lerp(depthScaleTop, 1, smoothstep(0, 0.14, progress));
    const rz = Math.min(maxDepth, Math.max(0.025, rx * depthRatio * topBlend));
    const zOffset = zCenterOffset(progress, vNorm);

    const ringIndices = new Int32Array(radialSegments + 1).fill(-1);
    for (let s = 0; s <= radialSegments; s += 1) {
      const frac = s / radialSegments;
      const theta = frac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const wave = zWave(progress, theta);
      const px = cxWorld + rx * cosT;
      const pz = zOffset + (rz + wave) * sinT;
      // Gentle shoulder cap droop on outer edge of sleeves
      const shoulderDrop = depthScaleTop < 0.85 && progress < 0.12
        ? smoothstep(0.12, 0, progress) * Math.max(0, Math.abs(cosT) - 0.35) * 0.032
        : 0;

      const inset = Math.min(1.6, halfGridW * 0.16);
      const innerHalf = Math.max(0.5, halfGridW - inset);
      const sampleGx = (left + right) / 2 + cosT * innerHalf;
      const u = clamp((sampleGx + 0.5) / gw, 0.002, 0.994);
      let sampleGy = gy;
      if (mirrorNeckBackUv && gy <= mirrorNeckBackUv.neckJoinY) {
        sampleGy = mirrorNeckBackUv.resolveGy(gy, sampleGx);
      }
      const v = clamp((sampleGy + 0.5) / gh, 0.002, 0.994);

      if (skipVertex && skipVertex(gy, cosT, sinT, sampleGx)) {
        continue;
      }

      ringIndices[s] = posList.length / 3;
      posList.push(px, py - shoulderDrop, pz);
      uvList.push(u, v);
    }
    rings.push({ ringIndices, gy, py, cxWorld, rx, rz, zOffset, vNorm });
  }

  if (tuckTop && rings.length > 0) {
    const top = rings[0];
    const foldRing = new Int32Array(radialSegments + 1).fill(-1);
    for (let s = 0; s <= radialSegments; s += 1) {
      const idx0 = top.ringIndices[s];
      if (idx0 < 0) continue;
      const pOff = idx0 * 3;
      foldRing[s] = posList.length / 3;
      posList.push(lerp(posList[pOff], top.cxWorld, 0.08), posList[pOff + 1] - 0.025, lerp(posList[pOff + 2], top.zOffset, 0.14));
      uvList.push(0.995, 0.995);
    }
    rings.unshift({ ringIndices: foldRing });
  }

  if (tuckBottom && rings.length > 0) {
    const bot = rings[rings.length - 1];
    const foldRing = new Int32Array(radialSegments + 1).fill(-1);
    for (let s = 0; s <= radialSegments; s += 1) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const px = bot.cxWorld + bot.rx * 0.92 * Math.cos(theta);
      const pz = bot.zOffset + bot.rz * 0.92 * Math.sin(theta);
      foldRing[s] = posList.length / 3;
      posList.push(px, bot.py + 0.028, pz);
      uvList.push(0.995, 0.995);
    }
    rings.push({ ringIndices: foldRing });
  }

  for (let r = 0; r < rings.length - 1; r += 1) {
    const cur = rings[r].ringIndices;
    const nxt = rings[r + 1].ringIndices;
    for (let s = 0; s < radialSegments; s += 1) {
      const a = cur[s];
      const b = cur[s + 1];
      const c = nxt[s];
      const d = nxt[s + 1];
      if (a >= 0 && b >= 0 && c >= 0) indexList.push(a, b, c);
      if (b >= 0 && c >= 0 && d >= 0) indexList.push(b, d, c);
    }
  }
}

/**
 * Adds a shaded inner collar cavity backing at the top of the torso so open
 * scoop/square necklines look genuinely hollow in 3D instead of flat-capped.
 */
function appendInnerCollarCavity(mesh, anatomy, { minGy, spanY, centerGx, pxPerGrid, worldH }) {
  const { neckJoinY, neckInnerL, neckInnerR, body } = anatomy;
  const rows = [];
  const topY = Math.min(neckJoinY - 1, body.ys[0] + Math.round((neckJoinY - body.ys[0]) * 0.25));
  const endY = Math.min(body.ys[body.ys.length - 1], neckJoinY + Math.round(spanY * 0.05));
  if (endY - topY < 2) return;

  const { posList, uvList, indexList } = mesh;
  const segs = 20;

  for (let y = topY; y <= endY; y += 1) {
    const idx = clamp(y - body.ys[0], 0, body.x0.length - 1);
    const bl = body.x0[idx];
    const br = body.x1[idx];
    const leftEdge = neckInnerL[y] != null ? neckInnerL[y] - 1.5 : lerp(bl, br, 0.28);
    const rightEdge = neckInnerR[y] != null ? neckInnerR[y] + 1.5 : lerp(bl, br, 0.72);
    if (rightEdge - leftEdge < 2) continue;

    const vNorm = (y - minGy) / spanY;
    const py = (0.5 - vNorm) * worldH;
    const ring = [];
    for (let s = 0; s <= segs; s += 1) {
      const t = s / segs;
      const gx = lerp(leftEdge, rightEdge, t);
      const px = (gx - centerGx) * pxPerGrid;
      const depth = -0.055 - Math.sin(Math.PI * t) * 0.038;
      ring.push(posList.length / 3);
      posList.push(px, py, depth);
      uvList.push(0.995, 0.995);
    }
    rows.push(ring);
  }

  for (let r = 0; r < rows.length - 1; r += 1) {
    const cur = rows[r];
    const nxt = rows[r + 1];
    for (let s = 0; s < segs; s += 1) {
      indexList.push(cur[s], nxt[s], cur[s + 1]);
      indexList.push(cur[s + 1], nxt[s], nxt[s + 1]);
    }
  }
}

/**
 * Reconstructs a multi-part tailored, 360-degree 3D garment GLB from an
 * approved 2D design image (hollow neckline + sculpted torso/skirt +
 * separate 3D sleeves + separate 3D palazzo/pant legs when present).
 */
export function reconstructGarmentGlb({ imageBuffer, texturePrompt = '' }) {
  const decoded = decodeImageRgba(imageBuffer);
  const aspect = decoded.width / Math.max(1, decoded.height);
  let gw;
  let gh;
  if (aspect >= 1) {
    gw = GRID_MAX_W;
    gh = Math.max(64, Math.round(GRID_MAX_W / aspect));
  } else {
    gh = GRID_MAX_H;
    gw = Math.max(64, Math.round(GRID_MAX_H * aspect));
  }

  const grid = resizeRgba(decoded, gw, gh);
  const mask = segmentGarmentMask(grid);

  let fgCount = 0;
  for (let i = 0; i < mask.length; i += 1) fgCount += mask[i];
  if (fgCount < 60) {
    for (let y = 3; y < gh - 3; y += 1) {
      for (let x = 3; x < gw - 3; x += 1) mask[y * gw + x] = 1;
    }
  }

  const scan = extractScanlineRuns(mask, gw, gh);
  const anatomy = analyzeGarmentAnatomy(scan, gw, gh);

  const worldH = 1.92;
  const pxPerGrid = (worldH / Math.max(1, anatomy.spanY)) * ((decoded.width / gw) / (decoded.height / gh));
  const bodyWorldW = Math.max(0.25, (anatomy.maxGx - anatomy.minGx) * pxPerGrid);
  const maxBodyDepth = clamp(bodyWorldW * 0.24, 0.12, 0.25);
  const maxLimbDepth = clamp(bodyWorldW * 0.16, 0.06, 0.15);

  const mesh = { posList: [], uvList: [], indexList: [] };

  // 1. Torso / Kurti / Dress Shell with clean hollow U-scoop front neckline
  const neckDipSpan = Math.max(2, anatomy.neckJoinY - anatomy.minGy);
  const sampleNeckRow = Math.round(anatomy.minGy + neckDipSpan * 0.4);
  const strapInnerL = anatomy.neckInnerL[sampleNeckRow] ?? (anatomy.centerGx - (anatomy.maxGx - anatomy.minGx) * 0.1);
  const strapInnerR = anatomy.neckInnerR[sampleNeckRow] ?? (anatomy.centerGx + (anatomy.maxGx - anatomy.minGx) * 0.1);
  const neckHalfGap = Math.max(3, (strapInnerR - strapInnerL) / 2);

  appendEllipticalTube(mesh, {
    profile: anatomy.body,
    gw,
    gh,
    minGy: anatomy.minGy,
    spanY: anatomy.spanY,
    centerGx: anatomy.centerGx,
    pxPerGrid,
    worldH,
    radialSegments: 64,
    depthRatio: 0.56,
    maxDepth: maxBodyDepth,
    zCenterOffset: (p) => Math.sin(Math.PI * p) * 0.025,
    zWave: (p, theta) => {
      const bust = Math.exp(-Math.pow((p - 0.26) / 0.14, 2)) * Math.max(0, Math.sin(theta)) * 0.028;
      const drape = smoothstep(0.55, 1.0, p) * Math.cos(theta * 8) * 0.012;
      return bust + drape;
    },
    tuckBottom: true,
    tuckTop: false,
    mirrorNeckBackUv: {
      neckJoinY: anatomy.neckJoinY,
      resolveGy(gy, sampleGx) {
        const dxNorm = Math.abs(sampleGx - anatomy.centerGx) / neckHalfGap;
        if (dxNorm >= 1) return gy;
        const frontRim = anatomy.minGy + neckDipSpan * (1 - Math.pow(dxNorm, 2.4));
        if (gy <= frontRim + 2) {
          // Reflect vertically below front neckline border into clean floral chest print
          return clamp(anatomy.neckJoinY + 3 + (anatomy.neckJoinY - gy), 0, gh - 2);
        }
        return gy;
      },
    },
    skipVertex: (gy, cosT, sinT, sampleGx) => {
      if (gy > anatomy.neckJoinY) return false;
      const dxNorm = Math.abs(sampleGx - anatomy.centerGx) / neckHalfGap;
      if (dxNorm >= 1) return false;
      if (sinT > 0.05) {
        const rimY = anatomy.minGy + neckDipSpan * (1 - Math.pow(dxNorm, 2.4));
        return gy < rimY;
      }
      if (sinT < -0.1) {
        const backRimY = anatomy.minGy + neckDipSpan * 0.25 * (1 - Math.pow(dxNorm, 2.0));
        return gy < backRimY;
      }
      return false;
    },
  });

  // 2. Left & Right 3D Bell Sleeves (when detected)
  for (const sleeve of [anatomy.leftSleeve, anatomy.rightSleeve]) {
    if (!sleeve) continue;
    appendEllipticalTube(mesh, {
      profile: sleeve,
      gw,
      gh,
      minGy: anatomy.minGy,
      spanY: anatomy.spanY,
      centerGx: anatomy.centerGx,
      pxPerGrid,
      worldH,
      radialSegments: 32,
      depthRatio: 0.88,
      maxDepth: maxLimbDepth,
      zCenterOffset: (p) => lerp(0.01, -0.015, p),
      zWave: (p, theta) => smoothstep(0.75, 1.0, p) * Math.cos(theta * 5) * 0.008,
      tuckBottom: true,
      tuckTop: false,
      depthScaleTop: 0.82,
    });
  }

  // 3. Left & Right Palazzo / Pant Legs (when lower split detected)
  for (const leg of [anatomy.leftLeg, anatomy.rightLeg]) {
    if (!leg) continue;
    appendEllipticalTube(mesh, {
      profile: leg,
      gw,
      gh,
      minGy: anatomy.minGy,
      spanY: anatomy.spanY,
      centerGx: anatomy.centerGx,
      pxPerGrid,
      worldH,
      radialSegments: 36,
      depthRatio: 0.84,
      maxDepth: maxLimbDepth * 1.15,
      zCenterOffset: (p) => lerp(-0.005, 0.012, p),
      zWave: (p, theta) => smoothstep(0.3, 1.0, p) * Math.cos(theta * 6) * 0.008,
      tuckBottom: true,
      tuckTop: false,
      depthScaleTop: 0.78,
    });
  }

  const positions = new Float32Array(mesh.posList);
  const uvs = new Float32Array(mesh.uvList);
  const indices = new Uint32Array(mesh.indexList);
  const normals = new Float32Array(positions.length);

  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3;
    const ib = indices[t + 1] * 3;
    const ic = indices[t + 2] * 3;
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const ux = positions[ib] - ax, uy = positions[ib + 1] - ay, uz = positions[ib + 2] - az;
    const vx = positions[ic] - ax, vy = positions[ic + 1] - ay, vz = positions[ic + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
    normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
    normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len;
    normals[i + 1] /= len;
    normals[i + 2] /= len;
  }

  const lowerPrompt = String(texturePrompt || '').toLowerCase();
  const roughnessFactor =
    lowerPrompt.includes('silk') || lowerPrompt.includes('satin') || lowerPrompt.includes('glossy')
      ? 0.35
      : 0.78;
  const texture = buildCleanGarmentTexture(decoded, mask, gw, gh);

  return packGlb({
    positions,
    normals,
    uvs,
    indices,
    textureBuffer: texture.buffer,
    textureMimeType: texture.mimeType,
    materialExtras: { roughnessFactor, metallicFactor: 0 },
  });
}

/**
 * Extracts the primary baseColorTexture image from a GLB buffer.
 */
export function extractBaseColorTextureFromGlb(glbBuffer) {
  inspectGlb(glbBuffer);
  const jsonLen = glbBuffer.readUInt32LE(12);
  const gltf = JSON.parse(glbBuffer.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;
  const binBuf = glbBuffer.subarray(binOffset);

  const image = gltf.images?.[0];
  if (!image || typeof image.bufferView !== 'number') {
    throw new Error('This 3D model does not have an embedded base texture to retexture.');
  }
  const bv = gltf.bufferViews?.[image.bufferView];
  if (!bv) {
    throw new Error('The 3D model texture buffer view is missing.');
  }
  const start = bv.byteOffset || 0;
  const buffer = Buffer.from(binBuf.subarray(start, start + bv.byteLength));
  const mimeType = sniffImageMime(buffer) || image.mimeType || 'image/png';
  return { buffer, mimeType };
}

/**
 * Replaces the primary embedded texture inside an existing GLB buffer without
 * modifying mesh geometry, vertices, or UV layouts.
 */
export function replaceBaseColorTextureInGlb(glbBuffer, newTextureBuffer, newMimeType = 'image/png') {
  inspectGlb(glbBuffer);
  const jsonLen = glbBuffer.readUInt32LE(12);
  const gltf = JSON.parse(glbBuffer.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;
  const oldBin = glbBuffer.subarray(binOffset);

  const image = gltf.images?.[0];
  if (!image || typeof image.bufferView !== 'number') {
    throw new Error('This 3D model has no embedded texture slot.');
  }
  const targetBvIndex = image.bufferView;
  image.mimeType = newMimeType;

  // Rebuild bufferViews cleanly preserving all mesh/geometry buffers untouched
  const newChunks = [];
  let cursor = 0;
  for (let i = 0; i < gltf.bufferViews.length; i += 1) {
    const bv = gltf.bufferViews[i];
    const chunk =
      i === targetBvIndex
        ? Buffer.from(newTextureBuffer)
        : Buffer.from(oldBin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
    bv.byteOffset = cursor;
    bv.byteLength = chunk.length;
    newChunks.push(chunk);
    const padding = pad4(chunk.length);
    if (padding) newChunks.push(Buffer.alloc(padding));
    cursor += chunk.length + padding;
  }

  const newBin = Buffer.concat(newChunks);
  if (gltf.buffers?.[0]) gltf.buffers[0].byteLength = newBin.length;

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonRaw.length);
  const jsonChunk = Buffer.alloc(jsonRaw.length + jsonPad, 0x20);
  jsonRaw.copy(jsonChunk);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + newBin.length;
  const out = Buffer.alloc(totalLength);
  out.write('glTF', 0, 4, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLength, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(out, 20);

  const newBinHeader = 20 + jsonChunk.length;
  out.writeUInt32LE(newBin.length, newBinHeader);
  out.writeUInt32LE(0x004e4942, newBinHeader + 4);
  newBin.copy(out, newBinHeader + 8);
  return out;
}
