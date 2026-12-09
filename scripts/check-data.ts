import { readFileSync } from 'node:fs';
import { loadGameData } from '../src/data/load';
import { GlossarySchema } from '../schemas/glossary';
import { ImportRenderSchema } from '../schemas/import-render';

try {
  ImportRenderSchema.parse(JSON.parse(readFileSync('data/import-render.json', 'utf8')));
  const data = loadGameData();
  const glossary = GlossarySchema.parse(JSON.parse(readFileSync('data/glossary.json', 'utf8')));
  const missing: string[] = [];
  if (!glossary.verbs.includes(data.verb.id)) missing.push(`verb ${data.verb.id}`);
  for (const tier of data.verb.tiers) {
    if (!glossary.verbs.includes(tier.id)) missing.push(`verb tier ${tier.id}`);
  }
  for (const modifier of data.adverbs.modifiers) {
    if (!glossary.adverbs.includes(modifier.id)) missing.push(`adverb ${modifier.id}`);
  }
  for (const id of data.adverbs.offered) {
    if (!glossary.adverbs.includes(id)) missing.push(`offered adverb ${id}`);
  }
  for (const echo of data.echoes.catalogue) {
    if (!glossary.verbs.includes(echo.id)) missing.push(`echo ${echo.id}`);
    for (const tier of echo.tiers) {
      if (!glossary.verbs.includes(tier.id)) missing.push(`echo tier ${tier.id}`);
    }
  }
  const idle = data.gates.replays.find((row) => row.file === 'idle-dies.json');
  if (!idle || idle.maxSurvivedSeconds !== data.gates.idleMaxSurvivedSeconds) {
    missing.push('idle-dies threshold does not match idleMaxSurvivedSeconds');
  }
  if (missing.length > 0) {
    console.error(`data ids missing from glossary: ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log('data ok');
} catch (error) {
  const message = error instanceof Error ? error.message : 'Invalid game data';
  console.error(message);
  process.exit(1);
}
