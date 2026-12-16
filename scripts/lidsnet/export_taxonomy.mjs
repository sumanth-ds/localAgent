import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const taxonomyPath = path.join(repoRoot, 'src/engine/agent/IntentTaxonomy.ts');
const outPath = path.join(__dirname, 'intent_dataset.json');

const source = fs.readFileSync(taxonomyPath, 'utf8');

// Extract { id, domain, prototypes: [...] } blocks from IntentTaxonomy.ts
const entryRegex =
  /\{\s*id:\s*'([^']+)',\s*domain:\s*'([^']+)',[\s\S]*?prototypes:\s*\[([\s\S]*?)\],\s*\}/g;

const intents = [];
let match;
while ((match = entryRegex.exec(source)) !== null) {
  const [, id, domain, rawPrototypes] = match;
  const prototypes = [];
  const strRegex = /'([^']+)'/g;
  let strMatch;
  while ((strMatch = strRegex.exec(rawPrototypes)) !== null) {
    prototypes.push(strMatch[1]);
  }
  intents.push({ id, domain, prototypes });
}

if (intents.length === 0) {
  console.error('Failed to extract any intents from IntentTaxonomy.ts');
  process.exit(1);
}

fs.writeFileSync(outPath, JSON.stringify({ version: 1, intents }, null, 2) + '\n', 'utf8');
console.log(`Exported ${intents.length} intents to ${outPath}`);
