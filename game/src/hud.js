// hud.js — everything drawn over the 3D view: speed, lap, position,
// race timer, boost meter, the minimap, countdown lights, centre messages
// and the results table. The HUD stays off the road: corners and edges.
export class Hud {
  constructor(minimapPts, bounds) {
    this.el = {};
    for (const id of [
      'speed', 'lap', 'pos', 'time', 'best', 'boostfill', 'boostwrap',
      'msg', 'msgsub', 'countdown', 'minimap', 'results', 'restable',
      'menu', 'gameover', 'hint', 'camlabel',
    ]) {
      this.el[id] = document.getElementById(id);
    }
    this.minimapPts = minimapPts;
    this.bounds = bounds; // [minX, minZ, maxX, maxZ]
    this.ctx = this.el.minimap.getContext('2d');
    this.msgTimer = 0;
    this.lastLap = 1;
  }

  fmtTime(t) {
    if (!isFinite(t) || t <= 0) return '--:--.---';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }

  update(race) {
    const { player, position, time, bestLap, cars, track } = race;
    this.el.speed.textContent = String(Math.round(Math.abs(player.speed) * 3.6));
    this.el.lap.textContent = `LAP ${Math.min(player.lap, 3)}/3`;
    this.el.pos.textContent = `P${position}`;
    this.el.pos.style.color = position === 1 ? '#fde68a' : '#f8fafc';
    this.el.time.textContent = this.fmtTime(time);
    this.el.best.textContent = `BEST ${this.fmtTime(bestLap)}`;
    const boostPct = Math.round((player.boostTime / 1.6) * 100);
    this.el.boostfill.style.width = `${Math.max(0, Math.min(100, boostPct))}%`;
    this.el.boostwrap.style.opacity = player.boostTime > 0 ? '1' : '0.55';
    this.el.camlabel.textContent = `CAMERA: ${race.cameraName.toUpperCase()}`;
    this.drawMinimap(cars, player, track);
    if (this.msgTimer > 0) {
      this.msgTimer -= 1 / 60;
      if (this.msgTimer <= 0) {
        this.el.msg.textContent = '';
        this.el.msgsub.textContent = '';
      }
    }
  }

  drawMinimap(cars, player, track) {
    const ctx = this.ctx;
    const W = this.el.minimap.width;
    const H = this.el.minimap.height;
    const [minX, minZ, maxX, maxZ] = this.bounds;
    const px = (x) => ((x - minX) / (maxX - minX)) * (W - 16) + 8;
    const pz = (z) => ((z - minZ) / (maxZ - minZ)) * (H - 16) + 8;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(2,6,23,0.55)';
    ctx.fillRect(0, 0, W, H);
    // Track outline.
    ctx.beginPath();
    this.minimapPts.forEach(([x, z], i) => {
      if (i === 0) ctx.moveTo(px(x), pz(z));
      else ctx.lineTo(px(x), pz(z));
    });
    ctx.closePath();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(251,146,60,0.9)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Start line tick.
    const s0 = this.minimapPts[0];
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(px(s0[0]) - 3, pz(s0[1]) - 3, 6, 6);
    // Cars.
    for (const car of cars) {
      const at = track.posOf(car);
      const isPlayer = car === player;
      ctx.beginPath();
      ctx.arc(px(at.x), pz(at.z), isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isPlayer ? '#ff6a1a' : `#${car.driver.color.toString(16).padStart(6, '0')}`;
      ctx.fill();
      if (isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  showMessage(text, sub = '', seconds = 2.2) {
    this.el.msg.textContent = text;
    this.el.msgsub.textContent = sub;
    this.msgTimer = seconds;
  }

  setCountdown(n) {
    if (n === null) {
      this.el.countdown.textContent = '';
      this.el.countdown.style.opacity = '0';
      return;
    }
    this.el.countdown.style.opacity = '1';
    if (n === 0) {
      this.el.countdown.textContent = 'GO!';
      this.el.countdown.style.color = '#4ade80';
    } else {
      this.el.countdown.textContent = String(n);
      this.el.countdown.style.color = '#f8fafc';
    }
  }

  showResults(rows, playerName) {
    const table = rows
      .map(
        (r, i) =>
          `<tr class="${r.name === playerName ? 'me' : ''}"><td>${r.pos}</td><td>#${r.num} ${r.name}</td><td>${r.best}</td><td>${r.total}</td><td>${r.gap}</td></tr>`,
      )
      .join('');
    this.el.restable.innerHTML = `<tr><th>POS</th><th>DRIVER</th><th>BEST LAP</th><th>TOTAL</th><th>GAP</th></tr>${table}`;
    this.el.results.style.display = 'block';
  }

  hideResults() {
    this.el.results.style.display = 'none';
  }

  showMenu() {
    this.el.menu.style.display = 'flex';
  }

  hideMenu() {
    this.el.menu.style.display = 'none';
  }
}
