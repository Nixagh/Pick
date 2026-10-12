import { PlayerBasic, CaptainInfo } from './player';

// Response DTO classes for API

export class TeamSummary {
  id: string;
  teamIndex: number;
  name: string;
  captainId: string;
  captainName: string;
  players: PlayerBasic[];
  totalScore: number;

  constructor(team: any, allPlayers: Map<string, any>) {
    this.id = team.id;
    this.teamIndex = team.teamIndex;
    this.name = team.name;
    this.captainId = team.captainId;
    this.captainName = allPlayers.get(team.captainId)?.displayName || 'Unknown';
    this.players = team.players.map((p: any) => ({
      id: p.id,
      userId: p.userId,
      displayName: p.displayName,
      score: p.score,
      avatarUrl: p.avatarUrl,
      isManual: p.isManual,
      status: p.status,
      isCaptain: p.isCaptain,
      teamId: p.teamId,
      teamColor: p.teamColor,
      pickedAt: p.pickedAt instanceof Date ? p.pickedAt.getTime() : p.pickedAt,
    }));
    this.totalScore = team.totalScore;
  }
}

export class DraftHistoryEntry {
  captainId: string;
  captainName: string;
  pickedPlayerId: string;
  pickedPlayerName: string;
  teamIndex: number;
  timestamp: number;
  isAutoPick?: boolean;

  constructor(history: any) {
    this.captainId = history.captainId;
    this.captainName = history.captainName || 'Unknown';
    this.pickedPlayerId = history.pickedPlayerId;
    this.pickedPlayerName = history.pickedPlayerName;
    this.teamIndex = history.teamIndex;
    this.timestamp = history.timestamp;
    this.isAutoPick = history.isAutoPick;
  }
}

export class DraftState {
  currentStepIndex: number;
  currentCaptainIndex: number;
  currentTurnCaptainId: string;
  picksRemainingInStep: number;
  turnDeadlineMs: number;
  firstPickCaptainIndex: number;
  history: DraftHistoryEntry[];

  constructor(draftState: any) {
    this.currentStepIndex = draftState.currentStepIndex;
    this.currentCaptainIndex = draftState.currentCaptainIndex;
    this.currentTurnCaptainId = draftState.currentTurnCaptainId;
    this.picksRemainingInStep = draftState.picksRemainingInStep;
    this.turnDeadlineMs = draftState.turnDeadlineMs;
    this.firstPickCaptainIndex = draftState.firstPickCaptainIndex;
    this.history = draftState.history.map((h: any) => new DraftHistoryEntry(h));
  }
}

export class MatchSummary {
  teams: TeamSummary[];
  teamScores: Array<{ teamIndex: number; name: string; score: number }>;
  scoreDiff: number;
  balanceTier: 'FAIR' | 'BALANCED' | 'SKILL_GAP';
  finishedAt: number;
  draftHistory?: DraftHistoryEntry[];
  durationMs?: number;

  constructor(summary: any, allPlayers: Map<string, any>) {
    this.teams = summary.teams.map((t: any) => new TeamSummary(t, allPlayers));
    this.teamScores = summary.teamScores;
    this.scoreDiff = summary.scoreDiff;
    this.balanceTier = summary.balanceTier;
    this.finishedAt = summary.finishedAt;
    this.draftHistory = summary.draftHistory?.map((h: any) => new DraftHistoryEntry(h));
    this.durationMs = summary.durationMs;
  }
}

// Room response DTO (full room state for API)
export class Room {
  code: string;
  status: string;
  hostId: string;
  hostDisplayName: string;
  config: any;
  allPlayers: PlayerBasic[];
  spinResultPlayerIds: string[];
  selectedCaptainIds?: string[];
  availablePlayerIds: string[];
  captains: CaptainInfo[];
  teams: Record<string, any>;
  draftState?: DraftState;
  matchSummary?: MatchSummary;
  serverTimeMs: number;

  constructor(room: any) {
    this.code = room.code;
    this.status = room.status;
    this.hostId = room.hostId;
    this.hostDisplayName = room.hostDisplayName;
    this.config = room.config;
    this.allPlayers = room.allPlayers.map((p: any) => ({
      id: p.id,
      userId: p.userId,
      displayName: p.displayName,
      score: p.score,
      avatarUrl: p.avatarUrl,
      isManual: p.isManual,
      status: p.status,
      isCaptain: p.isCaptain,
      teamId: p.teamId,
      teamColor: p.teamColor,
      pickedAt: p.pickedAt instanceof Date ? p.pickedAt.getTime() : p.pickedAt,
    }));
    this.spinResultPlayerIds = room.spinResultPlayerIds;
    this.selectedCaptainIds = room.selectedCaptainIds;
    this.availablePlayerIds = room.availablePlayerIds;
    this.captains = room.captains.map((c: any) => ({
      playerId: c.playerId,
      displayName: c.displayName,
      teamIndex: c.teamIndex,
      score: c.score,
      avatarUrl: c.avatarUrl,
      teamId: c.teamId,
    }));
    this.teams = room.teams;
    
    if (room.draftState) {
      this.draftState = new DraftState(room.draftState);
    }
    
    if (room.matchSummary) {
      this.matchSummary = new MatchSummary(room.matchSummary, new Map());
    }
    
    this.serverTimeMs = room.serverTimeMs || Date.now();
  }
}