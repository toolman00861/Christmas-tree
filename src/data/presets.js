export const THEMES = {
  hearth: {
    id: 'hearth',
    label: '壁炉暖金',
    bgTop: '#07100c',
    bgMid: '#12251d',
    bgBottom: '#040907',
    bgGlow: 'rgba(220, 168, 86, 0.16)',
    needleInner: '#133a2a',
    needleOuter: '#2e6d4f',
    needleHighlight: '#c6a55c',
    lights: ['#ffe4a3', '#ffbd69', '#fff4d4', '#f2a65a'],
    baubles: ['#b9363e', '#d6a449', '#efe2c6', '#9e2630'],
    ribbonColor: '#e7bd6b',
    starColor: '#ffe7ab',
    starGlow: '#ffcf72',
    snowTint: '#f9f2e4',
    bokehColors: ['rgba(255, 206, 128, 0.24)', 'rgba(224, 152, 74, 0.16)', 'rgba(255, 240, 200, 0.18)'],
    titleGradient: ['#a87723', '#f7dfa0', '#fff3cf', '#d4a146']
  },
  frost: {
    id: 'frost',
    label: '冰雪银蓝',
    bgTop: '#050b14',
    bgMid: '#0e2238',
    bgBottom: '#03070d',
    bgGlow: 'rgba(138, 188, 240, 0.18)',
    needleInner: '#143242',
    needleOuter: '#2f6578',
    needleHighlight: '#a8d1e8',
    lights: ['#eaf6ff', '#a8d8ff', '#fff8eb', '#c7e5ff'],
    baubles: ['#d6e6f5', '#9ab8d3', '#f3e5c8', '#5c84a8'],
    ribbonColor: '#cfe5fa',
    starColor: '#f0f8ff',
    starGlow: '#a8d4ff',
    snowTint: '#f0f7ff',
    bokehColors: ['rgba(176, 218, 255, 0.22)', 'rgba(235, 245, 255, 0.18)', 'rgba(128, 178, 232, 0.15)'],
    titleGradient: ['#8cb2d8', '#eef6ff', '#ffffff', '#b8d4ee']
  },
  classic: {
    id: 'classic',
    label: '经典红金',
    bgTop: '#120808',
    bgMid: '#1f1e18',
    bgBottom: '#070404',
    bgGlow: 'rgba(208, 92, 68, 0.16)',
    needleInner: '#113322',
    needleOuter: '#24583c',
    needleHighlight: '#d99a56',
    lights: ['#ffde96', '#ff8c66', '#fff0c8', '#f5b85c'],
    baubles: ['#c42f39', '#e2b150', '#8f1b24', '#f6ead4'],
    ribbonColor: '#d94848',
    starColor: '#ffe399',
    starGlow: '#ffb95e',
    snowTint: '#fff5ec',
    bokehColors: ['rgba(255, 190, 120, 0.22)', 'rgba(200, 72, 64, 0.16)', 'rgba(255, 235, 190, 0.16)'],
    titleGradient: ['#b8832c', '#ffe3a3', '#fff4d6', '#cf963c']
  }
};

function drawBokeh(ctx, width, height, count, seed, colors) {
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i += 1) {
    const x = rand() * width;
    const y = rand() * height;
    const r = 16 + rand() * 58;
    const color = colors[Math.floor(rand() * colors.length)];
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSnowDots(ctx, width, height, count, seed) {
  let s = seed;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i += 1) {
    const x = rand() * width;
    const y = rand() * height;
    const r = 1.2 + rand() * 3.5;
    ctx.fillStyle = `rgba(255,250,240,${0.25 + rand() * 0.55})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function createDemoCanvas(painter) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  painter(ctx, size, size);
  // Subtle warm film vignette
  const vig = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.25, size * 0.5, size * 0.5, size * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(18,12,8,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

const DEMO_SPECS = [
  {
    id: 'demo-cabin',
    note: '2026.12.25',
    noteColor: 'gold',
    paint(ctx, w, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#102236');
      sky.addColorStop(0.55, '#1d394f');
      sky.addColorStop(1, '#314f58');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Moon glow
      const moon = ctx.createRadialGradient(w * 0.74, h * 0.22, 8, w * 0.74, h * 0.22, 110);
      moon.addColorStop(0, '#fff7e0');
      moon.addColorStop(0.28, 'rgba(255,232,175,0.55)');
      moon.addColorStop(1, 'rgba(255,232,175,0)');
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(w * 0.74, h * 0.22, 110, 0, Math.PI * 2);
      ctx.fill();

      // Distant hills
      ctx.fillStyle = '#d7e4ec';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.66);
      ctx.quadraticCurveTo(w * 0.3, h * 0.54, w * 0.6, h * 0.66);
      ctx.quadraticCurveTo(w * 0.85, h * 0.58, w, h * 0.68);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Pines
      const pines = [
        [70, 330, 130],
        [120, 345, 95],
        [390, 335, 145],
        [445, 350, 110]
      ];
      for (const [px, py, ph] of pines) {
        ctx.fillStyle = '#19352b';
        ctx.beginPath();
        ctx.moveTo(px, py - ph);
        ctx.lineTo(px - ph * 0.36, py);
        ctx.lineTo(px + ph * 0.36, py);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#eef4f7';
        ctx.beginPath();
        ctx.moveTo(px, py - ph);
        ctx.lineTo(px - ph * 0.14, py - ph * 0.6);
        ctx.lineTo(px + ph * 0.14, py - ph * 0.6);
        ctx.closePath();
        ctx.fill();
      }

      // Cozy cabin
      ctx.fillStyle = '#4e2f1e';
      ctx.fillRect(w * 0.3, h * 0.5, w * 0.4, h * 0.24);
      ctx.fillStyle = '#f2f5f7';
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.52);
      ctx.lineTo(w * 0.5, h * 0.36);
      ctx.lineTo(w * 0.76, h * 0.52);
      ctx.closePath();
      ctx.fill();

      // Glowing windows
      const wg = ctx.createRadialGradient(w * 0.5, h * 0.62, 6, w * 0.5, h * 0.62, 110);
      wg.addColorStop(0, 'rgba(255, 200, 108, 0.7)');
      wg.addColorStop(1, 'rgba(255, 180, 80, 0)');
      ctx.fillStyle = wg;
      ctx.fillRect(w * 0.2, h * 0.46, w * 0.6, h * 0.35);

      ctx.fillStyle = '#ffcf74';
      ctx.fillRect(w * 0.36, h * 0.57, 46, 42);
      ctx.fillRect(w * 0.55, h * 0.57, 46, 42);
      ctx.strokeStyle = '#5c3620';
      ctx.lineWidth = 4;
      ctx.strokeRect(w * 0.36, h * 0.57, 46, 42);
      ctx.strokeRect(w * 0.55, h * 0.57, 46, 42);

      // Snow foreground
      ctx.fillStyle = '#eef4f7';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.74);
      ctx.quadraticCurveTo(w * 0.5, h * 0.69, w, h * 0.77);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      drawSnowDots(ctx, w, h, 70, 17);
    }
  },
  {
    id: 'demo-cocoa',
    note: '',
    noteColor: 'black',
    paint(ctx, w, h) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#2c1810');
      bg.addColorStop(0.65, '#4c2b1b');
      bg.addColorStop(1, '#26150d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      drawBokeh(ctx, w, h, 18, 42, [
        'rgba(255,214,132,0.38)',
        'rgba(255,168,88,0.28)',
        'rgba(255,244,210,0.26)'
      ]);

      // Wooden table
      ctx.fillStyle = '#3a2014';
      ctx.fillRect(0, h * 0.66, w, h * 0.34);

      // Pine branch corner
      ctx.strokeStyle = '#1d4a36';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.78);
      ctx.quadraticCurveTo(w * 0.25, h * 0.7, w * 0.42, h * 0.85);
      ctx.stroke();

      // Steam wisps
      ctx.strokeStyle = 'rgba(255,245,232,0.45)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (const ox of [-30, 0, 28]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + ox, h * 0.43);
        ctx.bezierCurveTo(w * 0.5 + ox - 20, h * 0.34, w * 0.5 + ox + 20, h * 0.26, w * 0.5 + ox - 6, h * 0.16);
        ctx.stroke();
      }

      // Mug handle
      ctx.strokeStyle = '#f2e8d9';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(w * 0.64, h * 0.58, 44, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();

      // Mug body
      const mug = ctx.createLinearGradient(w * 0.34, 0, w * 0.66, 0);
      mug.addColorStop(0, '#cfc2b0');
      mug.addColorStop(0.35, '#fbf4ea');
      mug.addColorStop(1, '#c4b39e');
      ctx.fillStyle = mug;
      ctx.beginPath();
      ctx.roundRect(w * 0.33, h * 0.46, w * 0.34, h * 0.27, [12, 12, 42, 42]);
      ctx.fill();

      // Red festive stripe
      ctx.fillStyle = '#b4343c';
      ctx.fillRect(w * 0.335, h * 0.55, w * 0.33, 24);

      // Cocoa top
      ctx.fillStyle = '#5a2e1a';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.46, w * 0.17, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Marshmallows
      ctx.fillStyle = '#fff9f2';
      for (const [mx, my, mr] of [[224, 232, 12], [254, 226, 13], [282, 236, 11], [244, 242, 10]]) {
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
  {
    id: 'demo-lantern',
    note: '',
    noteColor: 'gold',
    paint(ctx, w, h) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0b1815');
      bg.addColorStop(0.55, '#173028');
      bg.addColorStop(1, '#d7e3e4');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      drawBokeh(ctx, w, h, 14, 91, ['rgba(255,214,132,0.28)', 'rgba(255,245,214,0.18)']);

      // Warm lantern halo
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 18, w * 0.5, h * 0.52, 200);
      glow.addColorStop(0, 'rgba(255,220,130,0.85)');
      glow.addColorStop(0.35, 'rgba(255,168,68,0.38)');
      glow.addColorStop(1, 'rgba(255,168,68,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.52, 200, 0, Math.PI * 2);
      ctx.fill();

      // Snow mound
      ctx.fillStyle = '#eff5f7';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.84, w * 0.62, 110, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lantern frame
      ctx.fillStyle = '#2a221c';
      ctx.beginPath();
      ctx.moveTo(w * 0.34, h * 0.34);
      ctx.lineTo(w * 0.5, h * 0.24);
      ctx.lineTo(w * 0.66, h * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(w * 0.37, h * 0.34, w * 0.26, h * 0.34);
      ctx.fillRect(w * 0.33, h * 0.66, w * 0.34, 24);

      // Glowing glass panes
      const pane = ctx.createLinearGradient(0, h * 0.37, 0, h * 0.64);
      pane.addColorStop(0, '#fff2bc');
      pane.addColorStop(0.55, '#ffc45e');
      pane.addColorStop(1, '#e88b35');
      ctx.fillStyle = pane;
      ctx.fillRect(w * 0.4, h * 0.37, w * 0.2, h * 0.26);

      // Candle inside
      ctx.fillStyle = '#fff9eb';
      ctx.fillRect(w * 0.47, h * 0.51, w * 0.06, h * 0.12);
      ctx.fillStyle = '#fffef0';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.47, 10, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crossbar
      ctx.fillStyle = '#2a221c';
      ctx.fillRect(w * 0.492, h * 0.37, 8, h * 0.26);

      drawSnowDots(ctx, w, h, 55, 63);
    }
  },
  {
    id: 'demo-gifts',
    note: '',
    noteColor: 'black',
    paint(ctx, w, h) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#10241b');
      bg.addColorStop(0.65, '#1d3a2c');
      bg.addColorStop(1, '#3b2416');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      drawBokeh(ctx, w, h, 24, 127, [
        'rgba(255,216,128,0.42)',
        'rgba(240,148,96,0.22)',
        'rgba(255,246,214,0.28)'
      ]);

      // Floor glow
      ctx.fillStyle = '#4e2f1d';
      ctx.fillRect(0, h * 0.72, w, h * 0.28);

      // Big crimson box
      ctx.fillStyle = '#9e2630';
      ctx.fillRect(w * 0.18, h * 0.48, 175, 160);
      ctx.fillStyle = '#e5bd6c';
      ctx.fillRect(w * 0.18 + 75, h * 0.48, 25, 160);
      ctx.fillRect(w * 0.18, h * 0.48 + 64, 175, 22);

      // Cream & gold box
      ctx.fillStyle = '#f2e6d0';
      ctx.fillRect(w * 0.48, h * 0.56, 150, 128);
      ctx.fillStyle = '#b4343c';
      ctx.fillRect(w * 0.48 + 64, h * 0.56, 22, 128);
      ctx.fillRect(w * 0.48, h * 0.56 + 48, 150, 20);

      // Bow
      ctx.fillStyle = '#f2cf7c';
      ctx.beginPath();
      ctx.ellipse(w * 0.18 + 70, h * 0.47, 26, 14, -0.4, 0, Math.PI * 2);
      ctx.ellipse(w * 0.18 + 106, h * 0.47, 26, 14, 0.4, 0, Math.PI * 2);
      ctx.fill();

      drawSnowDots(ctx, w, h, 30, 11);
    }
  },
  {
    id: 'demo-wreath',
    note: 'Merry X\'mas',
    noteColor: 'gold',
    paint(ctx, w, h) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#2a1614');
      bg.addColorStop(1, '#120a09');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      drawBokeh(ctx, w, h, 16, 201, ['rgba(255,214,132,0.28)', 'rgba(200,82,72,0.2)']);

      // Wreath foliage
      const cx = w * 0.5;
      const cy = h * 0.49;
      for (let i = 0; i < 64; i += 1) {
        const a = (i / 64) * Math.PI * 2;
        const r = 132 + Math.sin(i * 5) * 14;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        ctx.fillStyle = i % 2 === 0 ? '#1c4d36' : '#2d6e4e';
        ctx.beginPath();
        ctx.ellipse(x, y, 28, 16, a + Math.PI * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Berries & gold orbs
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2 + 0.12;
        const r = 132 + (i % 2 === 0 ? 12 : -10);
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        ctx.fillStyle = i % 2 === 0 ? '#c9343d' : '#f2cd7c';
        ctx.beginPath();
        ctx.arc(x, y, 9 + (i % 3) * 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Velvet red ribbon bow
      ctx.fillStyle = '#b92e36';
      ctx.beginPath();
      ctx.ellipse(cx - 38, cy - 134, 42, 22, -0.35, 0, Math.PI * 2);
      ctx.ellipse(cx + 38, cy - 134, 42, 22, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 122);
      ctx.lineTo(cx - 46, cy - 48);
      ctx.lineTo(cx - 18, cy - 58);
      ctx.lineTo(cx, cy - 112);
      ctx.lineTo(cx + 18, cy - 58);
      ctx.lineTo(cx + 46, cy - 48);
      ctx.lineTo(cx + 10, cy - 122);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d94850';
      ctx.beginPath();
      ctx.arc(cx, cy - 128, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }
];

export function generateDemoPhotos() {
  return DEMO_SPECS.map((spec) => {
    const canvas = createDemoCanvas(spec.paint);
    return {
      id: spec.id,
      image: canvas,
      previewUrl: canvas.toDataURL('image/jpeg', 0.88),
      note: spec.note,
      noteColor: spec.noteColor,
      isDemo: true
    };
  });
}
