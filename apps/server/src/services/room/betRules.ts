import {
  betRulesForFormat,
  cloneBetFormatRules,
  normalizeBetRulesByFormat,
  resolveSeriesFormat,
  BetFormatRules,
  BetRulesByFormat,
  RoomConfig,
} from '@banpick/shared';

export interface BetRulesConfigSource {
  config?: Pick<RoomConfig, 'teamFormat' | 'resolvedTeamFormat' | 'betRules'>;
}

/**
 * Luật kèo snapshot của phòng theo thể thức thực tế, đã chốt.
 * Phòng cũ chưa từng lưu betRules trả về undefined để settlement dùng luật mặc định trước đây.
 */
export const roomBetRules = (source: BetRulesConfigSource): BetFormatRules | undefined => {
  const rules = betRulesForFormat(source.config?.betRules, resolveSeriesFormat(source.config));
  return rules ? cloneBetFormatRules(rules) : undefined;
};

/** Phòng này có được đặt kèo không — theo betEnabled của thể thức đã chốt. */
export const isBetEnabledForRoom = (source: BetRulesConfigSource): boolean =>
  roomBetRules(source)?.betEnabled !== false;

/** Nạp luật kèo từ cấu hình admin; giữ bản của phòng nếu phòng đã có snapshot. */
export const resolveBetRuleSettings = (
  adminConfig: { betRules?: BetRulesByFormat },
  config: { betRules?: BetRulesByFormat }
): { betRules: BetRulesByFormat } => ({
  betRules: normalizeBetRulesByFormat(config.betRules ?? adminConfig.betRules),
});

/** Bản sao sâu cho cloneConfig/applyPreset để phòng reset không chia sẻ mảng hạng với phòng khác. */
export const cloneBetRulesSnapshot = (rules: BetRulesByFormat): BetRulesByFormat =>
  normalizeBetRulesByFormat(rules);
