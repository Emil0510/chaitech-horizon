import * as THREE from 'three';
import type { Track } from '../track/geometry';
import { CAR } from '../sim/tempPhysics';

// Debug overlay (toggle with the ` key): waypoints, centre line, checkpoint gates,
// road edges and collision barrier lines.
function loop(track: Track, offset: number, color: number, y = 0.15) {
  const pts = track.samples.map((p) => new THREE.Vector3(p.x - p.tz * offset, y, p.z + p.tx * offset));
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, depthTest: false }),
  );
}

export function buildDebugOverlay(track: Track): THREE.Group {
  const g = new THREE.Group();
  g.name = 'debug';
  g.visible = false;
  g.renderOrder = 999;
  const hw = track.halfWidth;
  const barrier = hw + CAR.barrierMargin - CAR.carRadius;
  g.add(loop(track, 0, 0xffffff));
  g.add(loop(track, hw, 0xffaa00), loop(track, -hw, 0xffaa00));
  g.add(loop(track, barrier, 0xff2255), loop(track, -barrier, 0xff2255));

  const wpGeo = new THREE.SphereGeometry(0.6, 10, 8);
  const wpMat = new THREE.MeshBasicMaterial({ color: 0xffee00, depthTest: false });
  for (const w of track.def.waypoints) {
    const s = new THREE.Mesh(wpGeo, wpMat);
    s.position.set(w.x, 0.6, w.z);
    g.add(s);
  }

  track.gateSamples.forEach((si, i) => {
    const p = track.samples[si];
    const a = new THREE.Vector3(p.x + p.tz * hw, 0.2, p.z - p.tx * hw);
    const b = new THREE.Vector3(p.x - p.tz * hw, 0.2, p.z + p.tx * hw);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([a, b]),
      new THREE.LineBasicMaterial({ color: i === 0 ? 0x00ff66 : 0x00ccff, depthTest: false }),
    );
    g.add(line);
    // gate number label
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = i === 0 ? '#00ff66' : '#00ccff';
    ctx.font = 'bold 44px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i), 32, 34);
    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }),
    );
    label.position.set(p.x, 3, p.z);
    label.scale.setScalar(2.5);
    g.add(label);
  });
  return g;
}
