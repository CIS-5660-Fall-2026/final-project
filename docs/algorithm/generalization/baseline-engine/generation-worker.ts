import { generateDungeon } from "./generator.ts";
import { validateDungeon } from "./validation.ts";
import type { Parameters } from "./types.ts";
self.onmessage = (event: MessageEvent<Parameters>) => {
  const started = performance.now();
  try {
    const dungeon=generateDungeon(event.data);
    const validation=validateDungeon(dungeon);
    if(!validation.valid)throw new Error('Generated map failed validation: '+validation.errors.join('; '));
    self.postMessage({
      dungeon,
      ms: performance.now() - started,
    });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
