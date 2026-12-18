import { z } from 'zod';
import { RuntimeFactory } from '../ai/RuntimeFactory';

export type IndianFestivalCategory = 'national' | 'festival' | 'observance';

export interface IndianFestival {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  category: IndianFestivalCategory;
  region: string;
  description: string;
}

const FestivalItemSchema = z.object({
  name: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(['national', 'festival', 'observance']).default('festival'),
  region: z.string().default('Pan-India'),
  description: z.string().default(''),
});

const FestivalListSchema = z.array(FestivalItemSchema);

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatIsoDate(year: number, monthZeroIndexed: number, day: number): string {
  return `${year}-${pad2(monthZeroIndexed + 1)}-${pad2(day)}`;
}

/**
 * Uses the active on-device LLM to generate Indian festivals and national holidays
 * for any requested month/year without hardcoded date tables.
 */
export async function generateFestivalsForMonthWithAI(
  year: number,
  monthZeroIndexed: number,
  signal?: AbortSignal
): Promise<{ festivals: IndianFestival[]; modelAvailable: boolean; error?: string }> {
  const runtime = RuntimeFactory.getRuntime();
  if (!runtime.isReady()) {
    return {
      festivals: [],
      modelAvailable: false,
      error: 'Load a local AI model in Settings -> AI Brain to look up festivals dynamically.',
    };
  }

  const monthName = new Date(year, monthZeroIndexed, 1).toLocaleDateString('en-US', {
    month: 'long',
  });
  const monthNum = pad2(monthZeroIndexed + 1);
  const prompt = [
    `List major Indian festivals and national holidays in ${monthName} ${year} (${year}-${monthNum}).`,
    `Return ONLY a JSON array of objects: [{"name":string,"date":"${year}-${monthNum}-DD","category":"national"|"festival"|"observance","region":string,"description":string}].`,
  ].join('\n');

  try {
    const raw = await runtime.generate(prompt, { maxTokens: 512, signal });
    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) {
      return { festivals: [], modelAvailable: true };
    }
    const parsed = FestivalListSchema.safeParse(JSON.parse(match[0]));
    if (!parsed.success) {
      return { festivals: [], modelAvailable: true };
    }
    const festivals: IndianFestival[] = parsed.data.map((item, idx) => ({
      id: `${item.date}-${idx}-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: item.name,
      date: item.date,
      category: item.category,
      region: item.region,
      description: item.description,
    }));
    return { festivals, modelAvailable: true };
  } catch (err) {
    return {
      festivals: [],
      modelAvailable: true,
      error: err instanceof Error ? err.message : 'Unable to generate festivals.',
    };
  }
}

export function filterFestivals(
  festivals: readonly IndianFestival[],
  query: string,
  category: IndianFestivalCategory | 'all' = 'all'
): IndianFestival[] {
  const q = query.trim().toLowerCase();
  return festivals.filter((f) => {
    if (category !== 'all' && f.category !== category) return false;
    if (!q) return true;
    return (
      f.name.toLowerCase().includes(q) ||
      f.region.toLowerCase().includes(q) ||
      f.date.includes(q)
    );
  });
}
