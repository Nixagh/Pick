import * as XLSX from 'xlsx';
import { normalizePlayerName } from './playerName';

export interface ExcelPlayerRow {
  name: string;
  score?: number;
}

const NAME_HEADERS = ['name', 'player', 'player name', 'tên', 'ten', 'người chơi', 'nguoi choi'];
const SCORE_HEADERS = ['score', 'point', 'diem', 'điểm'];

function findHeader(row: Record<string, unknown>, candidates: string[]): string | undefined {
  return Object.keys(row).find((key) => candidates.includes(key.trim().toLowerCase()));
}

function parseScore(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const score = Number(typeof value === 'string' ? value.trim() : value);
  return Number.isFinite(score) ? score : undefined;
}

function parseWorkbook(workbook: XLSX.WorkBook): ExcelPlayerRow[] {
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];

  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
  const players: ExcelPlayerRow[] = [];

  for (const row of rows) {
    const nameKey = findHeader(row, NAME_HEADERS);
    const name = String((nameKey ? row[nameKey] : '') ?? '').trim();
    if (!name) continue;

    const scoreKey = findHeader(row, SCORE_HEADERS);
    players.push({
      name,
      score: scoreKey ? parseScore(row[scoreKey]) : undefined,
    });
  }

  return players;
}

/**
 * Parse an Excel file from disk and extract player rows.
 * Expected columns: player name and an optional score column.
 */
export function parseExcelFile(filePath: string): ExcelPlayerRow[] {
  return parseWorkbook(XLSX.readFile(filePath));
}

/**
 * Parse an Excel buffer (remote files) and extract player rows.
 */
export function parseExcelBuffer(buffer: Buffer): ExcelPlayerRow[] {
  return parseWorkbook(XLSX.read(buffer));
}

/**
 * Match an Excel name to exactly one player after Unicode/whitespace normalization.
 * Ambiguous or partial matches are rejected so sync never updates the wrong account.
 */
export function findBestNameMatch(
  excelName: string,
  players: Array<{ displayName: string; id: string }>
): { player: { displayName: string; id: string }; confidence: number } | null {
  const target = normalizePlayerName(excelName);
  if (!target) return null;

  const matches = players.filter((player) => normalizePlayerName(player.displayName) === target);
  if (matches.length !== 1) return null;

  return { player: matches[0], confidence: 100 };
}
