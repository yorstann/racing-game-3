// particles.js — dust kicked up by drifts and off-road slides, boost
// flames, and finish confetti. One pooled sprite set, no allocation in
// the hot loop, so the frame rate stays smooth at sunset.
import * as THREE from 'three';

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const CONFETTI_COLORS = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xec4899, 0xf8fafc];

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.tex = dotTexture();
    this.pool = [];
    this.mats = {
      dust: new THREE.SpriteMaterial({ map: this.tex, color: 0xcbb58a, transparent: true, opacity: 0, depthWrite: false }),
      flame: new THREE.SpriteMaterial({ map: this.tex, color: 0xfb923c, transparent: true, opacity: 0, depthWrite: false }),
      smoke: new THREE.SpriteMaterial({ map: this.tex, color: 0x9ca3af, transparent: true, opacity: 0, depthWrite: false }),
    };
    this.confettiMats = CONFETTI_COLORS.map(
      (c) => new THREE.SpriteMaterial({ map: this.tex, color: c, transparent: true, opacity: 0, depthWrite: false }),
    );
    for (let i = 0; i < 160; i++) {
      const sprite = new THREE.Sprite(this.mats.dust);
      sprite.visible = false;
      scene.add(sprite);
      this.pool.push({ sprite, life: 0, maxLife: 1, vel: new THREE.Vector3(), grow: 0, fade: 1 });
    }
    this.cursor = 0;
  }

  spawn(pos, vel, kind, life, size, grow = 1) {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.sprite.visible = true;
    p.sprite.position.copy(pos);
    p.sprite.scale.setScalar(size);
    p.sprite.material = kind === 'flame' ? this.mats.flame : kind === 'smoke' ? this.mats.smoke : this.mats.dust;
    p.life = life;
    p.maxLife = life;
    p.vel.copy(vel);
    p.grow = grow;
    p.fade = kind === 'flame' ? 1 : 0.55;
  }

  confetti(pos, count = 90) {
    for (let i = 0; i < count; i++) {
      const p = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.pool.length;
      p.sprite.visible = true;
      p.sprite.position.set(pos.x + (Math.random() - 0.5) * 14, pos.y + 6 + Math.random() * 8, pos.z + (Math.random() - 0.5) * 14);
      p.sprite.scale.setScalar(0.5 + Math.random() * 0.5);
      p.sprite.material = this.confettiMats[i % this.confettiMats.length];
      p.life = 2.5 + Math.random() * 1.5;
      p.maxLife = p.life;
      p.vel.set((Math.random() - 0.5) * 3, -1.5 - Math.random() * 2, (Math.random() - 0.5) * 3);
      p.grow = 0;
      p.fade = 1;
    }
  }

  update(dt) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.y += p.grow === 0 ? 0 : 0; // confetti falls at constant speed
      const s = p.sprite.scale.x + p.grow * dt;
      p.sprite.scale.setScalar(Math.max(0.1, s));
      p.sprite.material.opacity = (p.life / p.maxLife) * p.fade;
    }
  }
}
