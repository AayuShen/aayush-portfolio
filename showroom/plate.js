/* "AAYUSH" number plates, drawn on a canvas and used as a real texture. */
import * as THREE from 'three';

export function plateTexture(text = 'AAYUSH', { rear = false, aspect = 520 / 110 } = {}) {
  const w = 1040, h = Math.round(w / aspect);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  // UK style: white front, yellow rear, black characters, thin border
  g.fillStyle = rear ? '#f3c623' : '#f4f4f0';
  g.fillRect(0, 0, w, h);
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, 'rgba(255,255,255,.18)');
  grd.addColorStop(1, 'rgba(0,0,0,.08)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#111';
  g.lineWidth = h * 0.035;
  g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9 - h * 0.0);
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * 0.7)}px "Montserrat", "Arial Narrow", Arial, sans-serif`;
  const spacing = h * 0.06;
  // letter-spaced, centred
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let x = (w - total) / 2;
  chars.forEach((ch, i) => { g.fillText(ch, x + widths[i] / 2, h * 0.54); x += widths[i] + spacing; });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
