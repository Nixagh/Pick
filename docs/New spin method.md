# TÀI LIỆU KỸ THUẬT VÀ HƯỚNG DẪN TRIỂN KHAI: MINI-GAME CÔNG VIÊN GỌI TÊN NGẪU NHIÊN & HỆ THỐNG SỰ KIỆN ĐA DẠNG (UFO & RARE EVENTS PICKER)

> **Tài liệu đầy đủ, chuẩn kiến trúc để tái sử dụng và áp dụng vào các dự án web, lớp học thông minh, workshop tương tác, hoặc game-show trực tuyến.**

---

## 1. TỔNG QUAN Ý TƯỞNG & BÀI TOÁN SẢN PHẨM

### 1.1. Mục đích
Thay thế vòng quay may mắn truyền thống nhàm chán bằng một **thế giới hoạt hình tương tác 2.5D sống động**:
- Các bạn học sinh / người chơi tự do đi dạo, trò chuyện trong công viên xanh.
- Khi kích hoạt lệnh gọi tên, hệ thống ngẫu nhiên kích hoạt **Đĩa bay UFO** hoặc một trong các **Sự Kiện Đặc Biệt (Hiếm)** giáng xuống từ trời hoặc từ ngoài đường chạy vào.
- **Cơ chế nhấp nhả (Feints & Decoys):** Thiết bị sà xuống dọa "suýt chọn" các bạn khác khiến cả lớp nín thở, rồi bất ngờ bẻ lái khóa vào người thật sự.
- Luồng hiệu ứng đặc trưng của từng sự kiện cuốn/đưa người được chọn biến mất khỏi mặt đất công viên.
- Xuất hiện bảng vinh danh với pháo hoa giấy (**Confetti**), tự động đọc tên bằng **giọng đọc Tiếng Việt** (`SpeechSynthesis`) và huy hiệu chỉ rõ bạn ấy trúng tuyển bằng cách nào (🛸 UFO hút, ⚡ Sét đánh, ☀️ Hào quang, 🚓 Cảnh sát bắt, 🌪️ Lốc cuốn).

### 1.2. Tính năng chính
1. **Chọn số lượng linh hoạt ($N$ người):** $1 \le N \le$ tổng số người chơi sẵn sàng.
2. **Thuật toán Fisher-Yates:** Chọn ngẫu nhiên công bằng tuyệt đối, không trùng lặp.
3. **Chuyển động tự nhiên (Idle Wandering):** Nhân vật tản bộ, lắc lư bước chân và đổi hướng nhìn liên tục khi rảnh.
4. **Hệ thống 5 Sự Kiện Gọi Tên (Multi-Event System):**
   - 🛸 **Đĩa bay UFO (Mặc định ~72%):** Lượn quét radar, chiếu chùm sáng Tractor Beam hút xoay tròn lên tàu.
   - ⚡ **Thiên Lôi Giáng Sấm (~7% Hiếm):** Mây giông tích điện, tia sét vàng bổ thẳng xuống, giật điện rung bần bật và bốc khói biến mất.
   - ☀️ **Hào Quang Thiên Đàng / Ánh Nắng Chiếu Rọi (~7% Hiếm):** Vầng mặt trời thần thánh, đàn hạc ngân vang, luồng sáng vàng óng bao phủ, nhân vật mọc cánh thiên thần và bay lên.
   - 🚓 **Cảnh Sát Đột Kích (~7% Hiếm):** Xe cảnh sát mini chạy xịch vào công viên, còi hú inh ỏi, đèn đỏ xanh chớp nháy, áp giải học sinh đi trả bài.
   - 🌪️ **Cơn Lốc Xoáy Cuốn Phăng (~7% Hiếm):** Lốc xoáy cuồng phong cuốn phăng nhân vật xoay tít lên chín tầng mây.
5. **Bộ chọn chế độ sự kiện (Event Mode Selector):**
   - Chế độ `🎲 Ngẫu nhiên`: Tự động kích hoạt sự kiện hiếm với tỉ lệ xác suất nhỏ để tạo bất ngờ tột cùng.
   - Hoặc có thể `Cố định sự kiện`: Cho phép giáo viên chọn ngay 1 sự kiện mong muốn (UFO / Sấm Sét / Hào Quang / Cảnh Sát / Lốc Xoáy) để biểu diễn ngay trên lớp.
6. **Chế độ giao diện (3 Themes):** Ban Ngày (☀️ Day), Ban Đêm (🌙 Night), Âm U Ma Mị (⛈️ Gloomy với sấm sét, sương mù, dơi bay, trăng máu).
7. **Âm thanh độc lập (Zero-Asset Web Audio API):** Không cần bất kỳ file mp3 nào từ bên ngoài, tải tức thì, hoạt động 100% offline.
8. **Quản lý danh sách tiện lợi:** Thêm/xóa, dán cả danh sách lớp từ Excel/Word, tạm loại học sinh đã lên bảng.

---

## 2. KIẾN TRÚC & CÔNG NGHỆ (TECH STACK)

- **Frontend Core:** React 19 / Vue 3 / Vanilla JavaScript (ES6+)
- **Ngôn ngữ:** TypeScript
- **Styling & Hiệu ứng:** Tailwind CSS v4 + Keyframes Animation
- **Đồ họa:** 100% Vector SVG (sắc nét trên mọi độ phân giải màn hình từ Mobile đến Màn hình tương tác 85 inch)
- **Âm thanh:** Web Audio API (`AudioContext`, `OscillatorNode`, `GainNode`)
- **Giọng đọc:** Web Speech API (`window.speechSynthesis`)
- **Hiệu ứng ăn mừng:** `canvas-confetti`

---

## 3. CƠ CHẾ SỰ KIỆN & CÔNG THỨC XÁC SUẤT (EVENT ARCHITECTURE)

### 3.1. Bảng phân phối xác suất chế độ Ngẫu Nhiên (Auto Mode)

```typescript
export type PickEventType =
  | 'ufo' | 'lightning' | 'sunbeam' | 'police' | 'tornado' | 'skibidi' | 'hunter';

// Danh sách sự kiện và xác suất mặc định nằm ở một chỗ duy nhất:
// packages/shared/src/spinEvents.ts (SPIN_EVENT_TYPES + DEFAULT_SPIN_EVENT_PROBABILITIES).
// rollEvent cộng dồn theo đúng thứ tự SPIN_EVENT_TYPES nên server và client không lệch bucket.
function rollEvent(probabilities?: Partial<Record<PickEventType, number>>): PickEventType {
  const probs = normalizeEventProbabilities(probabilities); // bù key còn thiếu + chuẩn hoá tổng về 1
  const roll = Math.random();
  let cumulative = 0;
  for (const eventType of SPIN_EVENT_TYPES) {
    cumulative += probs[eventType];
    if (roll < cumulative) return eventType;
  }
  return SPIN_EVENT_TYPES[SPIN_EVENT_TYPES.length - 1];
}
```

Xác suất mặc định (tổng đúng 1.0, admin đổi được trong tab Spin):
`ufo .50 · skibidi .12 · lightning .10 · sunbeam .08 · police .08 · tornado .07 · hunter .05`.

### 3.2. Bảng ma trận kịch bản các sự kiện

| Sự Kiện | Biểu Tượng | Vật Thể Bầu Trời / Mặt Đất | Âm Thanh Web Audio | Hiệu Ứng Khi Bị Bắt | Huy Hiệu Kết Quả |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **UFO** | 🛸 | Đĩa bay kim loại có kính vòm & phi công ngoài hành tinh | `playUFOBeam`, `playAbductionSuction` | Hút xoay tròn bổng lên lòng đĩa bay | `🛸 UFO Đón Lên` |
| **Sấm Sét** | ⚡ | Mây đen sấm chớp giông bão | `playThunder`, `playElectricZap` | Rung giật bần bật, tóe lửa điện, khói bụi bốc hơi | `⚡ Sét Đánh Trúng` |
| **Hào Quang** | ☀️ | Mặt trời vàng rực rỡ tỏa tia nắng thần | `playHeavenlyHarp` (đàn hạc) | Mọc cánh thiên thần 🪽, vòng thánh 😇, bay êm ái lên trời | `☀️ Hào Quang Chiếu` |
| **Cảnh Sát** | 🚓 | Trực thăng trên trời + Xe cảnh sát mini chạy trên đường | `playPoliceSiren`, `playTireScreech` | Còng tay 🚨, đưa lên xe cảnh sát chạy vụt đi | `🚓 Cảnh Sát Bắt` |
| **Lốc Xoáy** | 🌪️ | Phễu gió lốc xoáy xanh ngọc + lá bay | `playTornado` (gió rít) | Xoay tít 360 độ cuốn vút vào mây | `🌪️ Cơn Lốc Cuốn` |
| **Bồn Cầu Skibidi** | 🚽 | Bồn cầu khổng lồ chiếm nền sân khấu + xoáy nước trong lòng cầu | `capture.skibidi` (sục xả trầm rồi phóng lên) | Cả công viên xoay tròn bị xả xuống cống, người trúng số bị cuốn xuống rồi phóng ngược lên | `🚽 Xả Nước Cuốn Đi` |
| **Xạ Thủ** | 🎯 | Ống nhắm: lens sáng đúng mục tiêu, cả màn hình tối quanh lens | `capture.hunter` (tách + nổ súng + vỏ đạn) | Giật nảy vì đạn, xoay và trượt xuống khỏi khung hình | `🎯 Trúng Phát Đạn Đầu` |

---

## 4. CÁC MODULE CỐT LÕI (CORE REUSABLE CODE)

### 4.1. Thuật toán xáo trộn Fisher-Yates Shuffle
Đảm bảo tính ngẫu nhiên thuần túy với độ phức tạp thời gian $O(N)$, không bao giờ chọn trùng lặp:

```typescript
function fisherYatesPick<T>(pool: T[], count: number): T[] {
  const copy = [...pool];
  const n = Math.min(count, copy.length);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}
```

---

### 4.2. Bộ tổng hợp âm thanh Web Audio API (Zero-Asset Sound Synthesizer)
Không cần tải file mp3, không lo lỗi 404 hay mạng chập chờn. Toàn bộ âm thanh được sóng điện tử tạo ra tức thì trong micro-giây:

```typescript
class SoundEffects {
  private ctx: AudioContext | null = null;
  public enabled: boolean = true;

  private initCtx() {
    if (!this.ctx) {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        this.ctx = new AudioCtxClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  // Tiếng bíp quét radar
  playBlip(freq = 480) {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.5, this.ctx.currentTime + 0.08);

      gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.08);
    } catch {}
  }

  // Tiếng sóng siêu âm quét radar
  playScanPulse(pitch = 1) {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(350 * pitch, now);
      osc.frequency.linearRampToValueAtTime(600 * pitch, now + 0.1);
      osc.frequency.linearRampToValueAtTime(250 * pitch, now + 0.2);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {}
  }

  // Tiếng UFO xuất hiện
  playUFOBeam() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(12, now);
      lfoGain.gain.setValueAtTime(40, now);
      lfo.connect(osc.frequency);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      lfo.start(now);
      osc.start(now);
      lfo.stop(now + 0.5);
      osc.stop(now + 0.5);
    } catch {}
  }

  // Tiếng hút xoáy Tractor Beam của UFO
  playAbductionSuction() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(1400, now + 0.65);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.4);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.7);
    } catch {}
  }

  // Tiếng nhấp nhả dọa người chơi
  playTeaseWobble() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.linearRampToValueAtTime(540, now + 0.25);
      osc.frequency.linearRampToValueAtTime(380, now + 0.45);

      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.48);
    } catch {}
  }

  // Tiếng thở phào khi nhấp nhả hụt
  playFalseAlarm() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.18);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {}
  }

  // Tiếng sấm sét rền vang chân thực (Nổ giòn + Tách điện + Sấm rền Sub-bass ⚡)
  playThunder() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      // 1. Tiếng nổ giòn chát ban đầu (High transient attack)
      const crackOsc = this.ctx.createOscillator();
      const crackGain = this.ctx.createGain();
      crackOsc.type = 'sawtooth';
      crackOsc.frequency.setValueAtTime(1400, now);
      crackOsc.frequency.exponentialRampToValueAtTime(120, now + 0.12);
      crackGain.gain.setValueAtTime(0.35, now);
      crackGain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      crackOsc.connect(crackGain);
      crackGain.connect(this.ctx.destination);
      crackOsc.start(now);
      crackOsc.stop(now + 0.15);

      // 2. Tiếng tách điện phụ
      const snapOsc = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snapOsc.type = 'square';
      snapOsc.frequency.setValueAtTime(320, now + 0.05);
      snapOsc.frequency.exponentialRampToValueAtTime(60, now + 0.25);
      snapGain.gain.setValueAtTime(0.2, now + 0.05);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      snapOsc.connect(snapGain);
      snapGain.connect(this.ctx.destination);
      snapOsc.start(now + 0.05);
      snapOsc.stop(now + 0.3);

      // 3. Sấm rền trầm sâu kéo dài
      const rumbleOsc = this.ctx.createOscillator();
      const rumbleGain = this.ctx.createGain();
      rumbleOsc.type = 'sawtooth';
      rumbleOsc.frequency.setValueAtTime(95, now + 0.08);
      rumbleOsc.frequency.linearRampToValueAtTime(55, now + 0.6);
      rumbleOsc.frequency.exponentialRampToValueAtTime(25, now + 1.8);
      rumbleGain.gain.setValueAtTime(0.01, now);
      rumbleGain.gain.linearRampToValueAtTime(0.3, now + 0.18);
      rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
      rumbleOsc.connect(rumbleGain);
      rumbleGain.connect(this.ctx.destination);
      rumbleOsc.start(now + 0.08);
      rumbleOsc.stop(now + 1.85);
    } catch {}
  }

  // Tiếng phóng điện hồ quang giật nảy lửa (Sự kiện Sấm Sét ⚡)
  playElectricZap() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.linearRampToValueAtTime(140, now + 0.2);
      osc.frequency.linearRampToValueAtTime(620, now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.5);

      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(45, now);
      lfoGain.gain.setValueAtTime(120, now);
      lfo.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + 0.52);
    } catch {}
  }

  // Đàn hạc ngân vang thiên đàng (Sự kiện Hào Quang ☀️)
  playHeavenlyHarp() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5]; // C5, E5, G5, B5, C6, E6
      notes.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0.12, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.5);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.5);
      });
    } catch {}
  }

  // Tiếng còi xe cảnh sát (Sự kiện Cảnh Sát 🚓)
  playPoliceSiren() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';

      osc.frequency.setValueAtTime(750, now);
      osc.frequency.linearRampToValueAtTime(950, now + 0.2);
      osc.frequency.linearRampToValueAtTime(750, now + 0.4);
      osc.frequency.linearRampToValueAtTime(950, now + 0.6);
      osc.frequency.linearRampToValueAtTime(700, now + 0.8);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.85);
    } catch {}
  }

  // Tiếng rít lốp xe cảnh sát phanh gấp
  playTireScreech() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.linearRampToValueAtTime(900, now + 0.25);
      osc.frequency.linearRampToValueAtTime(1200, now + 0.35);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch {}
  }

  // Tiếng gió lốc cuồng phong xoáy tít chân thực (Sự kiện Lốc Xoáy 🌪️)
  playTornado() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      // 1. Tiếng gầm rú trầm của gió xoáy mặt đất
      const lowOsc = this.ctx.createOscillator();
      const lowGain = this.ctx.createGain();
      lowOsc.type = 'sawtooth';
      lowOsc.frequency.setValueAtTime(85, now);
      lowOsc.frequency.linearRampToValueAtTime(190, now + 0.6);
      lowOsc.frequency.linearRampToValueAtTime(320, now + 1.1);
      lowGain.gain.setValueAtTime(0.04, now);
      lowGain.gain.linearRampToValueAtTime(0.24, now + 0.5);
      lowGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      lowOsc.connect(lowGain);
      lowGain.connect(this.ctx.destination);
      lowOsc.start(now);
      lowOsc.stop(now + 1.25);

      // 2. Tiếng rít gió u u cao tầng điều chế tần số
      const highOsc = this.ctx.createOscillator();
      const highLfo = this.ctx.createOscillator();
      const highLfoGain = this.ctx.createGain();
      const highGain = this.ctx.createGain();
      highOsc.type = 'sine';
      highOsc.frequency.setValueAtTime(260, now);
      highOsc.frequency.linearRampToValueAtTime(680, now + 0.7);
      highOsc.frequency.exponentialRampToValueAtTime(180, now + 1.2);
      highLfo.type = 'sawtooth';
      highLfo.frequency.setValueAtTime(14, now);
      highLfoGain.gain.setValueAtTime(95, now);
      highLfo.connect(highOsc.frequency);
      highGain.gain.setValueAtTime(0.06, now);
      highGain.gain.linearRampToValueAtTime(0.22, now + 0.45);
      highGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      highOsc.connect(highGain);
      highGain.connect(this.ctx.destination);
      highLfo.start(now);
      highOsc.start(now);
      highLfo.stop(now + 1.2);
      highOsc.stop(now + 1.2);
    } catch {}
  }

  // Tiếng chuông khóa mục tiêu
  playChime() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.05);

        gain.gain.setValueAtTime(0.1, now + idx * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.4);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.4);
      });
    } catch {}
  }

  // Nhạc kèn chiến thắng kết thúc lượt chọn
  playVictoryFanfare() {
    if (!this.enabled) return;
    try {
      this.initCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const chords = [
        { freq: 440, delay: 0 },
        { freq: 554.37, delay: 0.1 },
        { freq: 659.25, delay: 0.2 },
        { freq: 880, delay: 0.35, len: 0.7 },
      ];
      chords.forEach(({ freq, delay, len = 0.3 }) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + delay);

        gain.gain.setValueAtTime(0.15, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + len);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + len);
      });
    } catch {}
  }

  // Giọng đọc Tiếng Việt (Web Speech API)
  speakNames(names: string[]) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const textToRead = `Xin mời các bạn: ${names.join(', ')} lên bảng!`;
      const utterance = new SpeechSynthesisUtterance(textToRead);
      utterance.lang = 'vi-VN';
      utterance.rate = 1.0;
      utterance.pitch = 1.1;

      const voices = window.speechSynthesis.getVoices();
      const viVoice = voices.find(v => v.lang.startsWith('vi') || v.lang.includes('VIE'));
      if (viVoice) {
        utterance.voice = viVoice;
      }
      window.speechSynthesis.speak(utterance);
    } catch {}
  }
}

export const soundManager = new SoundEffects();
```

---

### 4.3. Các Keyframes CSS Animation tạo nên chuyển động mượt mà

```css
/* Hiệu ứng giật điện rung lắc khi sét đánh */
@keyframes electricJolt {
  0%, 100% {
    transform: translate(0, 0) scale(1);
    filter: drop-shadow(0 0 10px #FACC15) brightness(1.2);
  }
  20% {
    transform: translate(-4px, 2px) scale(1.08) rotate(-3deg);
    filter: drop-shadow(0 0 25px #FEF08A) brightness(1.8) invert(0.2);
  }
  40% {
    transform: translate(4px, -3px) scale(0.96) rotate(3deg);
    filter: drop-shadow(0 0 30px #38BDF8) brightness(2);
  }
  60% {
    transform: translate(-3px, -2px) scale(1.05) rotate(-2deg);
    filter: drop-shadow(0 0 25px #F59E0B) brightness(1.6);
  }
  80% {
    transform: translate(3px, 3px) scale(0.98) rotate(2deg);
    filter: drop-shadow(0 0 35px #FFFFFF) brightness(2.2);
  }
}

/* Đèn còi cảnh sát chớp nháy luân phiên đỏ - xanh */
@keyframes sirenFlash {
  0%, 100% {
    background-color: #EF4444;
    box-shadow: 0 0 25px #EF4444;
  }
  50% {
    background-color: #3B82F6;
    box-shadow: 0 0 25px #3B82F6;
  }
}

/* Cơn lốc xoáy xoay tít 360 độ */
@keyframes tornadoSpinLoop {
  0% { transform: rotate(0deg) scaleX(1); }
  50% { transform: rotate(180deg) scaleX(0.85); }
  100% { transform: rotate(360deg) scaleX(1); }
}

/* Luồng sáng thánh thiện hào quang tỏa tia */
@keyframes holyRays {
  0%, 100% {
    opacity: 0.85;
    transform: scaleX(1);
  }
  50% {
    opacity: 1;
    transform: scaleX(1.08);
  }
}

/* Rung sợ hãi khi bị nhấp nhả */
@keyframes nervousShake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-3px) rotate(-1.5deg); }
  75% { transform: translateX(3px) rotate(1.5deg); }
}

/* Bước chân nhún nhảy tản bộ */
@keyframes walkBob {
  0% { transform: translateY(0px) rotate(-1deg); }
  100% { transform: translateY(-4px) rotate(1deg); }
}

/* Đĩa bay UFO bồng bềnh lơ lửng */
@keyframes floatUfo {
  0%, 100% { transform: translateY(0px) rotate(0deg); }
  50% { transform: translateY(-8px) rotate(2deg); }
}

/* Mây trôi ngang bầu trời */
@keyframes drift {
  0% { transform: translateX(-150px); }
  100% { transform: translateX(calc(100vw + 200px)); }
}
```

---

## 5. KỊCH BẢN CHUYỂN ĐỘNG & THUẬT TOÁN NHẤP NHẢ BẤT NGỜ (DYNAMIC FEINTS & TIMELINE)

### 5.1. Thuật toán Nhấp Nhả Ngẫu Nhiên (Randomized Feints & Plot-Twist Re-targeting)
Không còn bị cố định 2 người dọa rồi bắt người thứ 3; hệ thống hiện tại hoàn toàn ngẫu nhiên và khó đoán:
- **Số lượt nhấp nhả (Feint Count):** Ngẫu nhiên từ $0, 1, 2, 3$ lượt:
  - `0 Feint (~16% xác suất)`: **Đánh úp chớp nhoáng (Surprise Strike)!** Thiết bị lao thẳng xuống tóm ngay người được chọn mà không hề báo trước, tạo cảm giác giật mình thích thú.
  - `1 Feint (~30% xác suất)`: Dọa nhanh 1 người rồi bắt người thật.
  - `2 Feints (~34% xác suất)`: Dọa 2 người rồi bắt người thật.
  - `3 Feints (~20% xác suất)`: Dọa tới 3 người, tăng sự hồi hộp lên tột đỉnh!
- **Cơ chế Bẻ Lái Bắt Lại Người Đã Dọa (Plot Twist / Backtrack Twist):**
  - Trong quá trình nhấp nhả, hệ thống có thể **chọn chính người chiến thắng làm mục tiêu nhấp nhả đầu tiên**!
  - UFO sà xuống Bạn A (Winner) ➔ Cả lớp hò reo "A bị rồi!" ➔ UFO bất ngờ đổi hướng sang Bạn B ➔ Cả lớp thở phào "Hú vía không phải A" ➔ **Bất thình lình UFO quay ngoắt 180 độ khóa chặt lại Bạn A và bắt đi!**
  - Hoặc dọa Bạn B ➔ sang Bạn C ➔ quay lại dọa Bạn B lần 2 ➔ rồi mới bắt Bạn A!
- **Tính toán thời gian động (Dynamic Adaptive Timing):**
  - Thời gian mỗi người được chọn được cộng dồn chính xác theo số lượt feint:
    `currentDelay += (feints.length * feintStepDuration) + lockAndActionDuration;`
  - Đảm bảo khi chọn nhiều người ($N \ge 2$), các lượt bắt kế tiếp không bao giờ bị đè hoặc lệch nhịp.

```typescript
// Trích đoạn thuật toán nhấp nhả ngẫu nhiên trong App.tsx:
const roll = Math.random();
let feintCount = roll < 0.16 ? 0 : roll < 0.46 ? 1 : roll < 0.80 ? 2 : 3;

// Xác suất 45% lồng cú lừa (plot-twist) nếu có từ 2 feint trở lên:
const willTeaseWinnerEarly = feintCount >= 2 && Math.random() < 0.45;

for (let f = 0; f < feintCount; f++) {
  let chosenTarget: Character;
  if (willTeaseWinnerEarly && f === 0) {
    chosenTarget = winner; // Dọa chính người trúng tuyển trước!
  } else if (feintCount === 3 && f === 2 && Math.random() < 0.5) {
    chosenTarget = feintSequence[0].student; // Dọa lại người thứ nhất!
  } else {
    chosenTarget = getRandomDecoy(otherCandidates);
  }
  // Ghi nhận trạng thái revisit hoặc winner
}
```

---

### 5.2. Chi tiết Kỹ Thuật Nâng Cấp Hiệu Ứng SẤM SÉT (Lightning VFX)
1. **Chớp sáng toàn màn hình (Screen Flash):**
   - Lớp phủ `animate-[lightningScreenFlash_0.5s_ease-out]` nhấp nháy 3 pha (Vàng chanh ➔ Xanh điện tử ➔ Trắng tinh khiết) tạo cảm giác sấm sét đánh chói lòa cả công viên.
2. **Vòng tích điện cảnh báo (Ground Ionization Reticle):**
   - Vòng tròn ký tự điện tích quay ngược chiều nhau dưới chân nhân vật mục tiêu (`groundIonizeSpin`), kèm các tia hồ quang điện nhỏ nổ tí tách trước khi sét giáng.
3. **Tia sét đa nhánh (Multi-Forked Branch Bolt):**
   - Gồm 3 lớp đồ họa xếp chồng: Lớp hào quang Plasma xanh Cyan mờ ngoại vi, lớp tia sét vàng neon dày 12px, và lớp lõi Laser trắng 5px.
   - Có 4 nhánh sét phụ (branches) rạch ngang xé toạc không gian.
   - Vụ nổ mặt đất: Sóng xung kích đôi `animate-ping`, tâm nổ nóng chảy Gradient và 7 tia lửa điện bắn tỏa hình nón.
4. **Phản ứng nhân vật:**
   - Hoạt ảnh rung giật `electricJolt` tần số cao (0.08s), khói đen bốc lên `💨 💥`, sau khi biến mất để lại vết đất cháy khét đen sẫm.
5. **Âm thanh tổng hợp (Audio Synth):**
   - Pha 1: Tiếng nổ đanh giòn xé tai `1400Hz ➔ 120Hz` (Sawtooth).
   - Pha 2: Tiếng tách điện phụ `320Hz ➔ 60Hz` (Square wave).
   - Pha 3: Tiếng sấm rền trầm sâu Sub-bass `95Hz ➔ 25Hz` kéo dài 1.85 giây rền vang.

---

### 5.3. Chi tiết Kỹ Thuật Nâng Cấp Hiệu Ứng LỐC XOÁY (Tornado VFX)
1. **Thân vòi rồng 3D uốn lượn (Multi-Layer Swaying Funnel):**
   - Kết hợp 3 đoạn phễu liên tục từ mây xuống đất với Gradient xanh ngọc `Teal/Cyan` đa sắc độ.
   - Trục vòi rồng lắc lư đung đưa tự nhiên qua lại (`tornadoSway`).
2. **Đường vân gió cuộn xiết (Animated Swirl Wind Ribbons):**
   - 5 đường gân gió nét đứt di chuyển liên tục với `stroke-dashoffset` từ đỉnh xuống chân vòi rồng, mô phỏng lực hút cuồng phong cực đại.
3. **Bão lá cây và mảnh vụn xoay quanh (Orbiting Debris & Leaves):**
   - Các biểu tượng lá xanh `🍃`, lá vàng `🍂`, khói bụi `💨`, tàn sáng xoay tròn đồng tâm quanh thân vòi rồng theo chu kỳ quỹ đạo.
4. **Vòng bão cát dưới chân (Ground Dust Storm):**
   - Vòng xoáy bụi đất 2 tầng quay ngược chiều với tốc độ cao, sóng bụi lan tỏa `animate-ping` và đá vụn bắn tung tóe.
5. **Phản ứng nhân vật (Corkscrew Spiral Lift):**
   - Hoạt ảnh `corkscrewAscent`: Nhân vật vừa xoay 720 độ vừa thu nhỏ kích thước từ 100% về 15% và bay vút thẳng lên 240px vào giữa tâm vòi rồng.
6. **Âm thanh tổng hợp (Audio Synth):**
   - Hai tầng dao động: Tiếng gầm rú trầm của gió xoáy mặt đất kết hợp tiếng rít rền cao tầng được điều chế tần số bằng sóng răng cưa (LFO 14Hz) tạo tiếng gió rít chân thực.

---

## 6. HƯỚNG DẪN TÍCH HỢP VÀO ỨNG DỤNG MỚI

### Bước 1: Cài đặt Dependencies
```bash
npm install lucide-react canvas-confetti
npm install -D @types/canvas-confetti
```

### Bước 2: Copy các file thành phần
1. `src/utils/audio.ts`: Chứa class `SoundEffects` tổng hợp âm thanh toàn diện và đọc tên tiếng Việt.
2. `src/data/characters.ts`: Chứa danh sách dữ liệu học sinh mặc định và danh hiệu hoạt hình.
3. `src/components/CharacterFigure.tsx`: Component vẽ nhân vật hoạt hình vector SVG (hỗ trợ tóc, kính, vẫy tay, xe trượt scooter, hiệu ứng bị giật sét, mọc cánh thiên thần, còng tay cảnh sát, cuốn lốc).
4. `src/components/ParkScene.tsx`: Khung cảnh công viên 2.5D, hỗ trợ hiển thị 5 sự kiện (UFO, Mây sấm chớp, Vầng dương thiên đàng, Xe cảnh sát chạy trên đường, Phễu lốc xoáy).
5. `src/components/ControlBar.tsx`: Thanh điều khiển số lượng $N$, chọn chế độ sự kiện (Ngẫu nhiên / UFO / Sấm Sét / Hào Quang / Cảnh Sát / Lốc Xoáy), nút đổi giao diện 3 Themes (Ngày/Đêm/Âm U), nút đảo vị trí.
6. `src/components/ResultModal.tsx`: Pop-up kết quả chúc mừng kèm pháo hoa giấy, huy hiệu sự kiện và nút đọc to tên.
7. `src/components/RosterModal.tsx`: Quản lý danh sách, hỗ trợ **dán hàng loạt danh sách từ file Word/Excel**.

### Bước 3: Đảm bảo thứ tự hiển thị (Z-Index Layering)
- Các Modal (`ResultModal`, `RosterModal`, `StudentCardModal`) luôn đặt `z-[99999]`.
- Các nhân vật trong công viên được tự động tính `z-index` theo chiều dọc: `zIndex = 5 + Math.floor(char.y / 5)` (tối đa $< 35$).
- Xe cảnh sát chạy trên đường ở mức `z-38`.
- Đĩa bay UFO, Mây giông và luồng sáng ở mức `z-40`, tuyệt đối không đè lên các cửa sổ pop-up.

---

## 7. GỢI Ý MỞ RỘNG THÊM CÁC SỰ KIỆN KHÁC (CUSTOM EVENTS)

Nếu bạn muốn bổ sung thêm các sự kiện độc đáo khác vào dự án của mình:

1. **Cổng Dịch Chuyển Không Gian (Magic Portal):**
   - Mở một vòng tròn hố đen xoáy màu tím ma thuật dưới chân nhân vật.
   - Nhân vật tụt dần xuống lòng đất như bước qua cánh cổng không gian Doraemon.
2. **Tên Lửa Gắn Lưng (Rocket Booster):**
   - Một chiếc ba lô phản lực bay vèo xuống gắn vào lưng nhân vật.
   - Lửa phụt ra từ chân và đưa nhân vật phóng vút lên không trung như siêu anh hùng.
3. **Cần Cẩu Siêu Nam Châm (Giant Crane / Magnet):**
   - Cần cẩu thả nam châm khổng lồ xuống hút học sinh đeo thắt lưng kim loại nhấc bổng lên.
