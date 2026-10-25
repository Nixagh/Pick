import { z } from 'zod';

const OfflinePlayerSchema = z.object({
  key: z.string().trim().min(1).max(40),
  displayName: z.string().trim().min(1).max(50),
  userId: z.string().trim().min(1).max(64).optional(),
  score: z.number().min(0).max(30).optional(),
  isCaptain: z.boolean().optional(),
}).strict();

const OfflineTeamSchema = z.object({
  name: z.string().trim().min(1).max(30),
  color: z.string().trim().min(1).max(20).optional(),
  players: z.array(OfflinePlayerSchema).min(2).max(10),
}).strict();

const OfflineBetSchema = z.object({
  displayName: z.string().trim().min(1).max(50),
  teamId: z.string().trim().min(1).max(20),
  userId: z.string().trim().min(1).max(64).optional(),
  avatarUrl: z.string().trim().max(2000).optional(),
}).strict();

const OfflineClanRoundSchema = z.object({
  rollNumber: z.number().int().min(1).max(3),
  clanIds: z.array(z.string().trim().min(1).max(50)).min(1).max(3),
}).strict();

const OfflineRankingRoundSchema = z.object({
  roundNumber: z.number().int().min(1).max(3),
  playerKeys: z.array(z.string().trim().min(1).max(40)).min(2).max(100),
}).strict();

export const OfflineMatchSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^OFF[A-Z0-9]{3}$/, 'Mã trận phải có dạng OFFXXX').optional(),
  hostDisplayName: z.string().trim().min(1).max(30).optional(),
  playedAt: z.number().int().positive().optional(),
  teams: z.array(OfflineTeamSchema).min(2).max(10),
  bets: z.array(OfflineBetSchema).max(200).optional(),
  clanResults: z.array(OfflineClanRoundSchema).max(3).optional(),
  ranking: z.array(OfflineRankingRoundSchema).length(3),
}).strict();

export type OfflineMatchDto = z.infer<typeof OfflineMatchSchema>;
