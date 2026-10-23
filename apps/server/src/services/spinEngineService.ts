import { RoomState, SpinMode, PickEventType, SpinResult, Feint } from '@banpick/shared';
import { RoomStore } from '../store/roomStore';
import { shuffle } from '../utils/random';

export class SpinEngineService {
  private roomStore = RoomStore.getInstance();

  /**
   * Roll event based on probabilities
   */
  public rollEvent(probabilities?: { [key in PickEventType]?: number }): PickEventType {
    const probs = probabilities || {
      ufo: 0.72,
      lightning: 0.07,
      sunbeam: 0.07,
      police: 0.07,
      tornado: 0.07
    };
    
    const roll = Math.random();
    let cumulative = 0;
    
    for (const [eventType, prob] of Object.entries(probs)) {
      cumulative += prob;
      if (roll < cumulative) {
        return eventType as PickEventType;
      }
    }
    
    return 'ufo'; // fallback
  }

  /**
   * Generate the feint sequence for one winner round.
   * Every winner is teased at least once, then optionally a decoy is dangled
   * before the real lock so the selection keeps its "nhấp nhả" beat.
   */
  public generateFeints(winnerId: string, allPlayerIds: string[], winnerIndex = 0): Feint[] {
    if (allPlayerIds.length === 0) return [];

    const feints: Feint[] = [
      {
        targetId: winnerId,
        timestamp: Date.now(),
        isPlotTwist: true,
        winnerIndex,
      },
    ];

    const decoys = allPlayerIds.filter((id) => id !== winnerId);
    if (decoys.length > 0 && Math.random() < 0.45) {
      feints.push({
        targetId: decoys[Math.floor(Math.random() * decoys.length)],
        timestamp: Date.now() + 1000,
        isPlotTwist: false,
        winnerIndex,
      });
    }

    return feints;
  }

  /**
   * Select winners using Fisher-Yates shuffle
   */
  public selectWinners(playerIds: string[], count: number): string[] {
    const shuffled = shuffle(playerIds);
    return shuffled.slice(0, Math.min(count, shuffled.length));
  }

  /**
   * Start new spin V2 - server-side logic
   */
  public startSpinV2(
    roomState: RoomState,
    participantIds: string[]
  ): SpinResult {
    // Get valid participants
    const validParticipants = roomState.allPlayers.filter(p => 
      participantIds.includes(p.id)
    );
    
    if (validParticipants.length === 0) {
      throw new Error('Không có người chơi hợp lệ để quay');
    }
    
    // Get sure pick players
    const surePickIds = validParticipants
      .filter(p => p.isSurePick)
      .map(p => p.id);
    
    // Determine final pool
    let finalPool = validParticipants.map(p => p.id);
    
    // If sure picks exist and room has maxPlayers config, ensure sure picks are in pool
    if (surePickIds.length > 0 && roomState.config.maxPlayers) {
      // Keep sure picks, fill rest from pool
      const remainingSlots = roomState.config.maxPlayers - surePickIds.length;
      if (remainingSlots > 0) {
        const otherPool = validParticipants
          .filter(p => !surePickIds.includes(p.id))
          .map(p => p.id);
        const randomOthers = this.selectWinners(otherPool, remainingSlots);
        finalPool = [...surePickIds, ...randomOthers];
      }
    }
    
    // Select winners
    const winnerIds = this.selectWinners(finalPool, roomState.config.maxPlayers || 8);
    
    // Roll event
    const event = this.rollEvent(roomState.config.eventProbabilities);
    
    // Every winner gets their own feint round before being locked
    const feints = winnerIds.flatMap((winnerId, index) =>
      this.generateFeints(winnerId, finalPool, index),
    );
    
    // Determine theme (default to GLOOMY if not set)
    const theme = roomState.config.spinTheme || 'GLOOMY';
    
    return {
      winnerIds,
      event,
      feints,
      theme
    };
  }
}

export const spinEngineService = new SpinEngineService();
