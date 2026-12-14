/**
 * ViewHullGeometry
 * Three orthographic silhouettes (front / side / top) in, one closed BufferGeometry out.
 * The volume is the intersection of the three extruded silhouettes, meshed with surface nets.
 *
 *   new ViewHullGeometry({ front, side, top }, { resolution: 96, smooth: 2 });
 */
import {
	BufferAttribute,
	BufferGeometry,
	Vector3
} from 'three';

function createCanvas(w, h) {
	if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
	if (typeof document !== 'undefined') {
		const c = document.createElement('canvas');
		c.width = w;
		c.height = h;
		return c;
	}
	throw new Error('ViewHullGeometry: needs OffscreenCanvas or a DOM canvas');
}

// Silhouette -> 0/1 mask. Alpha wins when the image is transparent, darkness wins otherwise.
function maskOf(src, threshold, invert) {
	const w = src.width, h = src.height;
	if (!w || !h) throw new Error('ViewHullGeometry: every view needs a width and height');
	const data = src.getContext('2d').getImageData(0, 0, w, h).data;
	const total = w * h;
	let seeThrough = 0;
	for (let i = 3; i < data.length; i += 4) if (data[i] < 250) seeThrough++;
	const useAlpha = seeThrough > total * 0.01;
	const m = new Uint8Array(total);
	for (let i = 0; i < total; i++) {
		const a = data[i * 4 + 3] / 255;
		const lum = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
		// Opaque exports are usually dark art on white paper, so invert the brightness there.
		let v = useAlpha ? a : 1 - lum;
		if (invert) v = 1 - v;
		m[i] = v > threshold ? 1 : 0;
	}
	return { m, w, h };
}

// Exact Euclidean distance to the region boundary (Felzenszwalb's separable transform).
// A chamfer approximation leaves diamond-shaped ripples in the field, which show up as ribs on the mesh.
function edt1d(f, n, d, v, z) {
	const INF = 1e20;
	let k = 0;
	v[0] = 0;
	z[0] = -INF;
	z[1] = INF;
	for (let q = 1; q < n; q++) {
		let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
		while (s <= z[k]) {
			k--;
			s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
		}
		k++;
		v[k] = q;
		z[k] = s;
		z[k + 1] = INF;
	}
	k = 0;
	for (let q = 0; q < n; q++) {
		while (z[k + 1] < q) k++;
		const dq = q - v[k];
		d[q] = dq * dq + f[v[k]];
	}
}

function edt(region, w, h) {
	const INF = 1e20;
	const grid = new Float64Array(w * h);
	for (let i = 0; i < w * h; i++) grid[i] = region[i] ? 0 : INF;
	const n = Math.max(w, h);
	const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
		edt1d(f, w, d, v, z);
		for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
	}
	for (let x = 0; x < w; x++) {
		for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
		edt1d(f, h, d, v, z);
		for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
	}
	const out = new Float32Array(w * h);
	for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(grid[i]);
	return out;
}

// Signed field in pixels: positive inside the silhouette, negative outside.
function signedField(mask) {
	const { m, w, h } = mask;
	// Distance to the boundary = distance to the nearest pixel of the other side.
	const other = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) other[i] = m[i] ? 0 : 1;
	const insideD = edt(other, w, h);
	const outsideD = edt(m, w, h);
	const f = new Float32Array(w * h);
	for (let i = 0; i < w * h; i++) {
		const v = Math.min(m[i] ? insideD[i] : outsideD[i], 4096);
		f[i] = m[i] ? v : -v;
	}
	// The EDT measures to the nearest pixel centre, so its level sets ripple once per pixel.
	// A light separable blur removes that lattice noise; without it vertical walls come out corrugated.
	return { f: blur(f, w, h, 0.9), w, h };
}

function blur(src, w, h, sigma) {
	const r = Math.max(1, Math.round(sigma * 2.5));
	const k = [];
	let sum = 0;
	for (let i = -r; i <= r; i++) {
		const v = Math.exp(-(i * i) / (2 * sigma * sigma));
		k.push(v);
		sum += v;
	}
	for (let i = 0; i < k.length; i++) k[i] /= sum;
	const tmp = new Float32Array(w * h);
	const out = new Float32Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			let acc = 0;
			for (let i = -r; i <= r; i++) {
				const xx = Math.min(w - 1, Math.max(0, x + i));
				acc += src[y * w + xx] * k[i + r];
			}
			tmp[y * w + x] = acc;
		}
	}
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			let acc = 0;
			for (let i = -r; i <= r; i++) {
				const yy = Math.min(h - 1, Math.max(0, y + i));
				acc += tmp[yy * w + x] * k[i + r];
			}
			out[y * w + x] = acc;
		}
	}
	return out;
}

// Bilinear sample of a 2D field at normalized coordinates u,v in 0..1.
function sample2D(field, u, v) {
	const { f, w, h } = field;
	const x = Math.min(w - 1.001, Math.max(0, u * (w - 1)));
	const y = Math.min(h - 1.001, Math.max(0, v * (h - 1)));
	const x0 = x | 0, y0 = y | 0;
	const tx = x - x0, ty = y - y0;
	const i = y0 * w + x0;
	const a = f[i], b = f[i + 1], c = f[i + w], d = f[i + w + 1];
	return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

// Signed field of the intersection of the three views, sampled on a voxel grid.
function voxelField(front, side, top, n) {
	const out = new Float32Array(n * n * n);
	const scale = Math.min(front.w, front.h, side.w, side.h, top.w, top.h) * 0.5;
	for (let k = 0; k < n; k++) {
		const z = (k + 0.5) / n;
		for (let j = 0; j < n; j++) {
			const y = 1 - (j + 0.5) / n;
			for (let i = 0; i < n; i++) {
				const x = (i + 0.5) / n;
				// Front looks along +Z (x,y), side along -X (z,y), top along -Y (x,z).
				const a = sample2D(front, x, y);
				const b = sample2D(side, z, y);
				const c = sample2D(top, x, z);
				out[(k * n + j) * n + i] = Math.min(a, b, c) / scale;
			}
		}
	}
	return out;
}

// Naive surface nets: one vertex per sign-changing cell, one quad per sign-changing grid edge.
function surfaceNets(F, n, iso) {
	const cellIndex = new Int32Array((n - 1) * (n - 1) * (n - 1)).fill(-1);
	const verts = [];
	const corner = [0, 0, 0, 0, 0, 0, 0, 0];
	const g = (i, j, k) => F[(k * n + j) * n + i] - iso;
	const CI = (i, j, k) => (k * (n - 1) + j) * (n - 1) + i;
	for (let k = 0; k < n - 1; k++) {
		for (let j = 0; j < n - 1; j++) {
			for (let i = 0; i < n - 1; i++) {
				corner[0] = g(i, j, k); corner[1] = g(i + 1, j, k);
				corner[2] = g(i + 1, j, k + 1); corner[3] = g(i, j, k + 1);
				corner[4] = g(i, j + 1, k); corner[5] = g(i + 1, j + 1, k);
				corner[6] = g(i + 1, j + 1, k + 1); corner[7] = g(i, j + 1, k + 1);
				let pos = 0, neg = 0;
				for (let c = 0; c < 8; c++) {
					if (corner[c] > 0) pos++; else neg++;
				}
				if (!pos || !neg) continue;
				// Average the crossings on the 12 edges of the cell.
				let sx = 0, sy = 0, sz = 0, cnt = 0;
				const px = [i, i + 1, i + 1, i, i, i + 1, i + 1, i, i, i + 1, i + 1, i];
				const py = [j, j, j, j, j + 1, j + 1, j + 1, j + 1, j, j, j + 1, j + 1];
				const pz = [k, k, k + 1, k + 1, k, k, k + 1, k + 1, k, k, k, k + 1];
				const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
				for (let e = 0; e < 12; e++) {
					const a = edges[e][0], b = edges[e][1];
					const va = corner[a], vb = corner[b];
					if ((va > 0) === (vb > 0)) continue;
					const t = va / (va - vb);
					sx += px[a] + (px[b] - px[a]) * t;
					sy += py[a] + (py[b] - py[a]) * t;
					sz += pz[a] + (pz[b] - pz[a]) * t;
					cnt++;
				}
				if (!cnt) continue;
				cellIndex[CI(i, j, k)] = verts.length / 3;
				verts.push(sx / cnt, sy / cnt, sz / cnt);
			}
		}
	}
	const tris = [];
	const quad = (a, b, c, d, flip) => {
		if (a < 0 || b < 0 || c < 0 || d < 0) return;
		if (flip) tris.push(a, d, c, a, c, b);
		else tris.push(a, b, c, a, c, d);
	};
	// One quad per crossing edge, joining the four cells that share it.
	for (let k = 1; k < n - 1; k++) {
		for (let j = 1; j < n - 1; j++) {
			for (let i = 1; i < n - 1; i++) {
				const here = g(i, j, k) > 0;
				if (here !== (g(i + 1, j, k) > 0)) {
					quad(cellIndex[CI(i, j - 1, k - 1)], cellIndex[CI(i, j, k - 1)], cellIndex[CI(i, j, k)], cellIndex[CI(i, j - 1, k)], !here);
				}
				if (here !== (g(i, j + 1, k) > 0)) {
					quad(cellIndex[CI(i - 1, j, k - 1)], cellIndex[CI(i - 1, j, k)], cellIndex[CI(i, j, k)], cellIndex[CI(i, j, k - 1)], !here);
				}
				if (here !== (g(i, j, k + 1) > 0)) {
					quad(cellIndex[CI(i - 1, j - 1, k)], cellIndex[CI(i, j - 1, k)], cellIndex[CI(i, j, k)], cellIndex[CI(i - 1, j, k)], !here);
				}
			}
		}
	}
	return { verts: new Float32Array(verts), tris: new Uint32Array(tris), n };
}

// Signed volume tells us whether the winding ended up inside-out.
function signedVolume(pos, tris) {
	let v = 0;
	for (let i = 0; i < tris.length; i += 3) {
		const a = tris[i] * 3, b = tris[i + 1] * 3, c = tris[i + 2] * 3;
		const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
		const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
		const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
		v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
	}
	return v / 6;
}

// Trilinear sample of the voxel field, in grid coordinates.
function sample3D(F, n, x, y, z) {
	const cx = Math.min(n - 1.001, Math.max(0, x)), cy = Math.min(n - 1.001, Math.max(0, y)), cz = Math.min(n - 1.001, Math.max(0, z));
	const i0 = cx | 0, j0 = cy | 0, k0 = cz | 0;
	const tx = cx - i0, ty = cy - j0, tz = cz - k0;
	const at = (i, j, k) => F[(k * n + j) * n + i];
	const c00 = at(i0, j0, k0) * (1 - tx) + at(i0 + 1, j0, k0) * tx;
	const c10 = at(i0, j0 + 1, k0) * (1 - tx) + at(i0 + 1, j0 + 1, k0) * tx;
	const c01 = at(i0, j0, k0 + 1) * (1 - tx) + at(i0 + 1, j0, k0 + 1) * tx;
	const c11 = at(i0, j0 + 1, k0 + 1) * (1 - tx) + at(i0 + 1, j0 + 1, k0 + 1) * tx;
	return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
}

// Newton step along the field gradient: pulls every vertex onto the true iso-surface,
// which erases the blocky rings that voxel sampling leaves on near-vertical walls.
function projectOntoSurface(pos, F, n, rounds, iso) {
	const h = 0.75;
	for (let r = 0; r < rounds; r++) {
		for (let i = 0; i < pos.length; i += 3) {
			const x = pos[i], y = pos[i + 1], z = pos[i + 2];
			const f = sample3D(F, n, x, y, z) - iso;
			const gx = (sample3D(F, n, x + h, y, z) - sample3D(F, n, x - h, y, z)) / (2 * h);
			const gy = (sample3D(F, n, x, y + h, z) - sample3D(F, n, x, y - h, z)) / (2 * h);
			const gz = (sample3D(F, n, x, y, z + h) - sample3D(F, n, x, y, z - h)) / (2 * h);
			const g2 = gx * gx + gy * gy + gz * gz;
			if (g2 < 1e-8) continue;
			const k = (f / g2) * 0.8;
			pos[i] -= gx * k;
			pos[i + 1] -= gy * k;
			pos[i + 2] -= gz * k;
		}
	}
	return pos;
}

// Taubin λ/μ smoothing: the negative pass cancels the shrinking that plain Laplacian causes,
// which is what actually removes the voxel stair steps.
function relax(pos, tris, rounds, lambda = 0.5, mu = -0.53) {
	const n = pos.length / 3;
	if (!rounds || n === 0) return pos;
	const sum = new Float32Array(n * 3);
	const cnt = new Uint16Array(n);
	for (let i = 0; i < tris.length; i += 3) {
		for (let e = 0; e < 3; e++) {
			const a = tris[i + e], b = tris[i + (e + 1) % 3];
			sum[a * 3] += pos[b * 3]; sum[a * 3 + 1] += pos[b * 3 + 1]; sum[a * 3 + 2] += pos[b * 3 + 2];
			sum[b * 3] += pos[a * 3]; sum[b * 3 + 1] += pos[a * 3 + 1]; sum[b * 3 + 2] += pos[a * 3 + 2];
			cnt[a]++; cnt[b]++;
		}
	}
	const step = k => {
		for (let i = 0; i < n; i++) {
			if (!cnt[i]) continue;
			pos[i * 3] += (sum[i * 3] / cnt[i] - pos[i * 3]) * k;
			pos[i * 3 + 1] += (sum[i * 3 + 1] / cnt[i] - pos[i * 3 + 1]) * k;
			pos[i * 3 + 2] += (sum[i * 3 + 2] / cnt[i] - pos[i * 3 + 2]) * k;
		}
	};
	for (let r = 0; r < rounds; r++) {
		// Recompute neighbours each round, the positions just moved.
		sum.fill(0);
		cnt.fill(0);
		for (let i = 0; i < tris.length; i += 3) {
			for (let e = 0; e < 3; e++) {
				const a = tris[i + e], b = tris[i + (e + 1) % 3];
				sum[a * 3] += pos[b * 3]; sum[a * 3 + 1] += pos[b * 3 + 1]; sum[a * 3 + 2] += pos[b * 3 + 2];
				sum[b * 3] += pos[a * 3]; sum[b * 3 + 1] += pos[a * 3 + 1]; sum[b * 3 + 2] += pos[a * 3 + 2];
				cnt[a]++; cnt[b]++;
			}
		}
		step(lambda);
		sum.fill(0);
		cnt.fill(0);
		for (let i = 0; i < tris.length; i += 3) {
			for (let e = 0; e < 3; e++) {
				const a = tris[i + e], b = tris[i + (e + 1) % 3];
				sum[a * 3] += pos[b * 3]; sum[a * 3 + 1] += pos[b * 3 + 1]; sum[a * 3 + 2] += pos[b * 3 + 2];
				sum[b * 3] += pos[a * 3]; sum[b * 3 + 1] += pos[a * 3 + 1]; sum[b * 3 + 2] += pos[a * 3 + 2];
				cnt[a]++; cnt[b]++;
			}
		}
		step(mu);
	}
	return pos;
}

// Centre, scale to `size` and lay down a planar UV per dominant face axis.
function finish(pos, tris, o) {
	let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
	for (let i = 0; i < pos.length; i += 3) {
		minX = Math.min(minX, pos[i]); maxX = Math.max(maxX, pos[i]);
		minY = Math.min(minY, pos[i + 1]); maxY = Math.max(maxY, pos[i + 1]);
		minZ = Math.min(minZ, pos[i + 2]); maxZ = Math.max(maxZ, pos[i + 2]);
	}
	const h = Math.max(1e-6, maxY - minY);
	const s = o.size / h;
	const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
	const w = (maxX - minX) * s, d = (maxZ - minZ) * s;
	for (let i = 0; i < pos.length; i += 3) {
		pos[i] = (pos[i] - cx) * s;
		pos[i + 1] = (pos[i + 1] - cy) * s;
		pos[i + 2] = (pos[i + 2] - cz) * s;
	}
	const geo = new BufferGeometry();
	const uv = new Float32Array((pos.length / 3) * 2);
	geo.setAttribute('position', new BufferAttribute(pos, 3));
	for (let i = 0, n = pos.length / 3; i < n; i++) {
		uv[i * 2] = (pos[i * 3] / Math.max(1e-6, w)) + 0.5;
		uv[i * 2 + 1] = (pos[i * 3 + 1] / Math.max(1e-6, o.size)) + 0.5;
	}
	geo.setAttribute('uv', new BufferAttribute(uv, 2));
	geo.setIndex(new BufferAttribute(tris, 1));
	geo.computeVertexNormals();
	// Averaging the normals over the neighbourhood hides the last of the voxel ripple,
	// which otherwise shows up as ribs under a tight specular.
	for (let pass = 0; pass < 2; pass++) {
		const nAttr = geo.getAttribute('normal');
		const arr = nAttr.array;
		const acc = new Float32Array(arr.length);
		const cnt = new Uint16Array(pos.length / 3);
		for (let i = 0; i < tris.length; i += 3) {
			for (let e = 0; e < 3; e++) {
				const a = tris[i + e], b = tris[i + (e + 1) % 3];
				for (let k = 0; k < 3; k++) {
					acc[a * 3 + k] += arr[b * 3 + k];
					acc[b * 3 + k] += arr[a * 3 + k];
				}
				cnt[a]++; cnt[b]++;
			}
		}
		for (let i = 0; i < cnt.length; i++) {
			if (!cnt[i]) continue;
			for (let k = 0; k < 3; k++) arr[i * 3 + k] = arr[i * 3 + k] * 0.5 + (acc[i * 3 + k] / cnt[i]) * 0.5;
			const l = Math.hypot(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]) || 1;
			arr[i * 3] /= l; arr[i * 3 + 1] /= l; arr[i * 3 + 2] /= l;
		}
		nAttr.needsUpdate = true;
	}
	geo.userData = {
		vertices: pos.length / 3,
		triangles: tris.length / 3,
		width: w,
		height: o.size,
		depth: d,
		resolution: o.resolution
	};
	return geo;
}

function norm(o) {
	return {
		resolution: o.resolution == null ? 96 : Math.max(24, Math.min(256, Math.round(o.resolution))),
		threshold: o.threshold == null ? 0.5 : o.threshold,
		smooth: o.smooth == null ? 2 : Math.max(0, Math.round(o.smooth)),
		size: o.size == null ? 1 : o.size,
		iso: 0,
		invert: !!o.invert,
		shell: o.shell == null ? 0 : Math.max(0, o.shell)
	};
}

export class ViewHullGeometry extends BufferGeometry {

	constructor(views, parameters = {}) {
		super();
		if (!views || !views.front || !views.side || !views.top) {
			throw new Error('ViewHullGeometry: pass { front, side, top } canvases or images');
		}
		const o = norm(parameters);
		const front = signedField(maskOf(views.front, o.threshold, o.invert));
		const side = signedField(maskOf(views.side, o.threshold, o.invert));
		const top = signedField(maskOf(views.top, o.threshold, o.invert));
		const n = o.resolution;
		const F = voxelField(front, side, top, n);
		// A non-zero shell keeps only the outer wall: the band 0 < F < t becomes the inside.
		if (o.shell > 0) {
			const t = (2 * o.shell) / o.size;
			for (let i = 0; i < F.length; i++) F[i] = Math.min(F[i], t - F[i]);
		}
		const { verts, tris } = surfaceNets(F, n, o.iso);
		if (!tris.length) {
			this.userData = { vertices: 0, triangles: 0, empty: true };
			return;
		}
		const pos = projectOntoSurface(relax(verts.slice(), tris, o.smooth), F, n, 2, o.iso);
		if (signedVolume(pos, tris) < 0) {
			for (let i = 0; i < tris.length; i += 3) {
				const t = tris[i + 1];
				tris[i + 1] = tris[i + 2];
				tris[i + 2] = t;
			}
		}
		const geo = finish(pos, tris, o);
		this.copy(geo);
		this.type = 'ViewHullGeometry';
		this.parameters = { resolution: o.resolution, threshold: o.threshold, smooth: o.smooth, size: o.size, invert: o.invert, shell: o.shell };
		this.userData = geo.userData;
	}

}

export default ViewHullGeometry;
export { createCanvas, maskOf, signedField, voxelField, surfaceNets, signedVolume, sample3D, projectOntoSurface };
export const _v = Vector3;