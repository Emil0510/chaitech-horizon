import * as THREE from 'three';
import { CAR, type Track } from '@chaitech/shared';

// Debug overlay (toggle with the ` key): waypoints, centre line, checkpoint gates,
// road edges and the collision barrier (where the car's centre gets clamped).
function loop(track: Track, offset: number, color: number, y = 0.15) {
  const pts = track.samples.map((p) => new THREE.Vector3(p.x - p.tz * offset, y, p.z + p.tx * offset));
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, depthTest: false }),
  );
}

function label(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.font = 'bold 44px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 32, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  sprite.scale.setScalar(2.5);
  return sprite;
}

export function buildDebugOverlay(track: Track): THREE.Group {
  const g = new THREE.Group();
  g.name = 'debug';
  g.visible = false;
  g.renderOrder = 999;
  const hw = track.halfWidth;
  const barrier = track.barrierDist - CAR.radius;
  g.add(loop(track, 0, 0xffffff));
  g.add(loop(track, hw, 0xffaa00), loop(track, -hw, 0xffaa00));
  g.add(loop(track, barrier, 0xff2255), loop(track, -barrier, 0xff2255));

  const wpGeo = new THREE.SphereGeometry(0.6, 10, 8);
  const wpMat = new THREE.MeshBasicMaterial({ color: 0xffee00, depthTest: false });
  for (const [x, z] of track.def.waypoints) {
    const s = new THREE.Mesh(wpGeo, wpMat);
    s.position.set(x, 0.6, z);
    g.add(s);
  }

  for (const gate of track.gates) {
    const color = gate.index === 0 ? 0x00ff66 : 0x00ccff;
    const h = gate.halfLength;
    const a = new THREE.Vector3(gate.x + gate.tz * h, 0.2, gate.z - gate.tx * h);
    const b = new THREE.Vector3(gate.x - gate.tz * h, 0.2, gate.z + gate.tx * h);
    g.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, b]),
        new THREE.LineBasicMaterial({ color, depthTest: false }),
      ),
    );
    const l = label(String(gate.index), gate.index === 0 ? '#00ff66' : '#00ccff');
    l.position.set(gate.x, 3, gate.z);
    g.add(l);
  }

  // start grid slots
  const slotMat = new THREE.MeshBasicMaterial({ color: 0xff66ff, depthTest: false });
  for (const slot of track.grid) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 8), slotMat);
    m.rotation.order = 'YXZ';
    m.rotation.y = slot.heading;
    m.rotation.x = Math.PI / 2; // cone tip points along heading (+z)
    m.position.set(slot.x, 0.6, slot.z);
    g.add(m);
  }
  return g;
}
