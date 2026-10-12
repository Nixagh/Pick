import * as XLSX from 'xlsx';
import { readFileSync } from 'fs';

/**
 * Parse Excel file and extract player data
 * Expected format:
 * Column A: Player Name
 * Column B: Score (optional)
 * 
 * @param filePath Path to local Excel file
 * @returns Array of { name, score } objects
 */
export function parseExcelFile(filePath: string): Array<{ name: string; score?: number }> {
  const workbook = XLSX.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  
  // Convert sheet to JSON
  const jsonData = XLSX.utils.sheet_to_json(worksheet);
  
  const players: Array<{ name: string; score?: number }> = [];
  
  jsonData.forEach((row: any) => {
    // Try to find name and score columns (case-insensitive)
    const nameKey = Object.keys(row).find(key => key.toLowerCase() === 'name' || key.toLowerCase() === 'player' || key.toLowerCase() === 'player name');
    const scoreKey = Object.keys(row).find(key => key.toLowerCase() === 'score' || key.toLowerCase() === 'point' || key.toLowerCase() === 'diem');
    
    if (nameKey && row[nameKey]) {
      players.push({
        name: String(row[nameKey]).trim(),
        score: scoreKey && row[scoreKey] ? Number(row[scoreKey]) : undefined,
      });
    }
  });
  
  return players;
}

/**
 * Parse Excel from buffer (for remote files)
 * 
 * @param buffer Excel file buffer
 * @returns Array of { name, score } objects
 */
export function parseExcelBuffer(buffer: Buffer): Array<{ name: string; score?: number }> {
  const workbook = XLSX.read(buffer);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  
  const jsonData = XLSX.utils.sheet_to_json(worksheet);
  
  const players: Array<{ name: string; score?: number }> = [];
  
  jsonData.forEach((row: any) => {
    const nameKey = Object.keys(row).find(key => key.toLowerCase() === 'name' || key.toLowerCase() === 'player' || key.toLowerCase() === 'player name');
    const scoreKey = Object.keys(row).find(key => key.toLowerCase() === 'score' || key.toLowerCase() === 'point' || key.toLowerCase() === 'diem');
    
    if (nameKey && row[nameKey]) {
      players.push({
        name: String(row[nameKey]).trim(),
        score: scoreKey && row[scoreKey] ? Number(row[scoreKey]) : undefined,
      });
    }
  });
  
  return players;
}

/**
 * Calculate fuzzy match score between two strings
 * 
 * @param str1 First string
 * @param str2 Second string
 * @returns Match score (0-100)
 */
export function calculateNameMatch(str1: string, str2: string): number {
  const s1 = str1.toLowerCase().trim();
  const s2 = str2.toLowerCase().trim();
  
  if (s1 === s2) return 100;
  if (s1.length === 0 || s2.length === 0) return 0;
  
  // Simple Levenshtein-like algorithm for fuzzy matching
  const longer = s1.length > s2.length ? s1 : s2;
  const shorter = s1.length > s2.length ? s2 : s1;
  
  if (longer.length === 0) return 100;
  
  const longerLength = longer.length;
  if (longerLength === 1) return shorter === longer ? 100 : 0;
  
  // Check for common patterns
  const words1 = s1.split(/\s+/);
  const words2 = s2.split(/\s+/);
  
  // Exact match on first word
  if (words1[0] && words2[0] && words1[0] === words2[0]) {
    return 90 + (words1.length === words2.length ? 10 : 0);
  }
  
  // Partial match - check if all words in shorter are in longer
  const allWordsMatch = words2.every(w => s1.includes(w));
  if (allWordsMatch) return 80;
  
  // Character-level similarity using simple algorithm
  let matches = 0;
  for (let i = 0; i < shorter.length; i++) {
    if (longer.includes(shorter[i])) {
      matches++;
    }
  }
  
  return Math.round((matches / longerLength) * 100);
}

/**
 * Find best match for a name in a list of players
 * 
 * @param excelName Name from Excel
 * @param players List of players to search
 * @param minConfidence Minimum confidence for match (default: 70)
 * @returns Matched player or null
 */
export function findBestNameMatch(
  excelName: string,
  players: Array<{ displayName: string; id: string }>,
  minConfidence: number = 70
): { player: { displayName: string; id: string }; confidence: number } | null {
  let bestMatch: { player: { displayName: string; id: string }; confidence: number } | null = null;
  
  for (const player of players) {
    const confidence = calculateNameMatch(excelName, player.displayName);
    if (confidence >= minConfidence && (!bestMatch || confidence > bestMatch.confidence)) {
      bestMatch = {
        player,
        confidence,
      };
    }
  }
  
  return bestMatch;
}