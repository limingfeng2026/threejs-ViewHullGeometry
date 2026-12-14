// Software preview: no WebGL needed, so the cloud VM can still show the mesh.
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { drawHousing } from '../examples/housing.js';
import { drawFigure } from '../examples/figure.js';
import { ViewHullGeometry } from '../src/ViewHullGeometry.js';

const W = 1000, H = 720;
const cvs = { front: createCanvas(256, 256), side: createCanvas(256, 256), top: createCanvas(256, 256) };
const preset = process.argv[5] || 'housing';
(preset === 'figure' ? drawFigure : preset === 'sphere' ? ((c) => {
	for (const k of ['front', 'side', 'top']) {
		const x = c[k].getContext('2d');
		x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256);
		x.fillStyle = '#111'; x.beginPath(); x.arc(128, 128, 86, 0, 7); x.fill();
	}
}) : drawHousing)(cvs, 256);
const geo = new ViewHullGeometry(cvs, { resolution: Number(process.argv[2] || 112), smooth: Number(process.env.SMOOTH || 2), size: 1.9, shell: Number(process.argv[3] || 0) });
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
const half = unit([light[0] - fwd[0], light[1] - fwd[1], light[2] - fwd[2]]);
const fill = unit([-0.6, -0.25, -0.5]);

for (let i = 0; i < idx.length; i += 3) {
	const ids = [idx[i], idx[i + 1], idx[i + 2]];
	const Wp = ids.map(id => [pos[id * 3], pos[id * 3 + 1], pos[id * 3 + 2]]);
	const P = Wp.map(project);
	if (P.some(p => !p)) continue;
	// Per-vertex normals, interpolated per pixel: flat shading would show every triangle.
	const N = ids.map(id => unit([nrm[id * 3], nrm[id * 3 + 1], nrm[id * 3 + 2]]));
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
			const nx = w0 * N[0][0] + w1 * N[1][0] + w2 * N[2][0];
			const ny = w0 * N[0][1] + w1 * N[1][1] + w2 * N[2][1];
			const nz = w0 * N[0][2] + w1 * N[1][2] + w2 * N[2][2];
			const nl = Math.hypot(nx, ny, nz) || 1;
			const lam = Math.max(0, (nx * light[0] + ny * light[1] + nz * light[2]) / nl);
			const rimL = Math.max(0, (nx * fill[0] + ny * fill[1] + nz * fill[2]) / nl) * 0.35;
			const sp = Math.max(0, (nx * half[0] + ny * half[1] + nz * half[2]) / nl);
			const shade = 0.18 + lam * 0.76 + rimL + Math.pow(sp, 30) * 0.5;
			zbuf[o] = z;
			buf[o * 4] = Math.min(255, 112 * shade + 28);
			buf[o * 4 + 1] = Math.min(255, 138 * shade + 34);
			buf[o * 4 + 2] = Math.min(255, 176 * shade + 50);
			buf[o * 4 + 3] = 255;
		}
	}
}
ctx.putImageData(img, 0, 0);
ctx.fillStyle = '#8ba0ba';
ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
ctx.fillText(`${geo.userData.triangles.toLocaleString()} triangles · resolution ${geo.userData.resolution} · ${preset} · watertight · shell ${process.argv[3] || 0}`, 18, H - 18);
writeFileSync(new URL('../preview.png', import.meta.url), canvas.toBuffer('image/png'));
console.log('preview.png', geo.userData);