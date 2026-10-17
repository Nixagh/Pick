/**
 * Pre-loads all clan images from src/assets using Vite's import.meta.glob
 * Returns a mapping from relative path (e.g. "assets/races/Goblin.png") to resolved URL.
 */
const raceImages = import.meta.glob('../assets/races/*.png', { eager: true, query: '?url', import: 'default' });
const classImages = import.meta.glob('../assets/classes/*.png', { eager: true, query: '?url', import: 'default' });


const imageMap: Record<string, string> = {};

for (const [key, url] of Object.entries(raceImages)) {
  // key looks like "../assets/races/Goblin.png"
  // We store it by the last two path segments: "assets/races/Goblin.png"
  const parts = key.replace('../', '');
  imageMap[parts] = url as string;
}

for (const [key, url] of Object.entries(classImages)) {
  const parts = key.replace('../', '');
  imageMap[parts] = url as string;
}

/**
 * Given a clan image path string (e.g. "assets/races/Goblin.png"),
 * returns the resolved Vite asset URL.
 */
export function getClanImageUrl(imagePath: string | undefined): string | undefined {
  if (!imagePath) return undefined;
  // Normalise: strip leading slash or backslash, replace backslashes
  const normalised = imagePath.replace(/^[/\\]+/, '').replace(/\\/g, '/');
  return imageMap[normalised] ?? undefined;
}
