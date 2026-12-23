import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { addMissingUiConfigs } from '../scripts/generate-ui-configs.mjs';

const model = (name, ...fields) => ({ name, fields: fields.map((f) => ({ name: f })) });
const ASSET = model('Asset', 'id', 'createdAt', 'name');
const THING = model('Thing', 'id', 'createdAt', 'name');

// Deliberately unlike JSON.stringify output, so any rewrite shows up.
const CURATED = `{ "Asset": {"columnOrder": ["name"],
      "name": { "label": "Title" }},
  "Retired": { "id": { "hidden": false } } }
`;

let dir;
let file;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ui-configs-'));
  file = path.join(dir, 'ui-configs.json');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const readJson = async () => JSON.parse(await fs.readFile(file, 'utf8'));

describe('addMissingUiConfigs', () => {
  it('keeps existing entries, including unlisted models, when adding another', async () => {
    await fs.writeFile(file, CURATED);

    await addMissingUiConfigs(file, [ASSET, THING]);

    const result = await readJson();
    const curated = JSON.parse(CURATED);
    expect(result.Asset).toEqual(curated.Asset);
    expect(result.Retired).toEqual(curated.Retired);
    expect(Object.keys(result)).toEqual(['Asset', 'Retired', 'Thing']);
  });

  it('adds a missing model hiding only the default fields it has', async () => {
    await fs.writeFile(file, CURATED);

    const added = await addMissingUiConfigs(file, [THING, model('Tag', 'id', 'name')]);

    expect(added).toEqual(['Thing', 'Tag']);
    const result = await readJson();
    expect(result.Thing).toEqual({ id: { hidden: true }, createdAt: { hidden: true } });
    expect(result.Tag).toEqual({ id: { hidden: true } });
  });

  it('leaves the file byte-for-byte unchanged when nothing is missing', async () => {
    await fs.writeFile(file, CURATED);

    expect(await addMissingUiConfigs(file, [ASSET])).toEqual([]);

    expect(await fs.readFile(file, 'utf8')).toBe(CURATED);
  });

  it.each(['{ "Asset": {', '[]'])('rejects %s and leaves the file unchanged', async (content) => {
    await fs.writeFile(file, content);

    await expect(addMissingUiConfigs(file, [THING])).rejects.toThrow(/Invalid JSON/);

    expect(await fs.readFile(file, 'utf8')).toBe(content);
  });

  it('creates a missing file', async () => {
    await addMissingUiConfigs(file, [THING]);

    expect(Object.keys(await readJson())).toEqual(['Thing']);
  });
});
