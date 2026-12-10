import { MCQQuestion } from '../types';

function hashStringFNV1a(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffleBlocks<T>(blocks: T[], seedStr: string): T[] {
  if (blocks.length <= 1) return [...blocks];
  const out = [...blocks];
  const rand = createMulberry32(hashStringFNV1a(seedStr));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function isIdentityOrder(indices: number[]): boolean {
  for (let i = 0; i < indices.length; i += 1) {
    if (indices[i] !== i) return false;
  }
  return true;
}

/**
 * Builds a deterministic per-student MCQ display mapping (`displayPosition -> canonicalIndex`).
 * Linked scenario MCQs (sharing scenarioId/scenarioText) stay grouped in contiguous blocks
 * so "Scenario Context (MCQs X-Y)" remains coherent while every student receives a unique order.
 */
export function buildStudentMcqDisplayOrder(
  testId: string,
  studentUid: string,
  questions: MCQQuestion[],
  shuffleEnabled: boolean,
): number[] {
  const count = questions.length;
  const identity = Array.from({ length: count }, (_, idx) => idx);
  if (!shuffleEnabled || count <= 1) {
    return identity;
  }

  const blocks: number[][] = [];
  let i = 0;
  while (i < count) {
    const q = questions[i];
    const scenText = (q?.scenarioText ?? '').trim();
    if (!scenText) {
      blocks.push([i]);
      i += 1;
      continue;
    }
    const scenKey = (q?.scenarioId ?? '').trim() || scenText;
    const group: number[] = [i];
    let next = i + 1;
    while (next < count) {
      const nq = questions[next];
      const nextText = (nq?.scenarioText ?? '').trim();
      const nextKey = (nq?.scenarioId ?? '').trim() || nextText;
      if (nextText && nextKey === scenKey) {
        group.push(next);
        next += 1;
      } else {
        break;
      }
    }
    blocks.push(group);
    i = next;
  }

  if (blocks.length <= 1) {
    return identity;
  }

  let shuffledBlocks = seededShuffleBlocks(blocks, `${testId}:${studentUid}:mcq`);
  let flattened = shuffledBlocks.flat();
  if (isIdentityOrder(flattened)) {
    shuffledBlocks = [...shuffledBlocks.slice(1), shuffledBlocks[0]];
    flattened = shuffledBlocks.flat();
  }
  return flattened;
}

/**
 * Builds a deterministic per-student subjective question display mapping (`displayPosition -> canonicalIndex`).
 */
export function buildStudentSubjDisplayOrder(
  testId: string,
  studentUid: string,
  sectionKey: 'short' | 'long',
  count: number,
  shuffleEnabled: boolean,
): number[] {
  const identity = Array.from({ length: count }, (_, idx) => idx);
  if (!shuffleEnabled || count <= 1) {
    return identity;
  }

  let shuffled = seededShuffleBlocks(identity, `${testId}:${studentUid}:${sectionKey}`);
  if (isIdentityOrder(shuffled)) {
    shuffled = [...shuffled.slice(1), shuffled[0]];
  }
  return shuffled;
}
