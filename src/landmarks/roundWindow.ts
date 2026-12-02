import * as THREE from 'three';

/**
 * 圆窗（月洞窗）：贴在墙面外 6 厘米的深色格子圆窗 + 一圈石框（环）。
 * 花港观鱼碑亭（二我轩 1911、布里斯托 Ar01-005：每面墙当中一个圆窗，窗框浅色）。
 * 原点在窗心，窗面朝 +z；调用方把它放到墙的外皮上（离墙 ≥ 5 厘米，不叠面）。
 */
export function createRoundWindow(r = 0.45): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#1a120d';
  x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#6a4a36';
  x.lineWidth = 4;
  for (let k = 8; k < 128; k += 20) {
    x.beginPath(); x.moveTo(k, 0); x.lineTo(k, 128); x.stroke();
    x.beginPath(); x.moveTo(0, k); x.lineTo(128, k); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const pane = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
  pane.position.z = 0.06;
  const frame = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.07, 6, 32), new THREE.MeshStandardMaterial({ color: '#b9b3a4', roughness: 0.9 }));
  frame.position.z = 0.06;
  g.add(pane, frame);
  return g;
}
