import type {
  RoundStatsDictResponse,
  RoundStatsPlayerWithRounds,
} from '@banpick/shared';
import type { RoundStatsCatalog } from './catalog';
import { collectRoundStatsIds } from './normalizer';

/** Dict riêng cho một trận: chỉ các champion/equipment/synergy thật sự xuất hiện, tên EN. */
export const buildRoundStatsDict = (
  pvpId: string,
  players: RoundStatsPlayerWithRounds[],
  catalog: RoundStatsCatalog,
): RoundStatsDictResponse => {
  const ids = collectRoundStatsIds(players);
  // Bổ sung tộc/hệ của chính từng quân xuất hiện để nhãn tộc-hệ trên quân luôn resolve được.
  for (const chessId of ids.chessIds) {
    const champ = catalog.champions[String(chessId)];
    if (!champ) continue;
    for (const id of [...(champ.races || []), ...(champ.careers || [])]) {
      if (!id) continue;
      ids.synergyKeys.add(id >= 200 ? `race:${id}` : `career:${id}`);
    }
  }
  const champions: RoundStatsDictResponse['champions'] = {};
  const equipment: RoundStatsDictResponse['equipment'] = {};
  const synergy: RoundStatsDictResponse['synergy'] = {};
  const unknownChampions: number[] = [];
  const unknownEquipment: number[] = [];

  for (const chessId of [...ids.chessIds].sort((a, b) => a - b)) {
    const entry = catalog.champions[String(chessId)];
    if (entry) champions[String(chessId)] = entry;
    else unknownChampions.push(chessId);
  }
  for (const equipId of [...ids.equipIds].sort((a, b) => a - b)) {
    const entry = catalog.equipment[String(equipId)];
    if (entry) equipment[String(equipId)] = entry;
    else unknownEquipment.push(equipId);
  }
  for (const key of [...ids.synergyKeys].sort()) {
    const entry = catalog.synergy[key];
    if (entry) synergy[key] = entry;
  }

  return {
    pvpId,
    catalogVersion: catalog.version,
    champions,
    equipment,
    synergy,
    relics: catalog.relics,
    unknownChampions,
    unknownEquipment,
  };
};
