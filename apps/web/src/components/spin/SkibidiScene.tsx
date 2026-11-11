import React from 'react';

/**
 * Tâm lòng bồn cầu tính theo % kích thước sân khấu. Scene và hiệu ứng xoáy phải
 * dùng chung một điểm để vortex luôn nằm khít trong lòng cầu.
 */
export const SKIBIDI_BOWL = { x: 50, y: 58 } as const;

interface SkibidiSceneProps {
  /** true khi đang xả nước: lòng cầu xoáy nhanh và có bọt bắn lên. */
  flushing: boolean;
}

/**
 * Nền bồn cầu khổng lồ cho sự kiện skibidi. Đặt sau ParkScene nên model nhân vật
 * vẫn đứng trước, còn cầu chiếm phần lớn khung hình đúng như mô tả thiết kế.
 */
export const SkibidiScene: React.FC<SkibidiSceneProps> = ({ flushing }) => {
  const bowlLeft = SKIBIDI_BOWL.x;
  const bowlTop = SKIBIDI_BOWL.y;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="skibidi-tiles absolute inset-0" />

      {/* Bồn cầu: két nước phía sau, bệ và lòng cầu phía trước */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${bowlLeft}%`, top: `${bowlTop}%`, width: 'clamp(240px, 40vw, 460px)' }}
      >
        <div className="relative" style={{ aspectRatio: '1.15' }}>
          <div className="skibidi-tank absolute left-[16%] right-[16%] top-[-16%] h-[38%] rounded-t-[18px] rounded-b-[10px]" />
          <div className="skibidi-tank-lid absolute left-[12%] right-[12%] top-[-19%] h-[7%] rounded-[10px]" />
          <div className="skibidi-handle absolute right-[20%] top-[-9%] h-[6%] w-[8%] rounded-full" />

          <div className="skibidi-bowl absolute inset-x-0 bottom-[6%] top-[16%] rounded-[46%_46%_42%_42%/38%_38%_62%_62%]" />
          <div className="skibidi-seat absolute left-[6%] right-[6%] top-[8%] h-[34%] rounded-[50%]" />

          {/* lòng nước */}
          <div className="skibidi-water absolute left-[16%] right-[16%] top-[14%] h-[22%] overflow-hidden rounded-[50%]">
            <div className={`skibidi-vortex absolute inset-[6%] rounded-[50%] ${flushing ? 'is-flushing' : ''}`} />
            <div
              className={`skibidi-vortex skibidi-vortex--inner absolute inset-[24%] rounded-[50%] ${
                flushing ? 'is-flushing' : ''
              }`}
            />
            <div className="skibidi-drain absolute left-1/2 top-1/2 h-[18%] w-[22%] -translate-x-1/2 -translate-y-1/2 rounded-[50%]" />
          </div>

          <div className="skibidi-pedestal absolute bottom-[-4%] left-[26%] right-[26%] h-[16%] rounded-b-[18px]" />
        </div>
      </div>

      {/* hơi nước bốc lên từ lòng cầu */}
      {['💨', '💧', '🫧'].map((symbol, index) => (
        <span
          key={index}
          className="skibidi-steam absolute text-xl sm:text-2xl"
          style={{
            left: `${bowlLeft + [-14, 0, 13][index]}%`,
            top: `${bowlTop - 14}%`,
            animationDelay: `${index * 0.9}s`,
          }}
        >
          {symbol}
        </span>
      ))}

      <div className="skibidi-grime absolute inset-x-0 bottom-0 h-[14%]" />
    </div>
  );
};
