import { Feint, PickEventType, SPIN_EVENT_TYPES, normalizeEventProbabilities } from '@banpick/shared';

export class SpinEngineService {
  /** Roll event based on probabilities — bucket cộng dồn theo SPIN_EVENT_TYPES. */
  public rollEvent(probabilities?: Partial<Record<PickEventType, number>>): PickEventType {
    const probs = normalizeEventProbabilities(probabilities);

    const roll = Math.random();
    let cumulative = 0;

    for (const eventType of SPIN_EVENT_TYPES) {
      cumulative += probs[eventType];
      if (roll < cumulative) return eventType;
    }

    return SPIN_EVENT_TYPES[SPIN_EVENT_TYPES.length - 1];
  }

  /**
   * Feint chỉ dùng mồi chưa được chọn. Mỗi mồi tối đa một lần, và winner
   * đã chốt không bao giờ bị gọi lại trong phase "nhấp nhả".
   */
  public generateFeints(
    winnerIds: readonly string[],
    candidateIds: readonly string[],
    random: () => number = Math.random
  ): Feint[] {
    const winnerSet = new Set(winnerIds.map(String));
    const decoys = [...new Set(candidateIds.map(String))].filter((id) => !winnerSet.has(id));
    const feints: Feint[] = [];

    for (let winnerIndex = 0; winnerIndex < winnerIds.length && decoys.length > 0; winnerIndex += 1) {
      if (random() >= 0.45) continue;
      const decoyIndex = Math.floor(random() * decoys.length);
      const [targetId] = decoys.splice(decoyIndex, 1);
      feints.push({
        targetId,
        timestamp: Date.now(),
        isPlotTwist: false,
        winnerIndex,
      });
    }

    return feints;
  }
}

export const spinEngineService = new SpinEngineService();
