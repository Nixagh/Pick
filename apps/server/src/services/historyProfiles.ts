export interface HistoryProfile {
  id: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: Record<string, string>;
}

export const collectHistoryProfileIds = (room: any): string[] => {
  const ids = new Set<string>();
  const visited = new WeakSet<object>();

  if (room?.hostId) ids.add(String(room.hostId));

  const visit = (value: any): void => {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);

    if (!Array.isArray(value)) {
      if (value.userId) ids.add(String(value.userId));
      if (value.playerId) ids.add(String(value.playerId));
      Object.values(value).forEach(visit);
      return;
    }

    value.forEach(visit);
  };

  visit(room);
  return [...ids];
};

export const applyCurrentHistoryProfiles = (room: any, profiles: HistoryProfile[]): any => {
  const profilesById = new Map(profiles.map((profile) => [String(profile.id), profile]));
  const playerUserIdByPlayerId = new Map<string, string>();
  const visited = new WeakSet<object>();

  const collectPlayerIds = (value: any): void => {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);

    if (Array.isArray(value)) {
      value.forEach(collectPlayerIds);
      return;
    }

    if (value.id && value.userId) {
      playerUserIdByPlayerId.set(String(value.id), String(value.userId));
    }
    Object.values(value).forEach(collectPlayerIds);
  };

  collectPlayerIds(room);

  const refresh = (value: any): any => {
    if (Array.isArray(value)) return value.map(refresh);
    if (!value || typeof value !== 'object') return value;

    const refreshed: Record<string, any> = {};
    Object.entries(value).forEach(([key, child]) => {
      refreshed[key] = refresh(child);
    });

    const linkedUserId = value.userId
      ? String(value.userId)
      : value.playerId
        ? profilesById.has(String(value.playerId))
          ? String(value.playerId)
          : playerUserIdByPlayerId.get(String(value.playerId))
        : undefined;
    const profile = linkedUserId ? profilesById.get(linkedUserId) : undefined;

    if (profile) {
      refreshed.displayName = profile.displayName;
      if (profile.avatarUrl) refreshed.avatarUrl = profile.avatarUrl;
      else delete refreshed.avatarUrl;
      if (profile.cosmetics) refreshed.cosmetics = profile.cosmetics;
    }

    return refreshed;
  };

  const refreshedRoom = refresh(room);
  const hostProfile = room?.hostId ? profilesById.get(String(room.hostId)) : undefined;
  if (hostProfile) refreshedRoom.hostDisplayName = hostProfile.displayName;
  return refreshedRoom;
};
