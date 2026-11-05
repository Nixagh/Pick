/**
 * Thư viện hình cho icon huy hiệu: 6 khung theo rarity + 37 mô-típ độc lập.
 *
 * Mỗi code có một chủ thể riêng (không hai huy hiệu cùng hình), vẽ trong
 * viewBox 0 0 64 64, chủ thể nằm gọn trong vùng an toàn bán kính ~21 quanh (32, 32)
 * để không đè lên khung. Token màu ({{AC}}, {{RING}}, ...) do build-badge-icons.cjs
 * thay bằng bảng màu suy ra từ `color` của từng huy hiệu.
 */

const n = (value) => Math.round(value * 100) / 100;

/** Góc đo theo chiều kim đồng hồ, 0 = 12 giờ, 90 = 3 giờ. */
const toRad = (deg) => ((deg - 90) * Math.PI) / 180;
const at = (cx, cy, r, deg) => [n(cx + r * Math.cos(toRad(deg))), n(cy + r * Math.sin(toRad(deg)))];
const poly = (points) => points.map(([x, y]) => `${x},${y}`).join(' ');

const star = (cx, cy, outer, inner, tips, offset = 0) => {
  const points = [];
  for (let i = 0; i < tips; i += 1) {
    const step = 360 / tips;
    points.push(at(cx, cy, outer, offset + i * step));
    points.push(at(cx, cy, inner, offset + (i + 0.5) * step));
  }
  return points;
};

/** Cung tròn vẽ theo chiều kim đồng hồ, yêu cầu a1 > a0. */
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = at(cx, cy, r, a0);
  const [x1, y1] = at(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
};

const circle = (cx, cy, r, fill, extra = '') =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`;
const ellipse = (cx, cy, rx, ry, fill, deg = 0) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${
    deg ? ` transform="rotate(${deg} ${cx} ${cy})"` : ''
  }/>`;
const rect = (x, y, w, h, fill, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const shape = (points, fill) => `<polygon points="${poly(points)}" fill="${fill}"/>`;
const line = (points, stroke, width) =>
  `<polyline points="${poly(points)}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const stroke = (d, color, width) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
const group = (inner, transform) => `<g transform="${transform}">${inner}</g>`;
const scaled = (d, factor, fill) => group(path(d, fill), `translate(32 32) scale(${factor}) translate(-32 -32)`);

/** Vành trong cùng, dùng màu huy hiệu để icon vẫn nhận ra theo bảng màu cũ. */
const rim = (r, width = 2.4) =>
  `<circle cx="32" cy="32" r="${r}" fill="none" stroke="{{ACD}}" stroke-width="${width}"/>`;

const SHIELD = 'M32 3 L58 12 V31 C58 45 46 56 32 61 C18 56 6 45 6 31 V12 Z';
const OCTAGON = 'M21 4 H43 L60 21 V43 L43 60 H21 L4 43 V21 Z';
const HEXAGON = 'M32 2 L58 17 V47 L32 62 L6 47 V17 Z';
const WING = 'M4 16 L21 22 L4 28 Z M4 27 L21 33 L4 39 Z';

const frames = {
  /** Khung thống nhất cho cả họ: huy hiệu tròn có khấc, không đổi theo rarity. */
  MEDALLION: () => {
    const notches = [0, 45, 90, 135, 180, 225, 270, 315]
      .map((deg) => {
        const [x, y] = at(32, 32, 26.4, deg);
        return circle(x, y, 2.2, '{{CORE}}');
      })
      .join('');
    return (
      circle(32, 32, 30, '{{RINGD}}') +
      circle(32, 32, 28, '{{RING}}') +
      notches +
      circle(32, 32, 23, '{{CORE}}') +
      rim(23)
    );
  },
  COMMON: () => {
    const notches = [0, 45, 90, 135, 180, 225, 270, 315]
      .map((deg) => {
        const [x, y] = at(32, 32, 26.4, deg);
        return circle(x, y, 2.2, '{{CORE}}');
      })
      .join('');
    return (
      circle(32, 32, 30, '{{RINGD}}') +
      circle(32, 32, 28, '{{RING}}') +
      notches +
      circle(32, 32, 23, '{{CORE}}') +
      rim(23)
    );
  },
  RARE: () =>
    scaled(SHIELD, 1, '{{RINGD}}') +
    scaled(SHIELD, 0.93, '{{RING}}') +
    scaled(SHIELD, 0.79, '{{CORE}}') +
    `<path d="${SHIELD}" fill="none" stroke="{{ACD}}" stroke-width="3" transform="translate(32 32) scale(0.79) translate(-32 -32)"/>`,
  EPIC: () =>
    scaled(OCTAGON, 1, '{{RINGD}}') +
    scaled(OCTAGON, 0.93, '{{RING}}') +
    scaled(OCTAGON, 0.8, '{{CORE}}') +
    `<path d="${OCTAGON}" fill="none" stroke="{{ACD}}" stroke-width="3" transform="translate(32 32) scale(0.8) translate(-32 -32)"/>`,
  LEGENDARY: () =>
    path(WING, '{{RINGD}}') +
    group(path(WING, '{{RING}}'), 'translate(64 0) scale(-1 1)') +
    circle(32, 32, 23, '{{RINGD}}') +
    circle(32, 32, 21, '{{CORE}}') +
    rim(21, 2.2),
  MYTHIC: () =>
    scaled(HEXAGON, 1, '{{RINGD}}') +
    scaled(HEXAGON, 0.93, '{{RING}}') +
    scaled(HEXAGON, 0.8, '{{CORE}}') +
    `<path d="${HEXAGON}" fill="none" stroke="{{ACD}}" stroke-width="3" transform="translate(32 32) scale(0.8) translate(-32 -32)"/>`,
  UNIQUE: () => {
    const tabs = [0, 60, 120, 180, 240, 300]
      .map((deg) => {
        const points = [
          at(32, 32, 31, deg - 9),
          at(32, 32, 24, deg - 5),
          at(32, 32, 24, deg + 5),
          at(32, 32, 31, deg + 9),
        ];
        return shape(points, '{{RING}}');
      })
      .join('');
    return (
      circle(32, 32, 28, '{{RINGD}}') +
      circle(32, 32, 26, '{{RING}}') +
      tabs +
      circle(32, 32, 22, '{{CORE}}') +
      rim(22) +
      `<circle cx="32" cy="32" r="24.5" fill="none" stroke="{{AC}}" stroke-width="1.4"/>`
    );
  },
};

/** Chủ thể của 37 huy hiệu — mỗi code một hình, không lặp. */
/**
 * Chủ thể chung của họ "số trận tham gia": ngọn đuốc.
 */
const TORCH = () =>
  path(
    'M32 6 C40 16 43 23 39 28.5 C35 33.5 26 33.5 22 28.5 C19 24.5 22 19 26 15 C26 21 30 23.5 31 20 C32 16 30 11 32 6 Z',
    '{{AC}}'
  ) +
  path('M32 17 C36 22 36.5 27 32 30 C27.5 27 28 22 32 17 Z', '{{ACL}}') +
  path('M21 30 L43 30 L39 38 L25 38 Z', '{{RING}}') +
  rect(29.5, 38, 5, 12, '{{ACD}}', 2) +
  rect(27.5, 43.5, 9, 3.6, '{{AC}}', 1.8);

/**
 * Dấu bậc. Ở 14px người chơi nhận ra đường bao ngoài chứ không đếm được chi tiết
 * nhỏ, nên mỗi kiểu đều đổi silhouette:
 * - contour: trần → có bệ → rộng ngang (2 gai) → có cánh nguyệt quế
 * - stars:   1 → 2 → 3 ngôi sao trên đỉnh, bậc 4 là vương miện vì 4 sao không đếm nổi
 * - both:    hai dấu cộng dồn
 */
let tierMark = 'stars';
const setTierMark = (mode) => {
  tierMark = mode;
};

const tierBadge = (tier) => {
  if (tier >= 4) {
    return (
      shape([[22, 17], [26, 10], [32, 15], [38, 10], [42, 17]], '{{ACL}}') +
      rect(22, 16.5, 20, 3.4, '{{ACL}}', 1.7)
    );
  }
  const angles = { 1: [0], 2: [-15, 15], 3: [-24, 0, 24] }[tier] || [0];
  return angles
    .map((deg) => {
      const [x, y] = at(32, 32, 16.5, deg);
      return shape(star(x, y, 5.4, 2.2, 5), '{{ACL}}');
    })
    .join('');
};

const TIER_MASS = { 1: 0.55, 2: 0.7, 3: 0.82, 4: 0.95 };

const tierContour = (tier) => {
  if (tier === 2) return rect(18, 42, 28, 5.5, '{{ACD}}', 2.5) + rect(23, 38, 18, 4.5, '{{RING}}', 2);
  if (tier === 3) {
    const spike = shape([[10, 33], [18, 26], [18, 40]], '{{RING}}');
    return spike + group(spike, 'translate(64 0) scale(-1 1)');
  }
  if (tier === 4) {
    const leaf = (deg) => {
      const [x, y] = at(32, 34, 19.5, deg);
      return group(path('M0 -3 Q5.6 0 0 3 Q-5.6 0 0 -3 Z', '{{ACD}}'), `translate(${x} ${y}) rotate(${deg - 120})`);
    };
    const branch = [198, 224, 250].map(leaf).join('');
    return branch + group(branch, 'translate(64 0) scale(-1 1)');
  }
  return '';
};

/** Họ + bậc: chủ thể phóng to dần, dấu bậc do tierMark quyết định. */
const ladder = (base, tier) => () => {
  const withStars = tierMark === 'stars' || tierMark === 'both';
  const withContour = tierMark === 'contour' || tierMark === 'both';
  const mass = TIER_MASS[tier] * (withStars ? 0.86 : 1);
  const shift = withStars ? 5 : 0;
  return (
    (withContour ? tierContour(tier) : '') +
    group(base(), `translate(32 ${32 + shift}) scale(${mass}) translate(-32 -32)`) +
    (withStars ? tierBadge(tier) : '')
  );
};

const motifs = {
  MOST_WINS: () => {
    const leaf = (deg) => {
      const [x, y] = at(32, 34, 14.5, deg);
      return group(
        path('M0 -3.4 Q6.2 0 0 3.4 Q-6.2 0 0 -3.4 Z', '{{AC}}'),
        `translate(${x} ${y}) rotate(${deg - 120})`
      );
    };
    const branch = [196, 224, 252, 280].map(leaf).join('') + stroke(arc(32, 34, 14.5, 190, 292), '{{ACD}}', 2.6);
    return (
      branch +
      group(branch, 'translate(64 0) scale(-1 1)') +
      shape(star(32, 12, 6.6, 2.7, 5), '{{ACL}}')
    );
  },

  LOWEST_AVG: () =>
    rect(14, 47, 36, 3, '{{ACD}}', 1.5) +
    line([[16, 20], [24, 31], [31, 26], [44, 43]], '{{AC}}', 4.4) +
    circle(44, 43, 5.4, '{{ACL}}') +
    circle(16, 20, 3, '{{RING}}'),

  MOST_MATCHES: () => {
    const print = (x, y) =>
      group(
        rect(-3.4, -2, 6.8, 10, '{{AC}}', 3.2) + ellipse(0, -6.2, 3.4, 2.1, '{{ACL}}'),
        `translate(${x} ${y}) rotate(24)`
      );
    return (
      stroke(arc(32, 48, 17, 232, 298), '{{ACD}}', 2.2) +
      print(21, 43) +
      print(31, 32) +
      print(41, 21)
    );
  },

  MOST_DRAWS: () =>
    rect(30, 15, 4, 27, '{{ACD}}', 2) +
    rect(15, 18, 34, 3.4, '{{AC}}', 1.7) +
    path('M13 23 Q20 33 27 23 Z', '{{RING}}') +
    path('M37 23 Q44 33 51 23 Z', '{{RING}}') +
    line([[20, 21], [20, 23]]  , '{{RINGD}}', 1.8) +
    line([[44, 21], [44, 23]], '{{RINGD}}', 1.8) +
    rect(24, 43, 16, 4, '{{AC}}', 2),

  MOST_LOSSES: () =>
    circle(32, 9, 3.4, '{{ACD}}') +
    rect(29.2, 11.6, 5.6, 6.4, '{{ACD}}', 2.2) +
    rect(23, 18, 18, 4.4, '{{AC}}', 2) +
    shape([[27, 22.5], [36, 22.5], [33.5, 33], [26, 31]], '{{RING}}') +
    path('M25 31.5 L30 36 L34 32 L38.5 36.5 L38.5 41.5 L25 41.5 Z', '{{CORE}}') +
    shape([[31, 41.5], [39.5, 41.5], [37, 48], [34, 53.5], [32, 48]], '{{RINGD}}'),

  MATCHES_10: ladder(TORCH, 1),

  MATCHES_25: ladder(TORCH, 2),

  STREAK_WIN_5: () => {
    const d = 'M37 7 L19 35 L28 35 L25 55 L45 26 L35 26 Z';
    return path(d, '{{AC}}') + stroke(d, '{{ACD}}', 1.6);
  },

  STREAK_WIN_10: () =>
    line([[35, 27], [17, 45]], '{{AC}}', 5) +
    line([[41, 33], [29, 45]], '{{ACD}}', 3.4) +
    line([[29, 21], [14, 36]], '{{ACD}}', 3.4) +
    circle(42, 20, 7.6, '{{ACL}}') +
    circle(42, 20, 3.4, '{{AC}}'),

  STREAK_LOSS_3: () =>
    group(
      path(
        'M29 15 C37 15 42 21 42 28 C42 33 39.5 36 37.5 38 L37.5 43 L20.5 43 L20.5 38 C18.5 36 16 33 16 28 C16 21 21 15 29 15 Z',
        '{{RING}}'
      ) +
        circle(24, 28, 3.4, '{{CORE}}') +
        circle(34.5, 28, 3.4, '{{CORE}}') +
        path('M29 32 L31.6 37 L26.4 37 Z', '{{CORE}}') +
        line([[25, 43], [25, 39.5]], '{{CORE}}', 1.7) +
        line([[29.5, 43], [29.5, 39.5]], '{{CORE}}', 1.7) +
        line([[34, 43], [34, 39.5]], '{{CORE}}', 1.7),
      'rotate(-8 29 29)'
    ) +
    line([[43, 30], [47, 17]], '{{AC}}', 3) +
    line([[47, 31], [51, 19]], '{{AC}}', 2.6) +
    line([[51, 32], [54, 22]], '{{AC}}', 2.2),

  TOP1_10: () =>
    shape([[17, 43], [20, 21], [27, 30], [32, 15], [37, 30], [44, 21], [47, 43]], '{{AC}}') +
    rect(16, 43, 32, 5.4, '{{ACD}}', 2) +
    circle(32, 14.5, 3, '{{ACL}}'),

  TOP1_25: () =>
    shape([[22, 16], [32, 7], [42, 16]], '{{AC}}') +
    rect(22, 15, 20, 20, '{{ACD}}', 3) +
    rect(19, 34, 26, 5.5, '{{AC}}', 2) +
    rect(13, 26, 4.4, 10, '{{RING}}', 2.2) +
    circle(15.2, 25, 3.6, '{{RING}}') +
    rect(46.6, 26, 4.4, 10, '{{RING}}', 2.2) +
    circle(48.8, 25, 3.6, '{{RING}}') +
    rect(21, 39, 4, 9, '{{RINGD}}', 1) +
    rect(39, 39, 4, 9, '{{RINGD}}', 1) +
    shape(star(32, 23, 5, 2, 5), '{{ACL}}'),

  MATCHES_50: ladder(TORCH, 3),

  MATCHES_100: ladder(TORCH, 4),

  WINS_25: () => {
    const sword = (blade, metal) =>
      shape([[29.5, 17], [34.5, 17], [32, 10]], blade) +
      rect(29.8, 17, 4.4, 23, blade, 1) +
      rect(24, 39, 16, 4, '{{AC}}', 2) +
      rect(30, 43, 4, 7, metal, 2) +
      circle(32, 51, 2.4, metal);
    return group(sword('{{RING}}', '{{ACD}}'), 'rotate(45 32 32)') +
      group(sword('{{RINGD}}', '{{AC}}'), 'rotate(-45 32 32)');
  },

  AVG_TOP3: () =>
    circle(32, 32, 15, '{{AC}}') +
    circle(32, 32, 10.6, '{{CORE}}') +
    circle(32, 32, 6.2, '{{AC}}') +
    circle(32, 32, 2, '{{CORE}}') +
    line([[47, 17], [34, 30]], '{{RING}}', 3.4) +
    shape([[31, 33], [39, 27], [36, 24]], '{{ACL}}'),

  AVG_UNDER_6: () => {
    const d = 'M20 22 L44 22 L40 33 L32 47 L24 33 Z';
    return (
      path(d, '{{AC}}') +
      stroke(d, '{{ACD}}', 1.8) +
      line([[24, 22], [27, 33]], '{{ACL}}', 2) +
      line([[40, 22], [37, 33]], '{{ACL}}', 2) +
      line([[20, 22], [24, 33]], '{{ACL}}', 2) +
      line([[44, 22], [40, 33]], '{{ACL}}', 2) +
      line([[24, 33], [40, 33]], '{{ACL}}', 2.2) +
      line([[27, 33], [32, 47]], '{{ACL}}', 1.8) +
      line([[37, 33], [32, 47]], '{{ACL}}', 1.8)
    );
  },

  MMR_ELITE_10: () =>
    group(
      path('M32 11 C37 17 38.5 26 37 38 L27 38 C25.5 26 27 17 32 11 Z', '{{RING}}') +
        shape([[27, 32], [19, 42], [27, 40]], '{{ACD}}') +
        shape([[37, 32], [45, 42], [37, 40]], '{{ACD}}') +
        circle(32, 23.5, 3.6, '{{CORE}}') +
        shape([[28.6, 39], [35.4, 39], [32, 51]], '{{AC}}'),
      'rotate(42 32 32)'
    ),

  DRAWS_5: () =>
    group(rect(9, 27, 13, 12, '{{ACD}}', 3), 'rotate(-12 15 33)') +
    group(rect(42, 27, 13, 12, '{{AC}}', 3), 'rotate(12 49 33)') +
    path('M21 28 L32 23 L43 28 L43 36 L32 42 L21 36 Z', '{{RING}}') +
    circle(32, 27, 3.2, '{{RINGD}}') +
    line([[27, 31], [27, 39]], '{{CORE}}', 1.8) +
    line([[32, 32], [32, 41]], '{{CORE}}', 1.8) +
    line([[37, 31], [37, 39]], '{{CORE}}', 1.8),

  SPECIAL_CUP: () =>
    path('M19 14 L45 14 L42 28 C41 34 23 34 22 28 Z', '{{AC}}') +
    stroke('M19 16 C11 18 11 27 19 27', '{{RINGD}}', 3) +
    stroke('M45 16 C53 18 53 27 45 27', '{{RINGD}}', 3) +
    rect(29, 33, 6, 6, '{{ACD}}', 1) +
    rect(21, 39, 22, 5.4, '{{RINGD}}', 2) +
    shape(star(32, 21, 4.6, 1.9, 5), '{{ACL}}'),

  TOP3_10: () =>
    rect(8, 35, 15, 16, '{{ACD}}', 1.5) +
    rect(41, 39, 15, 12, '{{RINGD}}', 1.5) +
    rect(24, 27, 16, 24, '{{AC}}', 1.5) +
    line([[32, 26], [32, 12]], '{{RING}}', 2.4) +
    shape([[32, 12], [45, 15.5], [32, 19]], '{{ACL}}') +
    rect(6, 51, 52, 3.4, '{{RINGD}}', 1.7),

  AVG_PLACEMENT_2: () =>
    circle(32, 32, 16, '{{CORE}}') +
    `<circle cx="32" cy="32" r="16" fill="none" stroke="{{AC}}" stroke-width="3"/>` +
    [0, 90, 180, 270]
      .map((deg) => {
        const [x, y] = at(32, 32, 20.5, deg);
        return circle(x, y, 1.9, '{{RINGD}}');
      })
      .join('') +
    group(
      shape([[32, 14], [36.4, 32], [27.6, 32]], '{{AC}}') +
        shape([[32, 50], [36.4, 32], [27.6, 32]], '{{RINGD}}'),
      'rotate(32 32 32)'
    ) +
    circle(32, 32, 3, '{{RING}}'),

  COSMETIC_OWNED_25: () =>
    group(rect(16, 13, 32, 9, '{{AC}}', 2.5), 'rotate(-16 32 22)') +
    rect(16, 25, 32, 2.6, '{{CORE}}') +
    rect(16, 28, 32, 17, '{{ACD}}', 2.5) +
    rect(29.5, 28, 5, 8, '{{RING}}', 1.5) +
    shape([[32, 14], [37.5, 20], [32, 26], [26.5, 20]], '{{ACL}}') +
    line([[20, 40], [44, 40]], '{{AC}}', 2.2),

  COSMETIC_OWNED_100: () =>
    rect(26, 7, 12, 5, '{{ACD}}', 2) +
    path('M20 12 L44 12 L41 34 L32 41 L23 34 Z', '{{AC}}') +
    circle(16, 16, 5.6, '{{RINGD}}') +
    circle(48, 16, 5.6, '{{RINGD}}') +
    line([[32, 15], [32, 36]], '{{ACL}}', 2.4) +
    rect(30, 41, 4, 7, '{{RING}}', 1) +
    path('M20 52 L44 52 L40 47 L24 47 Z', '{{RINGD}}'),

  COSMETIC_ALL_CATEGORIES: () =>
    [0, 1, 2, 3, 4]
      .map((i) => {
        const deg = i * 72;
        const [x, y] = at(32, 32, 9.5, deg);
        return ellipse(x, y, 6.6, 4.1, '{{AC}}', deg);
      })
      .join('') +
    circle(32, 32, 4.6, '{{RING}}') +
    circle(32, 32, 2, '{{CORE}}'),

  COSMETIC_LEGENDARY: () =>
    [0, 1, 2, 3, 4]
      .map((i) => {
        const deg = i * 72 + 36;
        return line([at(32, 32, 17, deg), at(32, 32, 20.5, deg)], '{{ACL}}', 3);
      })
      .join('') +
    shape(star(32, 32, 13, 5.6, 5), '{{AC}}'),

  COSMETIC_MYTHIC: () => {
    const tongue = path('M19 21 C14 27 13 34 17 40 C12 35 13 27 19 21 Z', '{{AC}}');
    const tip = shape([[24, 11], [19, 18], [25, 17]], '{{ACD}}');
    return (
      path('M32 7 C40 19 43 27 38 35 C34 41 26 41 22 35 C18 28 24 21 32 7 Z', '{{AC}}') +
      tongue +
      group(tongue, 'translate(64 0) scale(-1 1)') +
      tip +
      group(tip, 'translate(64 0) scale(-1 1)') +
      path('M32 20 C36 26 36.5 32 32 36 C27.5 32 28 26 32 20 Z', '{{ACL}}') +
      stroke(arc(32, 42, 8, 130, 230), '{{ACD}}', 2.6)
    );
  },

  GACHA_PULLS_100: () =>
    path('M18 30 A14 14 0 0 1 46 30 Z', '{{RING}}') +
    circle(26, 24, 4.6, '{{AC}}') +
    circle(37, 26, 4.2, '{{ACL}}') +
    rect(15, 30, 34, 12, '{{ACD}}', 2) +
    rect(19, 33, 11, 5, '{{CORE}}', 1.5) +
    circle(42, 36, 3, '{{RING}}') +
    rect(13, 43, 38, 5, '{{RINGD}}', 2),

  STYLE_FULL_LOADOUT: () => {
    const cols = [15, 27.5, 40];
    const rows = [18, 31];
    let out = '';
    rows.forEach((y, row) => {
      cols.forEach((x, col) => {
        const index = row * 3 + col;
        const filled = index < 5;
        out += rect(
          x,
          y,
          11,
          11,
          filled ? '{{AC}}' : '{{CORE}}',
          2.5
        );
        if (!filled) {
          out += `<rect x="${x}" y="${y}" width="11" height="11" rx="2.5" fill="none" stroke="{{RINGD}}" stroke-width="2"/>`;
        }
      });
    });
    return out;
  },

  BET_FIRST: () =>
    stroke(arc(22, 46, 13, 283, 325), '{{RINGD}}', 3) +
    line([[12, 40], [20, 33]], '{{RINGD}}', 2.6) +
    group(
      ellipse(35, 28, 11, 8, '{{AC}}') +
        `<ellipse cx="35" cy="28" rx="11" ry="8" fill="none" stroke="{{ACL}}" stroke-width="2.6"/>` +
        ellipse(35, 28, 6, 4, '{{ACD}}') +
        ellipse(35, 28, 2.4, 1.5, '{{ACL}}'),
      'rotate(-28 35 28)'
    ),

  BET_50: () =>
    rect(18, 15, 28, 33, '{{RING}}', 1.5) +
    rect(14, 11, 36, 5, '{{ACD}}', 2.5) +
    rect(14, 47, 36, 5, '{{ACD}}', 2.5) +
    [23, 29, 35].map((y) => line([[23, y], [41, y]], '{{AC}}', 2.6)).join('') +
    line([[23, 41], [33, 41]], '{{AC}}', 2.6),

  BET_ACCURACY_60: () =>
    circle(28, 27, 12, '{{CORE}}') +
    `<circle cx="28" cy="27" r="12" fill="none" stroke="{{AC}}" stroke-width="4"/>` +
    circle(24, 23, 2.8, '{{ACL}}') +
    line([[37, 36], [46, 46]], '{{RINGD}}', 5.4) +
    line([[46, 46], [49, 49]], '{{RING}}', 4),

  MINIGAME_FIRST: () => {
    let checker = '';
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const dark = (row + col) % 2 === 0;
        checker += rect(24 + col * 5.4, 14 + row * 5.4, 5.4, 5.4, dark ? '{{ACD}}' : '{{RING}}');
      }
    }
    return (
      line([[21, 50], [21, 11]], '{{RING}}', 4) +
      checker +
      circle(21, 51.5, 2.4, '{{AC}}')
    );
  },

  MINIGAME_20: () =>
    path('M20 16 L44 16 L34 32 L44 46 L20 46 L30 32 Z', '{{RING}}') +
    shape([[24.5, 44], [39.5, 44], [32, 34]], '{{AC}}') +
    shape([[26, 18], [38, 18], [32, 26]], '{{ACL}}') +
    line([[32, 27], [32, 36]], '{{AC}}', 2) +
    rect(15, 11, 34, 4.4, '{{ACD}}', 2) +
    rect(15, 46, 34, 4.4, '{{ACD}}', 2),

  MINIGAME_WIN_10: () =>
    path('M26 10 L36 10 L36 30 L48 36 L48 44 L26 44 Z', '{{AC}}') +
    path('M36 30 L48 36 L48 40 L36 35 Z', '{{ACL}}') +
    rect(25, 44, 24, 4.6, '{{ACD}}', 2) +
    shape([[26, 15], [14, 11], [21, 18], [12, 21], [20, 25], [13, 30], [26, 28]], '{{RING}}') +
    line([[31, 13], [31, 27]], '{{ACD}}', 2.2),

  CLAN_PICK_10: () =>
    line([[22, 10], [22, 52]], '{{RING}}', 4) +
    circle(22, 9, 3, '{{ACD}}') +
    shape([[24, 13], [48, 19], [36, 27], [48, 35], [24, 41]], '{{AC}}') +
    circle(31, 27, 3.4, '{{CORE}}'),

  CLAN_VARIETY_15: () => {
    const nodes = [
      [32, 13],
      [46, 22],
      [43, 41],
      [21, 41],
      [17, 22],
    ];
    return (
      line([[32, 34], [32, 13]], '{{RINGD}}', 2.6) +
      line([[32, 34], [46, 22]], '{{RINGD}}', 2.6) +
      line([[32, 34], [21, 41]], '{{RINGD}}', 2.6) +
      line([[32, 13], [17, 22]], '{{RINGD}}', 1.8) +
      line([[46, 22], [43, 41]], '{{RINGD}}', 1.8) +
      nodes.map(([x, y]) => circle(x, y, 4, '{{ACL}}')).join('') +
      circle(32, 34, 5.6, '{{AC}}')
    );
  },
};

/** Glyph cũ của từng code — dùng cho fallback khi ảnh lỗi và cho --revert. */
const fallbackGlyph = {
  MOST_WINS: 'trophy',
  LOWEST_AVG: 'shield',
  MOST_MATCHES: 'flame',
  MOST_DRAWS: 'handshake',
  MOST_LOSSES: 'skull',
  MATCHES_10: 'star',
  MATCHES_25: 'heart',
  STREAK_WIN_5: 'bolt',
  STREAK_WIN_10: 'flame',
  STREAK_LOSS_3: 'skull',
  TOP1_10: 'crown',
  TOP1_25: 'crown',
  MATCHES_50: 'shield',
  MATCHES_100: 'medal',
  WINS_25: 'sword',
  AVG_TOP3: 'target',
  AVG_UNDER_6: 'gem',
  MMR_ELITE_10: 'rocket',
  DRAWS_5: 'handshake',
  SPECIAL_CUP: 'trophy',
  TOP3_10: 'medal',
  AVG_PLACEMENT_2: 'target',
  COSMETIC_OWNED_25: 'star',
  COSMETIC_OWNED_100: 'gem',
  COSMETIC_ALL_CATEGORIES: 'shield',
  COSMETIC_LEGENDARY: 'crown',
  COSMETIC_MYTHIC: 'flame',
  GACHA_PULLS_100: 'rocket',
  STYLE_FULL_LOADOUT: 'handshake',
  BET_FIRST: 'target',
  BET_50: 'medal',
  BET_ACCURACY_60: 'bolt',
  MINIGAME_FIRST: 'rocket',
  MINIGAME_20: 'flame',
  MINIGAME_WIN_10: 'trophy',
  CLAN_PICK_10: 'shield',
  CLAN_VARIETY_15: 'gem',
};

/**
 * Họ huy hiệu: các code cùng họ dùng chung một khung (hình bao ngoài) và chung
 * chủ thể, chỉ khác bậc (contour) và màu/kim loại. rarity không còn quyết định
 * hình khung mà quyết định ánh kim loại — xem METAL trong build-badge-icons.cjs.
 */
const families = {
  MATCHES: {
    frame: 'MEDALLION',
    color: '#8b5cf6',
    tiers: { MATCHES_10: 1, MATCHES_25: 2, MATCHES_50: 3, MATCHES_100: 4 },
  },
};

const familyOf = (code) => {
  for (const [key, family] of Object.entries(families)) {
    if (family.tiers[code]) return { key, tier: family.tiers[code], ...family };
  }
  return null;
};

module.exports = { frames, motifs, fallbackGlyph, families, familyOf, setTierMark };
