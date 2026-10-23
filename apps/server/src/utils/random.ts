import { randomInt } from 'crypto';

// Fisher-Yates với nguồn ngẫu nhiên mật mã; sort(() => Math.random() - 0.5) cho phân phối lệch.
export function shuffle<T>(items: readonly T[], nextInt: (maxExclusive: number) => number = randomInt): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = nextInt(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}
