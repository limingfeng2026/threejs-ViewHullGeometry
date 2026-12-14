import test from 'node:test';
import assert from 'node:assert';
import { createCanvas as napiCanvas } from '@napi-rs/canvas';
import { ViewHullGeometry, maskOf, signedField, voxelField, surfaceNets, signedVolume } from '../src/ViewHullGeometry.js';

// Front/side/top silhouettes drawn with plain fills, one file to keep the fixtures honest.
function views(painter, size = 128) {
	const out = {};
	for (const name of ['front', 'side', 'top']) {
		const c = napiCanvas(size, size);
		const ctx = c.getContext('2d');
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, size, size);
		ctx.fillStyle = '#111';
		painter(ctx, name, size);
		out[name] = c;
	}
	return out;
}

function edgeUse(geo) {
	const idx = geo.getIndex().array;
	const pos = geo.getAttribute('position').array;
	const seen = new Map();
	for (let i = 0; i < idx.length; i += 3) {
		const t = [idx[i], idx[i + 1], idx[i + 2]];
		for (let e = 0; e < 3; e++) {
			const a = t[e], b = t[(e + 1) % 3];
			const key = a < b ? `${a}_${b}` : `${b}_${a}`;
			seen.set(key, (seen.get(key) || 0) + 1);
		}
	}
	let open = 0;
	for (const v of seen.values()) if (v !== 2) open++;
	return { open, edges: seen.size, verts: pos.length / 3 };
}

test('mask prefers brightness on an opaque white background', () => {
	const c = napiCanvas(64, 64);
	const ctx = c.getContext('2d');
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, 64, 64);
	ctx.fillStyle = '#000';
	ctx.fillRect(16, 16, 32, 32);
	const m = maskOf(c, 0.5);
	assert.equal(m.m[32 * 64 + 32], 1);
	assert.equal(m.m[2 * 64 + 2], 0);
});

test('signed field is positive inside and negative outside', () => {
	const c = napiCanvas(64, 64);
	const ctx = c.getContext('2d');
	ctx.clearRect(0, 0, 64, 64);
	ctx.fillStyle = '#000';
	ctx.beginPath();
	ctx.arc(32, 32, 20, 0, Math.PI * 2);
	ctx.fill();
	const f = signedField(maskOf(c, 0.5));
	assert.ok(f.f[32 * 64 + 32] > 0, 'centre inside');
	assert.ok(f.f[1 * 64 + 1] < 0, 'corner outside');
});

test('three views of a sphere produce a closed manifold', () => {
	const g = new ViewHullGeometry(views((ctx, name, s) => {
		const r = name === 'side' ? s * 0.28 : s * 0.34;
		ctx.beginPath();
		ctx.arc(s / 2, s / 2, r, 0, Math.PI * 2);
		ctx.fill();
	}), { resolution: 56, smooth: 1 });
	assert.ok(g.userData.triangles > 500, `tris=${g.userData.triangles}`);
	const { open } = edgeUse(g);
	assert.equal(open, 0, 'every edge is shared by exactly two triangles');
	const vol = signedVolume(g.getAttribute('position').array, g.getIndex().array);
	assert.ok(vol > 0, 'outward winding');
});

test('silhouette intersection is narrower than any single view', () => {
	const g = new ViewHullGeometry(views((ctx, name, s) => {
		ctx.beginPath();
		ctx.ellipse(s / 2, s / 2, s * 0.4, name === 'top' ? s * 0.2 : s * 0.3, 0, 0, Math.PI * 2);
		ctx.fill();
	}), { resolution: 64, smooth: 2, size: 2 });
	const { width, depth, height } = g.userData;
	assert.ok(Math.abs(height - 2) < 1e-6, 'size drives height');
	assert.ok(depth < width, `depth ${depth} < width ${width}`);
});

test('a silhouette with a hole keeps the hole', () => {
	const g = new ViewHullGeometry(views((ctx, name, s) => {
		if (name !== 'front') { ctx.fillRect(s * 0.2, s * 0.2, s * 0.6, s * 0.6); return; }
		// A square ring: the through-hole must survive the intersection.
		ctx.fillRect(s * 0.2, s * 0.2, s * 0.6, s * 0.6);
		ctx.save();
		ctx.globalCompositeOperation = 'destination-out';
		ctx.beginPath();
		ctx.arc(s / 2, s / 2, s * 0.15, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}), { resolution: 72, smooth: 0 });
	const { open } = edgeUse(g);
	assert.equal(open, 0, 'hole is still watertight');
	assert.ok(g.userData.triangles > 300);
});

test('empty silhouettes produce an empty geometry instead of NaN', () => {
	const g = new ViewHullGeometry(views((ctx, name, s) => {
		if (name === 'front') ctx.fillRect(s * 0.1, s * 0.1, s * 0.3, s * 0.3);
	}), { resolution: 32 });
	assert.equal(g.userData.triangles, 0);
	assert.equal(g.getAttribute('position'), undefined);
});

test('resolution changes the triangle budget', () => {
	const v = views((ctx, name, s) => {
		ctx.beginPath();
		ctx.arc(s / 2, s / 2, s * 0.34, 0, Math.PI * 2);
		ctx.fill();
	});
	const low = new ViewHullGeometry(v, { resolution: 40, smooth: 1 });
	const high = new ViewHullGeometry(v, { resolution: 88, smooth: 1 });
	assert.ok(high.userData.triangles > low.userData.triangles * 2);
});

test('surface nets runs on a hand-made field', () => {
	const n = 16;
	const F = new Float32Array(n * n * n);
	for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
		const d = Math.hypot(i - 7.5, j - 7.5, k - 7.5);
		F[(k * n + j) * n + i] = 5 - d;
	}
	const { verts, tris } = surfaceNets(F, n, 0);
	assert.ok(verts.length > 0 && tris.length > 0);
	assert.equal(tris.length % 3, 0);
});

test('voxel field is negative outside the shared silhouette', () => {
	const v = views((ctx, name, s) => { ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.3, 0, Math.PI * 2); ctx.fill(); });
	const f = [v.front, v.side, v.top].map(c => signedField(maskOf(c, 0.5)));
	const n = 12;
	const F = voxelField(f[0], f[1], f[2], n);
	assert.ok(F[(6 * n + 6) * n + 6] > 0, 'centre is inside');
	assert.ok(F[0] < 0, 'corner is outside');
});
test('a non-zero shell turns the hull into a wall', () => {
	const v = views((ctx, name, s) => { ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.36, 0, Math.PI * 2); ctx.fill(); });
	const solid = new ViewHullGeometry(v, { resolution: 56, smooth: 1, size: 1.9 });
	const hollow = new ViewHullGeometry(v, { resolution: 56, smooth: 1, shell: 0.08, size: 1.9 });
	assert.ok(hollow.userData.triangles > solid.userData.triangles, 'inner wall adds faces');
	const { open } = edgeUse(hollow);
	assert.equal(open, 0, 'shell is watertight');
	assert.ok(Math.abs(hollow.userData.width - solid.userData.width) < 0.02, 'outer size is unchanged');
});
