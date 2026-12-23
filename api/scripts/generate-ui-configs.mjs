import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getEnabledModels } from '../config/resourceManifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const schemaPath = path.resolve(__dirname, '../prisma/schema.prisma');

const DEFAULT_HIDDEN = ['id', 'createdAt'];

const outFile = path.resolve(__dirname, '../../web/public/meta/ui-configs.json');

const generateConfig = (model) => {
  const config = {};
  
  DEFAULT_HIDDEN.forEach((fieldName) => {
    if (model.fields.some((f) => f.name === fieldName)) {
      config[fieldName] = { hidden: true };
    }
  });
  
  return config;
};

// Only a missing file may count as empty: the file is curated by hand, and treating an
// unreadable or broken one as empty would overwrite it with defaults.
const readExisting = async (file) => {
  let content;
  try {
    content = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error(`Cannot read ${file}: ${error.message}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new Error(`Invalid JSON in ${file}: ${error.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid JSON in ${file}: expected an object keyed by model name`);
  }
  return parsed;
};

// Adds the models the file doesn't have yet and returns their names. Existing entries are
// never merged or removed, including ones for models that aren't passed in.
export const addMissingUiConfigs = async (file, models) => {
  const uiConfigs = await readExisting(file);
  const missing = models.filter((m) => !Object.hasOwn(uiConfigs, m.name));
  
  // Not rewriting keeps the hand formatting and avoids a needless diff.
  if (missing.length === 0) return [];
  
  missing.forEach((model) => {
    uiConfigs[model.name] = generateConfig(model);
  });
  
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(uiConfigs, null, 2), 'utf8');
  
  return missing.map((m) => m.name);
};

const main = async () => {
  console.log('📂 Reading schema from:', schemaPath);
  
  const schemaContent = await fs.readFile(schemaPath, 'utf8');
  const prismaInternals = await import('@prisma/internals');
  const getDMMF = prismaInternals.getDMMF || prismaInternals.default?.getDMMF;
  
  if (!getDMMF) {
    throw new Error('Could not find getDMMF in @prisma/internals');
  }
  
  const dmmf = await getDMMF({ datamodel: schemaContent });
  const enabledModelNames = new Set(getEnabledModels());
  const models = dmmf.datamodel.models.filter((m) => enabledModelNames.has(m.name));
  
  console.log(`📋 Found ${models.length} models:`, models.map(m => m.name));
  
  const added = await addMissingUiConfigs(outFile, models);
  
  console.log(
    added.length
      ? `✅ Added ${added.join(', ')} to ${outFile}`
      : `✅ No missing models, left ${outFile} unchanged`
  );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('❌ Failed to generate UI configs:', e);
    process.exit(1);
  });
}
