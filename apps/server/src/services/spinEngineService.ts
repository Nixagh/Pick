import { Feint, PickEventType } from '@banpick/shared';

export class SpinEngineService {
  /** Roll event based on probabilities */
  public rollEvent(probabilities?: { [key in PickEventType]?: number }): PickEventType {
    const probs = probabilities || {
      ufo: 0.72,
      lightning: 0.07,
      sunbeam: 0.07,
      police: 0.07,
      tornado: 0.07,
    };

    const roll = Math.random();
    let cumulative = 0;

    for (const [eventType, prob] of Object.entries(probs)) {
      cumulative += prob;
      if (roll < cumulative) return eventType as PickEventType;
    }

    return 'ufo';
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
