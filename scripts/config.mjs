// config.mjs — persistent configuration for ai-key-auditor.
//
// Reads/writes ~/.ai-key-auditor/config.json with defaults matching the CLI.
// CLI flags always override config file values.
//
// Config shape:
//   {
//     version: 1,
//     githubToken: null,
//     selectedServices: null,        // null = all providers
//     maxPages: 20,
//     downloadThreads: 5,
//     validationThreads: 5,
//     maxKeysPerDiff: 200,
//     autoExport: false,
//     autoExportFormat: 'json',
//     autoExportDir: null,           // null = ./ai-key-audit-<timestamp>
//     defaultDesign: 'v6',
//     defaultOutDir: null,
//     timeoutMs: 15000,
//     explore: true,                  // profile the codebase when scanning a dir
//   }

import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';

const DEFAULT_CONFIG_PATH = join(homedir(), '.ai-key-auditor', 'config.json');

export const DEFAULTS = {
  version: 1,
  githubToken: null,
  selectedServices: null,
  maxPages: 20,
  downloadThreads: 5,
  validationThreads: 5,
  maxKeysPerDiff: 200,
  autoExport: false,
  autoExportFormat: 'json',
  autoExportDir: null,
  defaultDesign: 'v6',
  defaultOutDir: null,
  timeoutMs: 15000,
  explore: true,
};

export function defaultConfigPath() {
  return DEFAULT_CONFIG_PATH;
}

export function loadConfig(path = DEFAULT_CONFIG_PATH) {
  try {
    if (!existsSync(path)) return { ...DEFAULTS };
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (!data || typeof data !== 'object') return { ...DEFAULTS };
    return { ...DEFAULTS, ...data };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveConfig(path, config) {
  mkdirSync(dirname(path), { recursive: true });
  // Atomic write: a crash mid-write must not leave a truncated config that
  // loadConfig() would silently reset to defaults.
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n', 'utf8');
  renameSync(tmp, path);
  return config;
}

// The CLI's own defaults. A config value only applies where the CLI flag was
// NOT explicitly provided — comparing against the CLI default (rather than
// truthiness) is what makes "config says 12 threads" actually take effect.
export const CLI_DEFAULTS = {
  concurrency: 5,
  timeoutMs: 15000,
  autoExportFormat: 'json',
  design: 'v6',
  maxPages: 20,
  downloadThreads: 5,
  maxKeysPerDiff: 200,
};

/**
 * Merge config into CLI options. CLI flags win; config fills in the rest.
 *
 * @param {object} opts      parsed CLI options (mutated)
 * @param {object} config    loaded config
 * @param {object} explicit  set of option names the user actually passed on the
 *                           command line — these are never overridden by config
 */
export function mergeConfigIntoOpts(opts, config, explicit = new Set()) {
  const fromConfig = (key, cfgValue, cliValue) => {
    if (explicit.has(key)) return cliValue;
    if (cliValue !== undefined && cliValue !== null && cliValue !== CLI_DEFAULTS[key]) return cliValue;
    return cfgValue ?? cliValue;
  };

  if (config.githubToken && !opts.githubToken) opts.githubToken = config.githubToken;
  if (config.selectedServices && !opts.providers) {
    opts.providers = String(config.selectedServices).split(',').map((s) => s.trim()).filter(Boolean);
  }
  opts.maxPages = fromConfig('maxPages', config.maxPages, opts.maxPages);
  opts.downloadThreads = fromConfig('downloadThreads', config.downloadThreads, opts.downloadThreads);
  opts.concurrency = fromConfig('concurrency', config.validationThreads, opts.concurrency);
  opts.maxKeysPerDiff = fromConfig('maxKeysPerDiff', config.maxKeysPerDiff, opts.maxKeysPerDiff);
  opts.autoExport = opts.autoExport || !!config.autoExport;
  opts.autoExportFormat = fromConfig('autoExportFormat', config.autoExportFormat, opts.autoExportFormat);
  opts.autoExportDir = opts.autoExportDir || config.autoExportDir || null;
  opts.design = fromConfig('design', config.defaultDesign, opts.design);
  opts.out = opts.out || config.defaultOutDir || null;
  opts.timeoutMs = fromConfig('timeoutMs', config.timeoutMs, opts.timeoutMs);
  if (!explicit.has('explore')) opts.explore = config.explore !== false;
  return opts;
}

/**
 * Build the config object to persist from the effective options.
 * Values the user did not pass on the command line keep their stored value
 * instead of being reset to the CLI default.
 */
export function configFromOpts(opts, config = DEFAULTS) {
  const keep = (key, fallback) => (opts[key] === undefined ? fallback : opts[key]);
  return {
    version: 1,
    githubToken: opts.githubToken ?? config.githubToken ?? null,
    selectedServices: opts.providers ? opts.providers.join(',') : (config.selectedServices ?? null),
    maxPages: keep('maxPages', config.maxPages ?? DEFAULTS.maxPages),
    downloadThreads: keep('downloadThreads', config.downloadThreads ?? DEFAULTS.downloadThreads),
    validationThreads: keep('concurrency', config.validationThreads ?? DEFAULTS.validationThreads),
    maxKeysPerDiff: keep('maxKeysPerDiff', config.maxKeysPerDiff ?? DEFAULTS.maxKeysPerDiff),
    autoExport: opts.autoExport ?? config.autoExport ?? false,
    autoExportFormat: keep('autoExportFormat', config.autoExportFormat ?? DEFAULTS.autoExportFormat),
    autoExportDir: opts.autoExportDir ?? config.autoExportDir ?? null,
    defaultDesign: keep('design', config.defaultDesign ?? DEFAULTS.defaultDesign),
    defaultOutDir: opts.out ?? config.defaultOutDir ?? null,
    timeoutMs: keep('timeoutMs', config.timeoutMs ?? DEFAULTS.timeoutMs),
    explore: opts.explore ?? config.explore ?? true,
  };
}
