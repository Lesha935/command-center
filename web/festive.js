/* Command Center — Festive Hero Pines, Everywhere Snow Drifts & Gust-Driven Snow Canvas
 * Exposes window.CC_FESTIVE = { heroSceneSvg, injectStaticSnow, setSnowEnabled, brushSnow, initSnowCanvas }
 */
(() => {
  "use strict";

  const HERO_SCENE_SVG = `<svg class="hero-scene-svg" viewBox="0 0 420 92" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
  <!-- Razor-sharp sky sparkles (opacity-only twinkle, zero blur) -->
  <g fill="var(--sparkle-color)">
    <path class="sky-sparkle-a" d="M88 13 L89.3 17.2 L93.5 18.5 L89.3 19.8 L88 24 L86.7 19.8 L82.5 18.5 L86.7 17.2 Z" />
    <path class="sky-sparkle-b" d="M338 10 L339.2 14 L343.2 15.2 L339.2 16.4 L338 20.4 L336.8 16.4 L332.8 15.2 L336.8 14 Z" />
    <path class="sky-sparkle-b" d="M166 7 L166.9 9.8 L169.7 10.7 L166.9 11.6 L166 14.4 L165.1 11.6 L162.3 10.7 L165.1 9.8 Z" />
    <path class="sky-sparkle-a" d="M262 12 L262.8 14.4 L265.2 15.2 L262.8 16 L262 18.4 L261.2 16 L258.8 15.2 L261.2 14.4 Z" />
    <circle cx="34" cy="36" r="1.15" opacity="0.58" />
    <circle cx="114" cy="31" r="0.95" opacity="0.46" />
    <circle cx="152" cy="22" r="0.85" opacity="0.38" />
    <circle cx="298" cy="24" r="1.05" opacity="0.5" />
    <circle cx="386" cy="33" r="1.1" opacity="0.52" />
    <circle cx="20" cy="58" r="0.9" opacity="0.36" />
    <circle cx="400" cy="56" r="0.9" opacity="0.36" />
  </g>

  <!-- 1. Far-left Nordic back pine -->
  <g>
    <rect x="55.5" y="72" width="5" height="15" rx="1" fill="var(--pine-trunk)" />
    <path d="M58 51 Q48.5 64 39.5 73 Q58 76.8 76.5 73 Q67.5 64 58 51 Z" fill="var(--pine-back)" />
    <path d="M58 41 Q50 51.5 43 58.5 Q58 61.8 73 58.5 Q66 51.5 58 41 Z" fill="var(--pine-dark)" />
    <path d="M58 32 Q52.5 40.5 47.5 46 Q58 48.5 68.5 46 Q63.5 40.5 58 32 Z" fill="var(--pine-mid)" />
    <path d="M58 32 Q53.5 38.4 49.4 42.6 Q53.8 44.5 58 42.6 Q62.2 44.5 66.6 42.6 Q62.5 38.4 58 32 Z" fill="var(--snow-top)" opacity="0.92" />
    <path d="M45.2 56.8 Q50.2 54.4 53.5 53.4 Q58 55.6 62.5 53.4 Q65.8 54.4 70.8 56.8 Q65.8 58.8 61.5 57.5 Q58 59.8 54.5 57.5 Q50.2 58.8 45.2 56.8 Z" fill="var(--snow-mid)" opacity="0.88" />
    <path d="M42.8 70.8 Q48.5 67.8 52 66.6 Q58 69.4 64 66.6 Q67.5 67.8 73.2 70.8 Q67.5 72.8 62.2 71.4 Q58 73.8 53.8 71.4 Q48.5 72.8 42.8 70.8 Z" fill="var(--snow-shade)" opacity="0.58" />
    <circle class="pine-twinkle-c" cx="53" cy="52" r="1.25" fill="var(--pine-orn-cool)" opacity="0.8" />
    <circle class="pine-twinkle-a" cx="63.5" cy="64" r="1.3" fill="var(--pine-orn-gold)" opacity="0.82" />
  </g>

  <!-- 2. Far-right Nordic back pine -->
  <g>
    <rect x="359.5" y="73" width="5" height="14" rx="1" fill="var(--pine-trunk)" />
    <path d="M362 53 Q352.5 65.5 344 74 Q362 77.6 380 74 Q371.5 65.5 362 53 Z" fill="var(--pine-back)" />
    <path d="M362 43.5 Q354.2 53.5 347.5 60 Q362 63.2 376.5 60 Q369.8 53.5 362 43.5 Z" fill="var(--pine-dark)" />
    <path d="M362 35 Q356.8 43 352 48.2 Q362 50.6 372 48.2 Q367.2 43 362 35 Z" fill="var(--pine-mid)" />
    <path d="M362 35 Q357.8 41.2 353.8 45 Q358 46.8 362 45 Q366 46.8 370.2 45 Q366.2 41.2 362 35 Z" fill="var(--snow-top)" opacity="0.92" />
    <path d="M349.6 58.3 Q354.4 56 357.6 55 Q362 57.1 366.4 55 Q369.6 56 374.4 58.3 Q369.5 60.2 365.4 59 Q362 61.2 358.6 59 Q354.5 60.2 349.6 58.3 Z" fill="var(--snow-mid)" opacity="0.88" />
    <path d="M347 71.8 Q352.5 68.8 356 67.6 Q362 70.4 368 67.6 Q371.5 68.8 377 71.8 Q371.5 73.6 366.2 72.3 Q362 74.6 357.8 72.3 Q352.5 73.6 347 71.8 Z" fill="var(--snow-shade)" opacity="0.56" />
    <circle class="pine-twinkle-b" cx="367" cy="53.5" r="1.25" fill="var(--pine-orn-warm)" opacity="0.8" />
    <circle class="pine-twinkle-a" cx="356.5" cy="65.2" r="1.25" fill="var(--pine-orn-gold)" opacity="0.82" />
  </g>

  <!-- 3. Left-center layered Nordic pine -->
  <g>
    <rect x="130.5" y="75" width="7" height="11" rx="1.5" fill="var(--pine-trunk)" />
    <path d="M134 49 Q121.5 65 108.5 74.2 Q134 79.4 159.5 74.2 Q146.5 65 134 49 Z" fill="var(--pine-dark)" />
    <path d="M134 49 Q139.2 63 147.2 75.7 Q153.6 75.2 159.5 74.2 Q146.5 65 134 49 Z" fill="var(--pine-back)" opacity="0.44" />
    <path d="M134 36 Q123.5 49 112.5 58.2 Q134 62.8 155.5 58.2 Q144.5 49 134 36 Z" fill="var(--pine-mid)" />
    <path d="M134 36 Q138.6 48 145.2 59.4 Q150.6 58.9 155.5 58.2 Q144.5 49 134 36 Z" fill="var(--pine-dark)" opacity="0.46" />
    <path d="M134 22.5 Q126.2 33.8 118.5 42.5 Q134 46.2 149.5 42.5 Q141.8 33.8 134 22.5 Z" fill="var(--pine-light)" />
    <!-- Sculpted snow boughs -->
    <path d="M134 22.5 Q128.4 30.8 122.6 37 Q128.2 39.3 134 36.8 Q139.8 39.3 145.4 37 Q139.6 30.8 134 22.5 Z" fill="var(--snow-top)" />
    <path d="M115.2 55.8 Q121 53 125.5 51.6 Q134 55 142.5 51.6 Q147 53 152.8 55.8 Q146.6 58.3 140 56.6 Q134 59.6 128 56.6 Q121.4 58.3 115.2 55.8 Z" fill="var(--snow-top)" opacity="0.94" />
    <path d="M111.2 72 Q117.2 68.5 122 66.8 Q134 71 146 66.8 Q150.8 68.5 156.8 72 Q149.6 74.2 142 72.4 Q134 75.5 126 72.4 Q118.4 74.2 111.2 72 Z" fill="var(--snow-mid)" opacity="0.92" />
    <!-- Delicate garland arcs + twinkling bulbs -->
    <path d="M122.5 46.8 Q134 50.8 145.5 46.8" fill="none" stroke="var(--pine-garland)" stroke-width="0.9" stroke-linecap="round" />
    <path d="M117 61.8 Q134 66.8 151 61.8" fill="none" stroke="var(--pine-garland)" stroke-width="0.9" stroke-linecap="round" />
    <circle class="pine-twinkle-b" cx="126.5" cy="48" r="1.65" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-a" cx="134" cy="49.2" r="1.45" fill="var(--pine-orn-accent)" />
    <circle class="pine-twinkle-c" cx="141.5" cy="48.2" r="1.65" fill="var(--pine-orn-cool)" />
    <circle class="pine-twinkle-c" cx="122" cy="63.4" r="1.75" fill="var(--pine-orn-warm)" />
    <circle class="pine-twinkle-a" cx="134" cy="65.6" r="1.65" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-b" cx="146" cy="63.2" r="1.7" fill="var(--pine-orn-cool)" />
  </g>

  <!-- 4. Right-center layered Nordic pine -->
  <g>
    <rect x="286.5" y="76" width="7" height="10" rx="1.5" fill="var(--pine-trunk)" />
    <path d="M290 51.5 Q278.5 66.2 266.5 75 Q290 79.8 313.5 75 Q301.5 66.2 290 51.5 Z" fill="var(--pine-dark)" />
    <path d="M290 51.5 Q295 64.8 302.2 76.2 Q308.2 75.8 313.5 75 Q301.5 66.2 290 51.5 Z" fill="var(--pine-back)" opacity="0.44" />
    <path d="M290 39 Q280 51.2 270 59.5 Q290 64 310 59.5 Q300 51.2 290 39 Z" fill="var(--pine-mid)" />
    <path d="M290 39 Q294.4 50.8 300.2 60.8 Q305.6 60.2 310 59.5 Q300 51.2 290 39 Z" fill="var(--pine-dark)" opacity="0.46" />
    <path d="M290 26.5 Q282.8 37 275.5 44.8 Q290 48.2 304.5 44.8 Q297.2 37 290 26.5 Z" fill="var(--pine-light)" />
    <!-- Sculpted snow boughs -->
    <path d="M290 26.5 Q284.8 34.4 279.4 40 Q284.8 42.1 290 39.8 Q295.2 42.1 300.6 40 Q295.2 34.4 290 26.5 Z" fill="var(--snow-top)" />
    <path d="M272.8 57.3 Q278 54.6 282.4 53.3 Q290 56.5 297.6 53.3 Q302 54.6 307.2 57.3 Q301.6 59.8 295.5 58.2 Q290 61.1 284.5 58.2 Q278.4 59.8 272.8 57.3 Z" fill="var(--snow-top)" opacity="0.94" />
    <path d="M269.2 73 Q275 69.8 279 68.2 Q290 72 301 68.2 Q305 69.8 310.8 73 Q304 75 297 73.4 Q290 76.2 283 73.4 Q276 75 269.2 73 Z" fill="var(--snow-mid)" opacity="0.92" />
    <!-- Delicate garland arcs + twinkling bulbs -->
    <path d="M279.5 48.8 Q290 52.6 300.5 48.8" fill="none" stroke="var(--pine-garland)" stroke-width="0.9" stroke-linecap="round" />
    <path d="M274 63.2 Q290 68 306 63.2" fill="none" stroke="var(--pine-garland)" stroke-width="0.9" stroke-linecap="round" />
    <circle class="pine-twinkle-c" cx="283.5" cy="50" r="1.6" fill="var(--pine-orn-cool)" />
    <circle class="pine-twinkle-a" cx="290" cy="51.3" r="1.45" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-b" cx="296.8" cy="50.1" r="1.6" fill="var(--pine-orn-warm)" />
    <circle class="pine-twinkle-b" cx="280" cy="64.8" r="1.7" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-c" cx="290" cy="66.8" r="1.55" fill="var(--pine-orn-accent)" />
    <circle class="pine-twinkle-a" cx="300" cy="64.6" r="1.65" fill="var(--pine-orn-warm)" />
  </g>

  <!-- 5. Center hero Nordic pine (tallest, glowing star topper & draped garland) -->
  <g>
    <rect x="208" y="71" width="8" height="12" rx="1.5" fill="var(--pine-trunk)" />
    <path d="M212 45.5 Q196.5 62.5 181 71.8 Q212 78 243 71.8 Q227.5 62.5 212 45.5 Z" fill="var(--pine-dark)" />
    <path d="M212 45.5 Q218.8 60 227.5 73.5 Q235.5 73 243 71.8 Q227.5 62.5 212 45.5 Z" fill="var(--pine-back)" opacity="0.44" />
    <path d="M212 34.2 Q198.5 48.5 186.5 57.6 Q212 62.8 237.5 57.6 Q225.5 48.5 212 34.2 Z" fill="var(--pine-mid)" />
    <path d="M212 34.2 Q217.6 47 224.8 59 Q231.2 58.4 237.5 57.6 Q225.5 48.5 212 34.2 Z" fill="var(--pine-dark)" opacity="0.46" />
    <path d="M212 24.2 Q201.8 36 192.5 43.8 Q212 48 231.5 43.8 Q222.2 36 212 24.2 Z" fill="var(--pine-mid)" />
    <path d="M212 24.2 Q216.4 35 221.8 45.2 Q226.8 44.7 231.5 43.8 Q222.2 36 212 24.2 Z" fill="var(--pine-dark)" opacity="0.42" />
    <path d="M212 14.8 Q204.8 24.4 198 31.4 Q212 34.6 226 31.4 Q219.2 24.4 212 14.8 Z" fill="var(--pine-light)" />
    <!-- Sculpted snow caps across all 4 tiers -->
    <path d="M212 14.8 Q207.1 21.8 202 27 Q207 28.9 212 26.8 Q217 28.9 222 27 Q216.9 21.8 212 14.8 Z" fill="var(--snow-top)" />
    <path d="M195.4 41.8 Q200.8 39.2 204.6 38 Q212 40.9 219.4 38 Q223.2 39.2 228.6 41.8 Q223 44.1 217 42.6 Q212 45.3 207 42.6 Q201 44.1 195.4 41.8 Z" fill="var(--snow-top)" opacity="0.96" />
    <path d="M189.4 55.2 Q195.8 51.8 200.5 50.2 Q212 54.5 223.5 50.2 Q228.2 51.8 234.6 55.2 Q227.6 57.7 220 55.8 Q212 59.1 204 55.8 Q196.4 57.7 189.4 55.2 Z" fill="var(--snow-top)" opacity="0.95" />
    <path d="M184 69.6 Q191.2 65.5 196.4 63.8 Q212 68.7 227.6 63.8 Q232.8 65.5 240 69.6 Q231.8 72.3 223 70.2 Q212 73.7 201 70.2 Q192.2 72.3 184 69.6 Z" fill="var(--snow-mid)" opacity="0.95" />
    <!-- Delicate miniature garland arcs -->
    <path d="M200.5 34 Q212 37.8 223.5 34" fill="none" stroke="var(--pine-garland)" stroke-width="0.95" stroke-linecap="round" />
    <path d="M195.5 47.4 Q212 52.3 228.5 47.4" fill="none" stroke="var(--pine-garland)" stroke-width="0.95" stroke-linecap="round" />
    <path d="M189.2 61 Q212 66.5 234.8 61" fill="none" stroke="var(--pine-garland)" stroke-width="0.95" stroke-linecap="round" />
    <!-- Twinkling garland bulbs -->
    <circle class="pine-twinkle-a" cx="205" cy="34.8" r="1.6" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-b" cx="212" cy="36" r="1.45" fill="var(--pine-orn-accent)" />
    <circle class="pine-twinkle-c" cx="219" cy="34.6" r="1.6" fill="var(--pine-orn-cool)" />
    <circle class="pine-twinkle-c" cx="200.5" cy="48.2" r="1.8" fill="var(--pine-orn-warm)" />
    <circle class="pine-twinkle-a" cx="208.2" cy="49.7" r="1.55" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-b" cx="215.8" cy="49.6" r="1.6" fill="var(--pine-orn-accent)" />
    <circle class="pine-twinkle-b" cx="223.5" cy="48" r="1.8" fill="var(--pine-orn-cool)" />
    <circle class="pine-twinkle-b" cx="195.8" cy="61.6" r="1.9" fill="var(--pine-orn-cool)" />
    <circle class="pine-twinkle-c" cx="203.8" cy="63.3" r="1.75" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-a" cx="212" cy="64.1" r="1.85" fill="var(--pine-orn-warm)" />
    <circle class="pine-twinkle-c" cx="220.2" cy="63.3" r="1.75" fill="var(--pine-orn-gold)" />
    <circle class="pine-twinkle-b" cx="228.2" cy="61.5" r="1.9" fill="var(--pine-orn-accent)" />
    <!-- Crisp glowing star topper (opacity-only halo, zero blur) -->
    <path class="pine-star-glow" d="M212 0.8 L214.6 8.6 L222.4 11 L214.6 13.4 L212 21.2 L209.4 13.4 L201.6 11 L209.4 8.6 Z" fill="var(--pine-orn-gold)" />
    <path d="M212 5 L213.7 9.2 L218.2 9.5 L214.7 12.2 L215.8 16.5 L212 14.1 L208.2 16.5 L209.3 12.2 L205.8 9.5 L210.3 9.2 Z" fill="var(--pine-orn-gold)" />
    <circle cx="212" cy="11" r="1.35" fill="#ffffff" opacity="0.92" />
  </g>

  <!-- Curved layered snowbank base flush along bottom of .hero -->
  <g>
    <path d="M0 92 Q50 79 112 78 Q166 77 214 73 Q272 78 330 77 Q382 79 420 92 Z" fill="var(--snow-shade)" />
    <path d="M12 92 Q68 80 132 81.5 Q178 81.5 214 77.5 Q258 82.5 312 80.5 Q370 79.5 408 92 Z" fill="var(--snow-top)" />
    <path d="M16 90.6 Q70 80 132 81.5 Q178 81.5 214 77.5 Q258 82.5 312 80.5 Q368 79.5 404 90.6" fill="none" stroke="var(--snow-rim)" stroke-width="1.1" stroke-linecap="round" />
    <path d="M114 86.2 Q134 83.2 154 86.2" fill="none" stroke="var(--snow-mid)" stroke-width="1.2" stroke-linecap="round" opacity="0.82" />
    <path d="M190 84.5 Q212 81.2 234 84.5" fill="none" stroke="var(--snow-mid)" stroke-width="1.3" stroke-linecap="round" opacity="0.86" />
    <path d="M272 86.2 Q290 83.4 308 86.2" fill="none" stroke="var(--snow-mid)" stroke-width="1.2" stroke-linecap="round" opacity="0.82" />
  </g>
</svg>`;

  const SIDEBAR_SNOWBANK_SVG = `<svg viewBox="0 0 242 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <path d="M0 11 Q36 3 82 8.5 Q128 13.5 174 6 Q212 1.5 242 9 L242 24 L0 24 Z" fill="var(--snow-shade)" opacity="0.72" />
  <path d="M0 15 Q42 7.5 94 13 Q144 17.5 190 10 Q220 5.5 242 12 L242 24 L0 24 Z" fill="var(--snow-mid)" opacity="0.92" />
  <path d="M0 17.5 Q34 10.5 76 15.2 Q126 19.6 172 12.2 Q210 6.8 242 14.5 L242 24 L0 24 Z" fill="var(--snow-top)" />
  <path d="M0 17.5 Q34 10.5 76 15.2 Q126 19.6 172 12.2 Q210 6.8 242 14.5" fill="none" stroke="var(--snow-rim)" stroke-width="1" />
  <path d="M18 20.6 Q42 18 66 20.6" fill="none" stroke="var(--snow-mid)" stroke-width="1" stroke-linecap="round" opacity="0.82" />
  <path d="M112 21.4 Q134 19.2 154 21.4" fill="none" stroke="var(--snow-mid)" stroke-width="0.95" stroke-linecap="round" opacity="0.76" />
  <path d="M174 19.6 Q198 17.2 222 19.6" fill="none" stroke="var(--snow-mid)" stroke-width="1" stroke-linecap="round" opacity="0.84" />
  <g fill="var(--sparkle-color)">
    <path class="sky-sparkle-a" d="M52 3.2 L52.9 5.6 L55.3 6.5 L52.9 7.4 L52 9.8 L51.1 7.4 L48.7 6.5 L51.1 5.6 Z" />
    <path class="sky-sparkle-b" d="M204 2.4 L204.8 4.6 L207 5.4 L204.8 6.2 L204 8.4 L203.2 6.2 L201 5.4 L203.2 4.6 Z" />
    <circle cx="128" cy="8.5" r="0.85" opacity="0.6" />
  </g>
</svg>`;

  const BRAND_CAP_SVG = `<svg viewBox="0 0 48 9" aria-hidden="true" focusable="false">
  <path d="M1.5 4.8 Q9 1.4 19.5 1.9 Q30.5 0.4 40.5 2.4 Q44.5 3.2 46.5 4.8 Q42 7.2 35.5 6 Q28.5 8.4 21 6.2 Q13 7.5 6.8 5.9 Q3.2 6.4 1.5 4.8 Z" fill="var(--snow-shade)" opacity="0.85" />
  <path d="M2.8 4.5 Q10 1.5 19.5 2 Q30 0.6 39.8 2.5 Q43.5 3.2 45.2 4.5 Q41 6 35 5.1 Q28.5 6.9 21.5 5.1 Q13.8 6.2 7.8 5 Q4.4 5.4 2.8 4.5 Z" fill="var(--snow-top)" />
  <path d="M5.2 3.6 Q11.5 1.7 19.5 2.1 Q29.5 0.9 39 2.7 Q42.2 3.4 43.8 4" fill="none" stroke="var(--snow-rim)" stroke-width="0.75" stroke-linecap="round" />
</svg>`;

  const MAIN_CORNER_LEFT_SVG = `<svg viewBox="0 0 148 16" aria-hidden="true" focusable="false">
  <path d="M2 6.5 Q16 1.8 38 2.2 Q64 0.3 90 2.8 Q118 1.2 138 4 Q144 4.8 146 6.5 Q138 9.2 128 7.8 Q114 11.8 100 8.2 Q82 10.6 66 8.4 Q46 13.4 28 8.6 Q14 11.2 2 6.5 Z" fill="var(--snow-shade)" opacity="0.86" />
  <path d="M4 6 Q18 2 38 2.3 Q64 0.6 90 3 Q117 1.5 137 4.2 Q142 4.9 144 6 Q135 7.9 125 6.8 Q112 9.8 99 7.1 Q82 9 66 7.2 Q47 11 30 7.4 Q16 9 4 6 Z" fill="var(--snow-top)" />
  <path d="M8 4.9 Q20 2.3 38 2.6 Q64 1.1 90 3.3 Q116 2 135 4.5 Q140 5.1 142 5.7" fill="none" stroke="var(--snow-rim)" stroke-width="0.95" stroke-linecap="round" />
  <path class="sky-sparkle-a" d="M58 10.5 L58.7 12.4 L60.6 13.1 L58.7 13.8 L58 15.7 L57.3 13.8 L55.4 13.1 L57.3 12.4 Z" fill="var(--sparkle-color)" />
</svg>`;

  const MAIN_CORNER_RIGHT_SVG = `<svg viewBox="0 0 128 15" aria-hidden="true" focusable="false">
  <path d="M2 6 Q18 2 38 2.5 Q62 0.2 86 2.8 Q108 1.5 122 4.2 Q125 4.8 126 6 Q118 8.8 108 7.5 Q94 11.2 80 7.9 Q62 10 46 7.8 Q28 11.6 14 7.8 Q6 8.8 2 6 Z" fill="var(--snow-shade)" opacity="0.86" />
  <path d="M4 5.6 Q19 2.1 38 2.6 Q62 0.5 86 3 Q107 1.8 120 4.3 Q123 4.8 124 5.6 Q116 7.4 106 6.5 Q93 9.4 79 6.8 Q62 8.4 46 6.6 Q29 9.6 16 6.8 Q8 7.6 4 5.6 Z" fill="var(--snow-top)" />
  <path d="M8 4.6 Q21 2.4 38 2.8 Q62 1 86 3.3 Q106 2.1 119 4.6" fill="none" stroke="var(--snow-rim)" stroke-width="0.9" stroke-linecap="round" />
  <path class="sky-sparkle-b" d="M98 9.6 L98.6 11.3 L100.3 11.9 L98.6 12.5 L98 14.2 L97.4 12.5 L95.7 11.9 L97.4 11.3 Z" fill="var(--sparkle-color)" />
</svg>`;

  const HERO_CAP_LEFT_SVG = `<svg viewBox="0 0 180 18" aria-hidden="true" focusable="false">
  <path d="M2 7 Q18 2 44 2.5 Q68 0 96 2.5 Q128 0.8 154 3.5 Q170 4.5 178 7 Q168 10 156 8.5 Q142 13 128 9 Q110 11.2 94 9.5 Q76 14.6 58 9.2 Q40 12.8 22 8.8 Q10 9.8 2 7 Z" fill="var(--snow-shade)" />
  <path d="M4 6.5 Q20 2 44 2.5 Q68 0 96 2.5 Q128 0.8 154 3.5 Q169 4.5 176 6.5 Q164 8.5 152 7.5 Q139 10.8 126 7.8 Q108 9.4 94 8 Q76 12.2 58 7.8 Q41 10.6 23 7.6 Q12 8.5 4 6.5 Z" fill="var(--snow-top)" />
  <path d="M8 5.2 Q22 2.2 44 2.7 Q68 0.5 96 2.8 Q128 1.2 154 3.8 Q166 4.6 173 6" fill="none" stroke="var(--snow-rim)" stroke-width="1" stroke-linecap="round" />
</svg>`;

  const HERO_CAP_RIGHT_SVG = `<svg viewBox="0 0 124 16" aria-hidden="true" focusable="false">
  <path d="M2 6 Q20 1.8 42 2.2 Q68 0.2 92 2.8 Q112 3.4 122 6 Q111 9.2 98 7.8 Q84 11.8 68 8.2 Q50 10.6 34 8 Q18 10.6 2 6 Z" fill="var(--snow-shade)" />
  <path d="M4 5.6 Q21 1.8 42 2.2 Q68 0.2 92 2.8 Q111 3.4 120 5.6 Q109 7.8 96 6.8 Q83 10 68 7 Q50 8.9 34 6.8 Q19 8.9 4 5.6 Z" fill="var(--snow-top)" />
  <path d="M8 4.6 Q22 2 42 2.4 Q68 0.6 92 3 Q108 3.6 116 5.2" fill="none" stroke="var(--snow-rim)" stroke-width="0.95" stroke-linecap="round" />
</svg>`;

  const NY_CAP_SVG = `<svg viewBox="0 0 96 10" aria-hidden="true" focusable="false">
  <path d="M1.8 4.4 Q15 1.2 31.5 1.6 Q51 0.1 69.5 1.9 Q84.5 2.2 94.2 4.4 Q86 6.4 76 5.6 Q64.5 8 53 5.8 Q38 7.1 25 5.6 Q13.5 6.9 1.8 4.4 Z" fill="var(--snow-shade)" />
  <path d="M3.4 4.1 Q15.5 1.3 31.5 1.7 Q50.5 0.3 69 2 Q83.8 2.3 92.6 4.1 Q84.2 5.6 74.5 4.9 Q63.8 6.8 53 4.9 Q38 6 25 4.9 Q14 5.9 3.4 4.1 Z" fill="var(--snow-top)" />
  <path d="M6.8 3.3 Q16 1.5 31.5 1.8 Q50.5 0.5 69 2.2 Q82 2.4 89.5 3.7" fill="none" stroke="var(--snow-rim)" stroke-width="0.8" stroke-linecap="round" />
</svg>`;

  // Ultra-delicate minimalist card edge tufts matching festive.css (44x10 & 32x9)
  const CARD_CAP_VARIANTS = [
    `<svg viewBox="0 0 44 10" aria-hidden="true" focusable="false">
  <path d="M1 5.4 Q8 1.4 18.5 1.9 Q30 0.4 43 5.4 Q36.5 7.8 30 6.8 Q22.5 9.4 15.5 6.8 Q7.5 8.2 1 5.4 Z" fill="var(--snow-shade)" opacity="0.82" />
  <path d="M2.6 5 Q9.2 1.6 18.5 2 Q29.5 0.7 41.4 5 Q35.2 6.6 29.2 5.8 Q22.5 7.8 16.2 5.8 Q8.2 6.8 2.6 5 Z" fill="var(--snow-top)" />
  <path d="M5.2 4 Q11.5 1.9 18.5 2.2 Q29 1.1 38.8 4.2" fill="none" stroke="var(--snow-rim)" stroke-width="0.75" stroke-linecap="round" />
</svg>`,
    `<svg viewBox="0 0 32 9" aria-hidden="true" focusable="false">
  <path d="M1 4.8 Q7 1.2 15 1.8 Q24 0.6 31 4.8 Q26 7 21 6 Q15 8.4 10 6 Q5 7 1 4.8 Z" fill="var(--snow-shade)" opacity="0.8" />
  <path d="M2.2 4.5 Q8 1.4 15 1.9 Q23.5 0.8 29.8 4.5 Q25 5.9 20.5 5.2 Q15 6.9 10.5 5.1 Q5.5 6 2.2 4.5 Z" fill="var(--snow-top)" />
  <path d="M4.5 3.6 Q9 1.7 15 2.1 Q22.5 1.2 27.6 3.7" fill="none" stroke="var(--snow-rim)" stroke-width="0.7" stroke-linecap="round" />
</svg>`,
    `<svg viewBox="0 0 44 10" aria-hidden="true" focusable="false">
  <path d="M1 5.6 Q10 1.6 21 2.2 Q33 0.5 43 5.6 Q36.5 7.9 29.5 6.8 Q22 9.5 14.5 6.9 Q7.5 8.1 1 5.6 Z" fill="var(--snow-shade)" opacity="0.82" />
  <path d="M2.5 5.2 Q10.8 1.8 21 2.3 Q32.4 0.8 41.5 5.2 Q35.4 6.7 29.2 5.8 Q22 7.9 15.2 5.8 Q8.2 6.8 2.5 5.2 Z" fill="var(--snow-top)" />
  <path d="M5.4 4.1 Q12 2.1 21 2.5 Q31.4 1.2 38.8 4.4" fill="none" stroke="var(--snow-rim)" stroke-width="0.75" stroke-linecap="round" />
</svg>`,
  ];

  const THEME_FLAKE_COLORS = {
    oled: "#f1f5f9",
    crimson: "#fff1f2",
    indigo: "#e0e7ff",
    arctic: "#e0f2fe",
  };

  const snowState = {
    initialized: false,
    canvas: null,
    ctx: null,
    width: 0,
    height: 0,
    dpr: 1,
    flakes: [],
    burstFlakes: [],
    rafId: 0,
    timerId: 0,
    lastTime: 0,
    clock: 0,
    observer: null,
    pageObserver: null,
    pageRaf: 0,
    reducedMotion: false,
    manualMotionOverride: false,
    // Dynamic gust cycle: quiet whisper moments alternating with gentle breezy snow waves
    phase: "calm",
    phaseTimer: 3.4,
    targetCount: 8,
    windX: 4,
    targetWindX: 4,
    windDir: 1,
    spawnAccum: 0,
    // Brush-clear state
    brushing: false,
    brushTimer: 0,
    ambientFade: 1,
  };

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function isSnowEnabled() {
    return document.documentElement.dataset.snow !== "off";
  }

  function shouldAnimate() {
    return !snowState.reducedMotion || snowState.manualMotionOverride;
  }

  function ensureAmbientFlakes() {
    if (snowState.flakes.length > 0) return;
    const w = snowState.width || window.innerWidth || 1200;
    const h = snowState.height || window.innerHeight || 760;
    enterCalmPhase();
    snowState.flakes = Array.from({ length: snowState.targetCount }, () =>
      makeAmbientFlake(w, h, "anywhere")
    );
  }

  function currentFlakeColor() {
    const t = document.documentElement.getAttribute("data-theme") || "oled";
    return THEME_FLAKE_COLORS[t] || THEME_FLAKE_COLORS.oled;
  }

  function makeAmbientFlake(w, h, mode) {
    // mode: "anywhere" | "top" | "upwind"
    const isCrystal = Math.random() < 0.17;
    const depth = rand(0.65, 1.22);
    let x = Math.random() * w;
    let y = mode === "anywhere" ? Math.random() * h : rand(-28, -6);
    if (mode === "upwind" && Math.abs(snowState.windX) > 10) {
      if (Math.random() < 0.45) {
        x = snowState.windX > 0 ? rand(-24, -6) : rand(w + 6, w + 24);
        y = rand(-10, h * 0.72);
      }
    }
    return {
      x,
      y,
      r: isCrystal ? rand(2.3, 4.0) : rand(0.75, 1.75),
      vy: (isCrystal ? rand(18, 29) : rand(23, 42)) * depth,
      windFactor: (isCrystal ? 0.9 : 0.7) + depth * 0.32,
      driftAmp: rand(7, 15),
      driftFreq: rand(0.5, 1.0),
      phase: rand(0, Math.PI * 2),
      // Paired with #snowCanvas opacity (0.48 OLED / 0.68 arctic) -> effective ~0.12-0.33 on OLED
      alpha: isCrystal ? rand(0.36, 0.68) : rand(0.26, 0.54),
      isCrystal,
      rot: rand(0, Math.PI),
      vrot: (Math.random() - 0.5) * 0.85,
    };
  }

  function makeBurstFlake(x, y, vx, vy) {
    const isCrystal = Math.random() < 0.22;
    return {
      x,
      y,
      vx,
      vy,
      r: isCrystal ? rand(2.2, 3.8) : rand(0.85, 2.0),
      alpha: isCrystal ? rand(0.48, 0.78) : rand(0.42, 0.74),
      life: 0,
      maxLife: rand(0.6, 1.18),
      isCrystal,
      rot: rand(0, Math.PI),
      vrot: (Math.random() - 0.5) * 2.4,
    };
  }

  function spawnBurst(originX, originY, count, sweepWide) {
    const w = snowState.width || window.innerWidth || 1200;
    const h = snowState.height || window.innerHeight || 760;
    for (let i = 0; i < count; i++) {
      let x = originX;
      let y = originY;
      let vx;
      let vy;
      if (sweepWide) {
        const fromEdge = i % 3;
        if (fromEdge === 0) {
          x = rand(20, 220);
          y = rand(h * 0.65, h - 18);
          vx = rand(25, 120);
          vy = rand(-95, -20);
        } else {
          x = rand(20, w - 20);
          y = rand(18, Math.min(260, h * 0.42));
          vx = rand(-55, 110);
          vy = rand(-65, 35);
        }
      } else {
        const angle = rand(-Math.PI * 0.92, -Math.PI * 0.08);
        const speed = rand(36, 138);
        vx = Math.cos(angle) * speed + rand(-18, 18);
        vy = Math.sin(angle) * speed - rand(8, 28);
      }
      snowState.burstFlakes.push(makeBurstFlake(x, y, vx, vy));
    }
    if (snowState.burstFlakes.length > 140) {
      snowState.burstFlakes.splice(0, snowState.burstFlakes.length - 140);
    }
  }

  function enterCalmPhase() {
    snowState.phase = "calm";
    snowState.phaseTimer = rand(8.5, 15.5);
    snowState.targetCount = Math.round(rand(6, 9));
    snowState.targetWindX = snowState.windDir * rand(2, 6);
  }

  function enterGustPhase() {
    snowState.phase = "gust";
    snowState.phaseTimer = rand(6.2, 8.8);
    snowState.targetCount = Math.round(rand(22, 32));
    // Alternate diagonal breeze gently with occasional switch
    if (Math.random() < 0.35) snowState.windDir *= -1;
    snowState.targetWindX = snowState.windDir * rand(24, 44);
  }

  function updateWeather(dt) {
    if (!isSnowEnabled() || snowState.brushing) return;
    snowState.phaseTimer -= dt;
    if (snowState.phaseTimer <= 0) {
      if (snowState.phase === "calm") enterGustPhase();
      else enterCalmPhase();
    }
    const windLerp = Math.min(1, dt * 0.95);
    snowState.windX += (snowState.targetWindX - snowState.windX) * windLerp;

    if (snowState.flakes.length < snowState.targetCount) {
      const rate = snowState.phase === "gust" ? 7.5 : 2.2;
      snowState.spawnAccum += rate * dt;
      while (snowState.spawnAccum >= 1 && snowState.flakes.length < snowState.targetCount) {
        snowState.spawnAccum -= 1;
        snowState.flakes.push(makeAmbientFlake(snowState.width, snowState.height, "upwind"));
      }
    } else {
      snowState.spawnAccum = 0;
    }
  }

  function drawCrystal(ctx, x, y, size, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    // 6-arm crisp crystal (3 crossing axes at 60 deg steps)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      const dx = Math.cos(a) * size;
      const dy = Math.sin(a) * size;
      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
      if (size >= 3.0) {
        const bx = Math.cos(a) * (size * 0.62);
        const by = Math.sin(a) * (size * 0.62);
        const barbLen = size * 0.3;
        const leftA = a + 0.58;
        const rightA = a - 0.58;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(leftA) * barbLen, by + Math.sin(leftA) * barbLen);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(rightA) * barbLen, by + Math.sin(rightA) * barbLen);
        ctx.moveTo(-bx, -by);
        ctx.lineTo(-bx - Math.cos(leftA) * barbLen, -by - Math.sin(leftA) * barbLen);
        ctx.moveTo(-bx, -by);
        ctx.lineTo(-bx - Math.cos(rightA) * barbLen, -by - Math.sin(rightA) * barbLen);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function resizeCanvas() {
    if (!snowState.canvas || !snowState.ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (snowState.width === w && snowState.height === h && snowState.dpr === dpr) return;
    snowState.width = w;
    snowState.height = h;
    snowState.dpr = dpr;
    snowState.canvas.width = Math.max(1, Math.floor(w * dpr));
    snowState.canvas.height = Math.max(1, Math.floor(h * dpr));
    snowState.canvas.style.width = `${w}px`;
    snowState.canvas.style.height = `${h}px`;
    snowState.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function clearCanvas() {
    if (!snowState.ctx) return;
    snowState.ctx.clearRect(0, 0, snowState.width, snowState.height);
  }

  function drawFrame(dt) {
    const { ctx, width, height, flakes, burstFlakes } = snowState;
    if (!ctx || width <= 0 || height <= 0) return;

    ctx.clearRect(0, 0, width, height);
    const color = currentFlakeColor();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.lineCap = "round";

    snowState.clock += dt;
    if (dt > 0) updateWeather(dt);

    if (snowState.brushing && dt > 0) {
      snowState.ambientFade = Math.max(0, snowState.ambientFade - dt * 2.1);
    } else if (isSnowEnabled() && snowState.ambientFade < 1 && dt > 0) {
      snowState.ambientFade = Math.min(1, snowState.ambientFade + dt * 2.5);
    }

    const showAmbient = isSnowEnabled() || snowState.brushing;
    if (showAmbient && snowState.ambientFade > 0.01) {
      const keep = [];
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (dt > 0) {
          const brushPush = snowState.brushing ? 120 * snowState.windDir : 0;
          f.y += (f.vy + (snowState.brushing ? 35 : 0)) * dt;
          f.x +=
            ((snowState.windX + brushPush) * f.windFactor +
              Math.sin(snowState.clock * f.driftFreq + f.phase) * f.driftAmp) *
            dt;
          f.rot += f.vrot * dt;
        }

        const outBottom = f.y > height + 16;
        const outLeft = f.x < -30;
        const outRight = f.x > width + 30;
        if (outBottom || outLeft || outRight) {
          if (!snowState.brushing && isSnowEnabled() && keep.length + (flakes.length - i - 1) < snowState.targetCount) {
            const nf = makeAmbientFlake(width, height, "upwind");
            if (outLeft) {
              nf.x = width + rand(8, 22);
              nf.y = rand(-10, height * 0.78);
            } else if (outRight) {
              nf.x = rand(-22, -8);
              nf.y = rand(-10, height * 0.78);
            }
            keep.push(nf);
          }
          continue;
        }

        ctx.globalAlpha = f.alpha * snowState.ambientFade;
        if (f.isCrystal) {
          drawCrystal(ctx, f.x, f.y, f.r, f.rot);
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
        keep.push(f);
      }
      snowState.flakes = keep;
    }

    if (burstFlakes.length > 0) {
      const alive = [];
      for (let i = 0; i < burstFlakes.length; i++) {
        const b = burstFlakes[i];
        if (dt > 0) {
          b.life += dt;
          b.vx *= Math.pow(0.28, dt);
          b.vy += 125 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.rot += b.vrot * dt;
        }
        if (b.life >= b.maxLife) continue;
        const t = b.life / b.maxLife;
        const fade = Math.pow(1 - t, 1.45);
        ctx.globalAlpha = b.alpha * fade;
        if (b.isCrystal) {
          drawCrystal(ctx, b.x, b.y, b.r, b.rot);
        } else {
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
        alive.push(b);
      }
      snowState.burstFlakes = alive;
    }

    ctx.globalAlpha = 1;
  }

  function hasActiveCanvasWork() {
    return isSnowEnabled() || snowState.brushing || snowState.burstFlakes.length > 0;
  }

  const SNOW_FRAME_MS_FOCUSED = 1000 / 24;
  const SNOW_FRAME_MS_IDLE = 1000 / 12;

  function stopLoop() {
    if (snowState.timerId) {
      clearTimeout(snowState.timerId);
      snowState.timerId = 0;
    }
    if (snowState.rafId) {
      cancelAnimationFrame(snowState.rafId);
      snowState.rafId = 0;
    }
    snowState.lastTime = 0;
  }

  function scheduleTick() {
    if (snowState.timerId || snowState.rafId || document.hidden || !hasActiveCanvasWork() || !shouldAnimate()) return;
    const delay = document.hasFocus() ? SNOW_FRAME_MS_FOCUSED : SNOW_FRAME_MS_IDLE;
    snowState.timerId = window.setTimeout(() => {
      snowState.timerId = 0;
      if (!document.hidden && hasActiveCanvasWork() && shouldAnimate()) {
        snowState.rafId = requestAnimationFrame(tick);
      }
    }, delay);
  }

  function tick(ts) {
    snowState.rafId = 0;
    if (document.hidden || !hasActiveCanvasWork() || !shouldAnimate()) {
      if (!hasActiveCanvasWork()) clearCanvas();
      return;
    }
    const dt = snowState.lastTime ? Math.min((ts - snowState.lastTime) / 1000, 0.08) : 0.042;
    snowState.lastTime = ts;
    drawFrame(dt);
    if (hasActiveCanvasWork() && shouldAnimate() && !document.hidden) {
      scheduleTick();
    } else if (!hasActiveCanvasWork()) {
      clearCanvas();
    }
  }

  function syncLoop() {
    if (!snowState.initialized) return;
    if (!hasActiveCanvasWork()) {
      stopLoop();
      clearCanvas();
      return;
    }
    if (document.hidden) {
      stopLoop();
      return;
    }
    if (!shouldAnimate()) {
      stopLoop();
      if (isSnowEnabled()) {
        ensureAmbientFlakes();
        drawFrame(0);
      } else {
        clearCanvas();
      }
      return;
    }
    if (!snowState.rafId && !snowState.timerId) {
      snowState.lastTime = 0;
      scheduleTick();
    }
  }

  function createEl(tag, className, html) {
    const el = document.createElement(tag);
    el.className = className;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = html;
    return el;
  }

  function decorateCards() {
    const host = document.getElementById("pageHost");
    if (!host) return;

    const cards = host.querySelectorAll(".card");
    let idx = 0;
    for (const card of cards) {
      // Never clutter nested sub-cards, hidden cards, wallpaper grids, drag wraps, or clipped overflow cards
      if (
        card.hidden ||
        card.parentElement?.closest(".card") ||
        card.closest("#wrapLand, #wrapPort, #schRows, .wp-card, .wp-grid") ||
        card.style.overflow === "hidden"
      ) {
        continue;
      }
      if (card.dataset.snowDecorated === "1" || card.querySelector(":scope > .card-snowcap")) {
        idx++;
        continue;
      }
      const sideClass = idx % 2 === 0 ? "card-snowcap-right" : "card-snowcap-left";
      const variantIdx = idx % CARD_CAP_VARIANTS.length;
      const sizeClass = variantIdx === 1 ? "card-snowcap-sm" : "";
      card.dataset.snowCard = "1";
      card.dataset.snowDecorated = "1";
      card.appendChild(
        createEl(
          "div",
          `snow-cap card-snowcap ${sideClass}${sizeClass ? " " + sizeClass : ""}`,
          CARD_CAP_VARIANTS[variantIdx]
        )
      );
      idx++;
    }
  }

  function cancelPageSnow() {
    if (snowState.pageRaf) {
      cancelAnimationFrame(snowState.pageRaf);
      snowState.pageRaf = 0;
    }
  }

  function schedulePageSnow() {
    if (!isSnowEnabled() && !snowState.brushing) return;
    if (snowState.pageRaf) return;
    snowState.pageRaf = requestAnimationFrame(() => {
      snowState.pageRaf = 0;
      if (isSnowEnabled() || snowState.brushing) injectStaticSnow();
    });
  }

  function removeStaticSnow() {
    cancelPageSnow();
    document
      .querySelectorAll(
        ".snow-cap, .sidebar-snowbank, .brand-snowcap, .card-snowcap, .main-snowcap-left, .main-snowcap-right"
      )
      .forEach((el) => el.remove());
    document.querySelectorAll("[data-snow-decorated], [data-snow-card]").forEach((el) => {
      delete el.dataset.snowDecorated;
      delete el.dataset.snowCard;
    });
  }

  function ensurePageObserver() {
    if (snowState.pageObserver || typeof MutationObserver !== "function") return;
    const host = document.getElementById("pageHost");
    if (!host) return;
    snowState.pageObserver = new MutationObserver((mutations) => {
      if (!isSnowEnabled() && !snowState.brushing) return;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (
            node.classList &&
            (node.classList.contains("snow-cap") || node.classList.contains("sidebar-snowbank"))
          ) {
            continue;
          }
          if (
            (node.matches && node.matches(".card, .hero, .ny-badge")) ||
            (node.querySelector && node.querySelector(".card, .hero, .ny-badge"))
          ) {
            schedulePageSnow();
            return;
          }
        }
      }
    });
    snowState.pageObserver.observe(host, { childList: true, subtree: true });
  }

  function heroSceneSvg() {
    return HERO_SCENE_SVG;
  }

  function injectStaticSnow() {
    ensurePageObserver();
    if (!isSnowEnabled() && !snowState.brushing) return;

    const sidebar = document.querySelector(".sidebar");
    if (sidebar) {
      if (!sidebar.querySelector(":scope > .sidebar-snowbank")) {
        sidebar.appendChild(createEl("div", "sidebar-snowbank", SIDEBAR_SNOWBANK_SVG));
      }
      const brand = sidebar.querySelector(".brand");
      if (brand && !brand.querySelector(":scope > .brand-snowcap")) {
        brand.dataset.snowDecorated = "1";
        brand.appendChild(createEl("div", "snow-cap brand-snowcap", BRAND_CAP_SVG));
      }
    }

    // Mount top corner main drifts directly on .app-shell so #pageHost re-renders & scrolling never wipe them
    const appShell = document.querySelector(".app-shell");
    if (appShell) {
      if (!appShell.querySelector(":scope > .main-snowcap-left")) {
        appShell.appendChild(createEl("div", "snow-cap main-snowcap-left", MAIN_CORNER_LEFT_SVG));
      }
      if (!appShell.querySelector(":scope > .main-snowcap-right")) {
        appShell.appendChild(createEl("div", "snow-cap main-snowcap-right", MAIN_CORNER_RIGHT_SVG));
      }
    }

    const hero = document.querySelector(".hero");
    if (hero) {
      if (!hero.querySelector(":scope > .hero-snowcap-left")) {
        hero.appendChild(createEl("div", "snow-cap hero-snowcap hero-snowcap-left", HERO_CAP_LEFT_SVG));
      }
      if (!hero.querySelector(":scope > .hero-snowcap-right")) {
        hero.appendChild(createEl("div", "snow-cap hero-snowcap hero-snowcap-right", HERO_CAP_RIGHT_SVG));
      }
      const nyBadge = hero.querySelector(".ny-badge");
      if (nyBadge && !nyBadge.querySelector(":scope > .ny-snowcap")) {
        nyBadge.appendChild(createEl("div", "snow-cap ny-snowcap", NY_CAP_SVG));
      }
    }

    decorateCards();
    ensurePageObserver();
  }

  function clearBrushTimer() {
    if (snowState.brushTimer) {
      clearTimeout(snowState.brushTimer);
      snowState.brushTimer = 0;
    }
  }

  function setSnowEnabled(enabled, options) {
    const on = Boolean(enabled);
    const wasOff = document.documentElement.dataset.snow === "off";
    const explicitManual = Boolean(options && options.manual) || (on && snowState.initialized && wasOff);
    clearBrushTimer();
    snowState.brushing = false;
    snowState.ambientFade = 1;
    delete document.documentElement.dataset.snowBrushing;
    document.documentElement.dataset.snow = on ? "on" : "off";

    if (on) {
      if (explicitManual) {
        snowState.manualMotionOverride = true;
        document.documentElement.dataset.snowMotion = "force";
      }
      injectStaticSnow();
      if (snowState.initialized) ensureAmbientFlakes();
    } else {
      snowState.manualMotionOverride = false;
      delete document.documentElement.dataset.snowMotion;
      snowState.burstFlakes = [];
      snowState.flakes = [];
      removeStaticSnow();
    }
    syncLoop();
    return on;
  }

  function brushSnow(arg) {
    // Explicit false: play sweeping flurry puff + brushing fade, then switch snow OFF cleanly.
    if (arg === false) {
      if (!isSnowEnabled() && !snowState.brushing) {
        removeStaticSnow();
        return false;
      }
      clearBrushTimer();
      snowState.brushing = true;
      document.documentElement.dataset.snowBrushing = "1";

      if (snowState.initialized && shouldAnimate() && !document.hidden) {
        spawnBurst(0, 0, 38, true);
        syncLoop();
        snowState.brushTimer = window.setTimeout(() => {
          snowState.brushTimer = 0;
          snowState.brushing = false;
          snowState.ambientFade = 1;
          snowState.manualMotionOverride = false;
          snowState.burstFlakes = [];
          snowState.flakes = [];
          document.documentElement.dataset.snow = "off";
          delete document.documentElement.dataset.snowBrushing;
          delete document.documentElement.dataset.snowMotion;
          removeStaticSnow();
          syncLoop();
        }, 620);
      } else {
        setSnowEnabled(false);
      }
      return false;
    }

    // Explicit true: restore snow immediately with a gentle welcoming puff (honors manual toggle even with reduced-motion).
    if (arg === true) {
      setSnowEnabled(true, { manual: true });
      if (snowState.initialized && shouldAnimate() && !document.hidden) {
        spawnBurst(0, 0, 26, true);
        syncLoop();
      }
      return true;
    }

    // 0-arg, event, element, or { burstOnly, x, y }: playful puff without altering persisted snow state.
    if (!snowState.initialized || !shouldAnimate() || document.hidden) return isSnowEnabled();
    let x = null;
    let y = null;
    if (arg && typeof arg === "object") {
      if (typeof arg.clientX === "number" && typeof arg.clientY === "number") {
        x = arg.clientX;
        y = arg.clientY;
      } else if (typeof arg.x === "number" && typeof arg.y === "number") {
        x = arg.x;
        y = arg.y;
      } else if (typeof arg.getBoundingClientRect === "function") {
        const rect = arg.getBoundingClientRect();
        x = rect.left + rect.width * 0.5;
        y = rect.top + Math.min(rect.height * 0.35, 16);
      }
    }
    if (x !== null && y !== null) spawnBurst(x, y, 26, false);
    else spawnBurst(0, 0, 34, true);
    syncLoop();
    return isSnowEnabled();
  }

  function initSnowCanvas() {
    const canvas = document.getElementById("snowCanvas");
    if (!canvas) return;
    if (snowState.initialized) {
      syncLoop();
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    snowState.canvas = canvas;
    snowState.ctx = ctx;
    snowState.initialized = true;
    snowState.reducedMotion = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );

    resizeCanvas();
    // Start calm with a few crisp flakes and queue the first soft gust quickly (~3.4s)
    snowState.phase = "calm";
    snowState.phaseTimer = rand(2.8, 4.6);
    snowState.targetCount = Math.round(rand(7, 10));
    snowState.windDir = Math.random() < 0.5 ? 1 : -1;
    snowState.windX = snowState.windDir * rand(3, 6);
    snowState.targetWindX = snowState.windX;
    snowState.flakes = Array.from({ length: snowState.targetCount }, () =>
      makeAmbientFlake(snowState.width, snowState.height, "anywhere")
    );

    window.addEventListener("resize", () => {
      resizeCanvas();
      if (!shouldAnimate() && isSnowEnabled() && !document.hidden) {
        ensureAmbientFlakes();
        drawFrame(0);
      }
    });
    document.addEventListener("visibilitychange", syncLoop);
    window.addEventListener("pagehide", stopLoop);

    if (typeof MutationObserver === "function") {
      snowState.observer = new MutationObserver(() => {
        if (!isSnowEnabled() && !snowState.brushing) {
          removeStaticSnow();
        }
        if (!shouldAnimate() && !document.hidden) {
          if (isSnowEnabled()) {
            ensureAmbientFlakes();
            drawFrame(0);
          } else {
            clearCanvas();
          }
        }
        syncLoop();
      });
      snowState.observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-snow", "data-theme"],
      });
    }

    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onMq = (e) => {
        snowState.reducedMotion = Boolean(e.matches);
        if (snowState.reducedMotion) {
          snowState.manualMotionOverride = false;
          delete document.documentElement.dataset.snowMotion;
        }
        syncLoop();
      };
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMq);
    }

    ensurePageObserver();
    syncLoop();
  }

  window.CC_FESTIVE = {
    heroSceneSvg,
    injectStaticSnow,
    setSnowEnabled,
    brushSnow,
    initSnowCanvas,
  };
})();
