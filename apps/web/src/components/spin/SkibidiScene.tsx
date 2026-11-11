import React from 'react';

/**
 * Tâm lòng bồn cầu tính theo % kích thước sân khấu. Scene, hiệu ứng xoáy và
 * hướng cuốn của từng model phải dùng chung một điểm để mọi thứ quy về một chỗ.
 */
export const SKIBIDI_BOWL = { x: 50, y: 56 } as const;

/** Vùng nước trong lòng cầu, dùng làm đích thật cho quỹ đạo cuốn của model. */
export const SKIBIDI_WATER = { x: SKIBIDI_BOWL.x, y: SKIBIDI_BOWL.y - 5 } as const;

interface SkibidiSceneProps {
  /** true khi đang xả: lòng cầu xoáy nhanh và mực nước hạ xuống. */
  flushing: boolean;
  /** panic/freeze: nước dâng dần trong cầu + thuỷ triều phủ sân khấu để tạo build-up. */
  rising: boolean;
  /** lock: bồn cầu "hít" một cái ngay trước cú cuốn, báo hiệu sắp xả. */
  inhale: boolean;
}

/**
 * Nền bồn cầu khổng lồ cho sự kiện skibidi. Đặt sau ParkScene nên model nhân vật
 * vẫn đứng trước, còn cầu chiếm phần lớn khung hình đúng như mô tả thiết kế.
 */
export const SkibidiScene: React.FC<SkibidiSceneProps> = ({ flushing, rising, inhale }) => (
  <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <div className="skibidi-tiles" />

    {/* xoáy cả sân khấu: chỉ là lớp mờ phía sau model, không chặn tương tác */}
    <div
      className={`skibidi-swirl-field ${rising ? 'is-rising' : ''} ${flushing ? 'is-flushing' : ''}`}
      style={{ left: `${SKIBIDI_BOWL.x}%`, top: `${SKIBIDI_WATER.y}%` }}
    />

    {/* thuỷ triều dâng từ đáy khung hình trong lúc panic/freeze */}
    <div className={`skibidi-tide ${rising ? 'is-rising' : ''} ${flushing ? 'is-draining' : ''}`} />

    <div
      className={`skibidi-rig ${inhale ? 'is-inhaling' : ''} ${flushing ? 'is-flushing' : ''}`}
      style={{ left: `${SKIBIDI_BOWL.x}%`, top: `${SKIBIDI_BOWL.y}%` }}
    >
      <div className="skibidi-tank" />
      <div className="skibidi-tank-lid" />
      <div className="skibidi-handle" />

      <div className="skibidi-bowl" />
      <div className="skibidi-seat" />

      <div className={`skibidi-water ${rising ? 'is-rising' : ''} ${flushing ? 'is-flushing' : ''}`}>
        <div className="skibidi-vortex" />
        <div className="skibidi-vortex skibidi-vortex--inner" />
        <div className="skibidi-drain" />
        {/* gờ nước sát miệng cống, hạ xuống khi đang xả */}
        <div className="skibidi-waterline" />
      </div>

      <div className="skibidi-pedestal" />
      <div className="skibidi-lid" />
    </div>

    {/* hơi nước bốc lên từ lòng cầu */}
    {['💨', '💧', '🫧'].map((symbol, index) => (
      <span
        key={index}
        className="skibidi-steam"
        style={{
          left: `${SKIBIDI_BOWL.x + [-14, 0, 13][index]}%`,
          top: `${SKIBIDI_WATER.y - 10}%`,
          animationDelay: `${index * 0.9}s`,
        }}
      >
        {symbol}
      </span>
    ))}

    <div className="skibidi-grime" />
  </div>
);
