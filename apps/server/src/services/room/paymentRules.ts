import {
  clonePaymentRules,
  clonePaymentRulesByFormat,
  normalizePaymentRulesByFormat,
  paymentRulesForFormat,
  resolveSeriesFormat,
  PaymentFormatRules,
  PaymentRulesByFormat,
  RoomConfig,
} from '@banpick/shared';

export interface PaymentRulesConfigSource {
  config?: Pick<RoomConfig, 'teamFormat' | 'resolvedTeamFormat' | 'paymentRules'>;
}

/**
 * Mẫu chia tiền snapshot của phòng theo thể thức đã chốt.
 * Phòng RANDOM chưa quay thì chưa có thể thức, trả về undefined để UI báo rõ.
 */
export const roomPaymentRules = (source: PaymentRulesConfigSource): PaymentFormatRules | undefined => {
  const rules = paymentRulesForFormat(source.config?.paymentRules, resolveSeriesFormat(source.config));
  return rules ? clonePaymentRules(rules) : undefined;
};

/** Nạp mẫu chia tiền từ cấu hình admin; giữ bản của phòng nếu phòng đã có snapshot. */
export const resolvePaymentRuleSettings = (
  adminConfig: { paymentRules?: PaymentRulesByFormat },
  config: { paymentRules?: PaymentRulesByFormat }
): { paymentRules: PaymentRulesByFormat } => ({
  paymentRules: normalizePaymentRulesByFormat(config.paymentRules ?? adminConfig.paymentRules),
});

/** Bản sao sâu cho cloneConfig/applyPreset để phòng reset không chia sẻ mảng % với phòng khác. */
export const clonePaymentRulesSnapshot = (rules: PaymentRulesByFormat): PaymentRulesByFormat =>
  clonePaymentRulesByFormat(rules);
