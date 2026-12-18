#!/usr/bin/env node

/**
 * Cross-platform prebuilt whisper.cpp (`whisper-cli`) sidecar fetcher and SHA-256 verifier for Tauri.
 *
 * Outputs binary to src-tauri/binaries/:
 *   - whisper-cli-<target-triple>[.exe]
 *
 * Usage:
 *   node scripts/fetch-whisper-sidecar.mjs [--target <triple>] [--force] [--placeholder] [--help]
 */

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, chmod, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const BINARIES_DIR = path.join(REPO_ROOT, 'src-tauri', 'binaries');

const DEFAULT_WHISPER_RELEASE_BASE_URL =
  'https://github.com/samstone86/leonardo-core/releases/download/whisper-v1.9.6';

const SUPPORTED_TARGETS = new Set([
  'x86_64-pc-windows-msvc',
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
  'x86_64-unknown-linux-gnu',
]);

/** @type {Record<string, string>} */
const TARGET_TO_ASSET = {
  'x86_64-pc-windows-msvc': 'whisper-cli-windows-x64.exe',
  'aarch64-apple-darwin': 'whisper-cli-macos-arm64',
  'x86_64-apple-darwin': 'whisper-cli-macos-x64',
};

/**
 * Detects the Rust/Tauri target triple for the current host OS and architecture.
 * @returns {string}
 */
function detectHostTarget() {
  const { platform, arch } = process;

  if (platform === 'win32' && arch === 'x64') {
    return 'x86_64-pc-windows-msvc';
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return 'aarch64-apple-darwin';
  }
  if (platform === 'darwin' && arch === 'x64') {
    return 'x86_64-apple-darwin';
  }
  if (platform === 'linux' && arch === 'x64') {
    return 'x86_64-unknown-linux-gnu';
  }

  throw new Error(
    `Unsupported host platform/architecture: ${platform}/${arch}. Pass --target <triple> explicitly.`,
  );
}

/**
 * Prints CLI usage instructions.
 */
function printUsage() {
  console.log(`Usage: node scripts/fetch-whisper-sidecar.mjs [options]

Options:
  --target <triple>  Target triple (${Array.from(SUPPORTED_TARGETS).join(', ')})
  --force            Overwrite an existing whisper-cli sidecar or placeholder
  --placeholder      Create a non-functional placeholder file for CI Rust checks
  -h, --help         Show this help message

Environment variables:
  WHISPER_CLI_BASE_URL  Override the release download base URL (default: ${DEFAULT_WHISPER_RELEASE_BASE_URL})`);
}

/**
 * Parses CLI arguments.
 * @param {string[]} argv
 * @returns {{ target: string, force: boolean, placeholder: boolean, help: boolean }}
 */
function parseArgs(argv) {
  let target = '';
  let force = false;
  let placeholder = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--placeholder') {
      placeholder = true;
    } else if (arg === '--target') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --target.');
      }
      target = next;
      i += 1;
    } else if (arg.startsWith('--target=')) {
      target = arg.slice('--target='.length);
      if (!target) {
        throw new Error('Missing value for --target=.');
      }
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (help) {
    return {
      target: target || '',
      force,
      placeholder,
      help: true,
    };
  }

  const resolvedTarget = target || detectHostTarget();
  if (!SUPPORTED_TARGETS.has(resolvedTarget)) {
    throw new Error(
      `Unsupported target triple "${resolvedTarget}". Supported targets: ${Array.from(SUPPORTED_TARGETS).join(', ')}.`,
    );
  }

  return {
    target: resolvedTarget,
    force,
    placeholder,
    help: false,
  };
}

/**
 * Checks whether a path exists on disk.
 * @param {string} filePath
 * @returns {Promise<boolean>}
 */
async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

/**
 * Computes the destination sidecar path for a target triple.
 * @param {string} target
 * @returns {{ binaryPath: string, isWindows: boolean }}
 */
function getBinaryPath(target) {
  const isWindows = target.includes('-windows-');
  const ext = isWindows ? '.exe' : '';
  return {
    binaryPath: path.join(BINARIES_DIR, `whisper-cli-${target}${ext}`),
    isWindows,
  };
}

/**
 * Fetches UTF-8 text content from a URL.
 * @param {string} url
 * @returns {Promise<string>}
 */
async function fetchText(url) {
  console.log(`Downloading ${url}...`);
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'leonardo-precut-sidecar-fetcher',
    },
  });

  if (!response.ok) {
    throw new Error(`Download failed (${response.status} ${response.statusText}) for ${url}`);
  }

  return response.text();
}

/**
 * Parses a SHA256SUMS.txt manifest and returns the expected lowercase hex digest for `assetName`.
 * @param {string} manifestText
 * @param {string} assetName
 * @returns {string}
 */
function parseExpectedSha256(manifestText, assetName) {
  for (const rawLine of manifestText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) {
      continue;
    }

    const hash = match[1].toLowerCase();
    const rawName = match[2].trim().replace(/^\.\//, '');
    if (rawName === assetName || path.basename(rawName) === assetName) {
      return hash;
    }
  }

  throw new Error(`No SHA-256 entry found for "${assetName}" in SHA256SUMS.txt.`);
}

/**
 * Downloads a URL to a local file path.
 * @param {string} url
 * @param {string} destinationPath
 */
async function downloadFile(url, destinationPath) {
  console.log(`Downloading ${url}...`);
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'leonardo-precut-sidecar-fetcher',
    },
  });

  if (!response.ok) {
    throw new Error(`Download failed (${response.status} ${response.statusText}) for ${url}`);
  }
  if (!response.body) {
    throw new Error(`Empty response body when downloading ${url}`);
  }

  await pipeline(Readable.fromWeb(response.body), createWriteStream(destinationPath));
}

/**
 * Computes the lowercase hex SHA-256 digest of a file on disk.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
async function computeFileSha256(filePath) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(filePath), hash);
  return hash.digest('hex').toLowerCase();
}

/**
 * Atomically moves `tempPath` into `destPath`, replacing any existing file cleanly.
 * @param {string} tempPath
 * @param {string} destPath
 */
async function atomicReplace(tempPath, destPath) {
  try {
    await rename(tempPath, destPath);
  } catch (error) {
    if (await fileExists(destPath)) {
      await rm(destPath, { force: true });
      await rename(tempPath, destPath);
      return;
    }
    throw error;
  }
}

/**
 * Creates a non-functional placeholder whisper-cli file for CI Rust compilation checks.
 * @param {{ binaryPath: string, isWindows: boolean }} info
 * @param {boolean} force
 */
async function writePlaceholder(info, force) {
  await mkdir(BINARIES_DIR, { recursive: true });

  if ((await fileExists(info.binaryPath)) && !force) {
    throw new Error(
      `Refusing to overwrite existing sidecar file: ${path.relative(REPO_ROOT, info.binaryPath)}. Pass --force to overwrite.`,
    );
  }

  const content = info.isWindows
    ? '@echo off\r\necho Placeholder whisper-cli sidecar for CI Rust check only. 1>&2\r\nexit /b 1\r\n'
    : '#!/usr/bin/env sh\necho "Placeholder whisper-cli sidecar for CI Rust check only." >&2\nexit 1\n';

  await writeFile(info.binaryPath, content, 'utf8');
  if (!info.isWindows) {
    await chmod(info.binaryPath, 0o755);
  }

  console.warn(
    'WARNING: Created non-functional placeholder whisper-cli sidecar file for CI Rust compilation checks only.',
  );
  console.warn(`  - ${path.relative(REPO_ROOT, info.binaryPath)}`);
  console.warn('WARNING: Do NOT ship placeholder files in release builds.');
}

/**
 * Downloads, SHA-256 verifies, and atomically installs the prebuilt whisper-cli binary.
 * @param {string} target
 * @param {{ binaryPath: string, isWindows: boolean }} info
 */
async function fetchWhisperSidecar(target, info) {
  const assetName = TARGET_TO_ASSET[target];
  if (!assetName) {
    throw new Error(
      `No prebuilt whisper-cli release asset is available for target "${target}". Use --placeholder for CI checks or install whisper-cli manually.`,
    );
  }

  const baseUrl = (process.env.WHISPER_CLI_BASE_URL || DEFAULT_WHISPER_RELEASE_BASE_URL).replace(
    /\/+$/,
    '',
  );
  const checksumsUrl = `${baseUrl}/SHA256SUMS.txt`;
  const binaryUrl = `${baseUrl}/${assetName}`;

  const manifestText = await fetchText(checksumsUrl);
  const expectedSha256 = parseExpectedSha256(manifestText, assetName);

  await mkdir(BINARIES_DIR, { recursive: true });
  const tempPath = path.join(
    BINARIES_DIR,
    `.${path.basename(info.binaryPath)}.${process.pid}.${Date.now()}.part`,
  );

  try {
    await downloadFile(binaryUrl, tempPath);

    const fileInfo = await stat(tempPath);
    if (!fileInfo.isFile() || fileInfo.size === 0) {
      throw new Error(`Downloaded whisper-cli asset "${assetName}" is empty or invalid.`);
    }

    const actualSha256 = await computeFileSha256(tempPath);
    if (actualSha256 !== expectedSha256) {
      throw new Error(
        `SHA-256 mismatch for "${assetName}": expected ${expectedSha256}, got ${actualSha256}.`,
      );
    }

    if (!info.isWindows) {
      await chmod(tempPath, 0o755);
    }

    await atomicReplace(tempPath, info.binaryPath);
    console.log(
      `Installed and verified ${path.relative(REPO_ROOT, info.binaryPath)} (sha256: ${actualSha256})`,
    );
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  const info = getBinaryPath(options.target);

  if (options.placeholder) {
    await writePlaceholder(info, options.force);
    return;
  }

  if ((await fileExists(info.binaryPath)) && !options.force) {
    const existingStat = await stat(info.binaryPath);
    if (existingStat.isFile() && existingStat.size > 0) {
      console.log(
        `Sidecar ${path.relative(REPO_ROOT, info.binaryPath)} already exists (pass --force to re-download).`,
      );
      return;
    }
  }

  await fetchWhisperSidecar(options.target, info);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
