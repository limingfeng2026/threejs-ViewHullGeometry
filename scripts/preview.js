// Software preview: no WebGL needed, so the cloud VM can still show the mesh.
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { drawHousing } from '../examples/housing.js';
import { ViewHullGeometry } from '../src/ViewHullGeometry.js';

const W = 1000, H = 720;
const cvs = { front: createCanvas(256, 256), side: createCanvas(256, 256), top: createCanvas(256, 256) };
drawHousing(cvs, 256);
const geo = new ViewHullGeometry(cvs, { resolution: Number(process.argv[2] || 112), smooth: 2, size: 1.9, shell: Number(process.argv[3] || 0) });
const pos = geo.getAttribute('position').array;
const nrm = geo.getAttribute('normal').array;
const idx = geo.getIndex().array;

const clip = Number(process.argv[4] || 0);
const eye = [1.55, 1.15, 1.85], at = [0, -0.02, 0], up = [0, 1, 0];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const fwd = unit(sub(at, eye));
const right = unit(cross(fwd, up));
const upv = cross(right, fwd);
const fov = 0.72;
const project = p => {
	const d = sub(p, eye);
	const z = dot(d, fwd);
	if (z <= 0.05) return null;
	const x = dot(d, right) / (z * fov);
	const y = dot(d, upv) / (z * fov);
	return [(x * 0.5 + 0.5) * W, (0.5 - y * 0.5 * (W / H)) * H, z];
};

const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
const bg = ctx.createLinearGradient(0, 0, W, H);
bg.addColorStop(0, '#0d131c');
bg.addColorStop(1, '#070a0f');
ctx.fillStyle = bg;
ctx.fillRect(0, 0, W, H);

const img = ctx.getImageData(0, 0, W, H);
const buf = img.data;
const zbuf = new Float32Array(W * H).fill(Infinity);
const light = unit([0.55, 0.8, 0.45]);
const fill = unit([-0.6, -0.25, -0.5]);

for (let i = 0; i < idx.length; i += 3) {
	const ids = [idx[i], idx[i + 1], idx[i + 2]];
	const Wp = ids.map(id => [pos[id * 3], pos[id * 3 + 1], pos[id * 3 + 2]]);
	const P = Wp.map(project);
	if (P.some(p => !p)) continue;
	const n = unit([0, 1, 2].map(k => (nrm[ids[0] * 3 + k] + nrm[ids[1] * 3 + k] + nrm[ids[2] * 3 + k]) / 3));
	const lam = Math.max(0, dot(n, light));
	const rimL = Math.max(0, dot(n, fill)) * 0.35;
	const spec = Math.pow(Math.max(0, dot(n, unit([dot(light, right), dot(light, upv), -dot(light, fwd)]))), 26) * 0.6;
	const shade = 0.16 + lam * 0.78 + rimL + spec;
	const col = [Math.min(255, 118 * shade + 26), Math.min(255, 142 * shade + 30), Math.min(255, 178 * shade + 44)];
	const minX = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0])));
	const maxX = Math.min(W - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
	const minY = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1])));
	const maxY = Math.min(H - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
	const [x0, y0] = P[0], [x1, y1] = P[1], [x2, y2] = P[2];
	const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
	if (Math.abs(area) < 1e-9) continue;
	for (let y = minY; y <= maxY; y++) {
		for (let x = minX; x <= maxX; x++) {
			const px = x + 0.5, py = y + 0.5;
			const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
			const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
			const w2 = 1 - w0 - w1;
			if (w0 < 0 || w1 < 0 || w2 < 0) continue;
			// Half-section for the preview only: drop everything in front of the cut plane.
			if (clip && (w0 * Wp[0][0] + w1 * Wp[1][0] + w2 * Wp[2][0]) > 0) continue;
			const z = w0 * P[0][2] + w1 * P[1][2] + w2 * P[2][2];
			const o = y * W + x;
			if (z >= zbuf[o]) continue;
			zbuf[o] = z;
			buf[o * 4] = col[0];
			buf[o * 4 + 1] = col[1];
			buf[o * 4 + 2] = col[2];
			buf[o * 4 + 3] = 255;
		}
	}
}
ctx.putImageData(img, 0, 0);
ctx.fillStyle = '#8ba0ba';
ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
ctx.fillText(`${geo.userData.triangles.toLocaleString()} triangles · resolution ${geo.userData.resolution} · watertight · surface nets · shell ${process.argv[3] || 0}`, 18, H - 18);
writeFileSync(new URL('../preview.png', import.meta.url), canvas.toBuffer('image/png'));
console.log('preview.png', geo.userData);