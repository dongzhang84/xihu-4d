import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** 景点：双击落在 radius 以内就飞到它的预设视角 */
export interface Landmark {
  name: string;
  /** 判断“点中了”的中心和半径（米，只看水平距离） */
  x: number;
  z: number;
  radius: number;
  /** 只在拉近时才能点中（判定半径不随距离放大），比如紧挨着断桥的碑亭 */
  nearOnly?: boolean;
  /** 预设视角 */
  view: { position: THREE.Vector3; target: THREE.Vector3 };
}

export interface NavigatorOptions {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  dom: HTMLElement;
  /** 地面高度（水下取 0，即水面） */
  heightAt(x: number, z: number): number;
  /** 需要精确点中的小物件（桥、塔、亭），树不参与 */
  pickables: THREE.Object3D[];
  landmarks: Landmark[];
  /** 全景视角：双击天空时回到这里 */
  overview: { position: THREE.Vector3; target: THREE.Vector3 };
  /** 有地形的范围；落点在范围外（远处只有雾里的平地）当作双击天空 */
  bounds: { x0: number; x1: number; z0: number; z1: number };
  onArrive?(name: string | null): void;
}

/**
 * 双击导航：双击地面上的景点飞到景点，双击别处以该点为中心拉近，双击天空回全景。
 * 地面求交不用射线检测整个地形网格（几十万个三角形，还有几万棵树），而是沿视线在高度场上步进再二分。
 */
export class Navigator {
  private fly: {
    p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3;
    start: number; dur: number; name: string | null;
  } | null = null;
  private raycaster = new THREE.Raycaster();

  constructor(private o: NavigatorOptions) {
    o.dom.addEventListener('dblclick', (e) => this.onDblClick(e));
  }

  /** 正在飞（?stream 后台补景点时，飞行中先不补，2026-12-07） */
  get flying(): boolean { return this.fly !== null; }

  /** 每帧调用；飞行中返回 true */
  update(now: number): boolean {
    const f = this.fly;
    if (!f) return false;
    const k = Math.min(1, (now - f.start) / f.dur);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    this.o.camera.position.lerpVectors(f.p0, f.p1, e);
    this.o.controls.target.lerpVectors(f.t0, f.t1, e);
    if (k >= 1) {
      this.fly = null;
      this.o.controls.enabled = true;
      this.o.onArrive?.(f.name);
    }
    return true;
  }

  flyTo(position: THREE.Vector3, target: THREE.Vector3, name: string | null = null) {
    const p0 = this.o.camera.position.clone(), t0 = this.o.controls.target.clone();
    const dist = p0.distanceTo(position) + t0.distanceTo(target);
    this.fly = {
      p0, t0, p1: position.clone(), t1: target.clone(),
      start: performance.now(),
      // 距离越远飞得越久，但控制在 0.8–2.5 秒
      dur: THREE.MathUtils.clamp(600 + Math.sqrt(dist) * 25, 800, 2500),
      name,
    };
    this.o.controls.enabled = false;
  }

  private onDblClick(e: MouseEvent) {
    const rect = this.o.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.o.camera);
    const ray = this.raycaster.ray;

    let hit = this.groundHit(ray);
    const objs = this.raycaster.intersectObjects(this.o.pickables, true);
    if (objs.length && (!hit || objs[0].distance < hit.distanceTo(ray.origin))) hit = objs[0].point;

    const b = this.o.bounds;
    if (hit && (hit.x < b.x0 || hit.x > b.x1 || hit.z < b.z0 || hit.z > b.z1)) hit = null;
    if (!hit) {
      this.flyTo(this.o.overview.position, this.o.overview.target, '全景');
      return;
    }
    // 双击哪里就拉近到哪里（2026-12-02 用户：全图都要能双击放大；原来点在景点范围里会飞到景点的预设机位，
    // 小瀛洲这种大景点的预设机位是远景，离得近时双击反而拉远）。景点预设机位只留给上面的标签
    // 普通地点：以它为中心拉近到原来距离的三分之一，方向不变，至少抬高 12°
    const cam = this.o.camera.position;
    const d = THREE.MathUtils.clamp(cam.distanceTo(hit) * 0.35, 5, 2500); // 最近拉到 5 米，保证每次都是往前推
    const dir = cam.clone().sub(hit).normalize();
    const minY = Math.sin(THREE.MathUtils.degToRad(12));
    if (dir.y < minY) {
      dir.y = minY;
      const h = Math.sqrt(1 - minY * minY), xz = Math.hypot(dir.x, dir.z) || 1;
      dir.x *= h / xz;
      dir.z *= h / xz;
    }
    this.flyTo(hit.clone().add(dir.multiplyScalar(d)), hit, null);
  }

  /** 视线和地面（含水面）的第一个交点 */
  private groundHit(ray: THREE.Ray): THREE.Vector3 | null {
    const ground = (x: number, z: number) => Math.max(this.o.heightAt(x, z), 0);
    const p = new THREE.Vector3();
    let tPrev = 0;
    for (let t = 1; t < 30000; t += Math.max(1, t * 0.01)) {
      ray.at(t, p);
      if (p.y < ground(p.x, p.z)) {
        // 二分细化
        let a = tPrev, b = t;
        for (let i = 0; i < 20; i++) {
          const m = (a + b) / 2;
          ray.at(m, p);
          if (p.y < ground(p.x, p.z)) b = m;
          else a = m;
        }
        return ray.at(b, new THREE.Vector3());
      }
      tPrev = t;
    }
    return null;
  }
}
