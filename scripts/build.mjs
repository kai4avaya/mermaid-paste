// Bundles mcp/server.mjs, then builds dist/firefox, dist/chrome and a zip of each from docs/ + extension/.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const base = { ...JSON.parse(readFileSync('extension/manifest.json', 'utf8')), version };

mkdirSync('docs/vendor', { recursive: true });
cpSync('node_modules/mermaid/dist/mermaid.min.js', 'docs/vendor/mermaid.min.js');
cpSync('node_modules/mermaid/LICENSE', 'docs/vendor/mermaid.LICENSE');

const targets = {
  firefox: {
    background: { scripts: ['background.js'] },
    // Firefox's default adds upgrade-insecure-requests, which would break the loopback agent bridge.
    content_security_policy: { extension_pages: "script-src 'self'" },
    browser_specific_settings: {
      gecko: { id: 'mermaid-paste@kai4avaya.github.io', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } }
    }
  },
  chrome: { background: { service_worker: 'background.js' }, minimum_chrome_version: '116' }
};

const { metafile } = await build({
  metafile: true,
  entryPoints: ['mcp/src/server.mjs'], outfile: 'mcp/server.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node20',
  define: { __VERSION__: JSON.stringify(version) }, legalComments: 'inline',
  // Bundled CommonJS packages still call require() for Node built-ins.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" }
});

const bundled = new Set(Object.keys(metafile.inputs).map((f) => f.match(/^(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]).filter(Boolean));
writeFileSync('mcp/THIRD_PARTY_LICENSES.txt', [...bundled].sort().map((dir) => {
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const { name, version: v, license } = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  return `${name} ${v} (${license})\n\n${file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : 'No license file in package.'}\n`;
}).join(`\n${'-'.repeat(70)}\n\n`));

rmSync('dist', { recursive: true, force: true });
for (const [name, extra] of Object.entries(targets)) {
  const dir = `dist/${name}`;
  mkdirSync(dir, { recursive: true });
  cpSync('docs', `${dir}/app`, { recursive: true, filter: (f) => !f.endsWith('.nojekyll') });
  // Keep browser extensions 100% offline with zero remote scripts or analytics.
  const extIndex = `${dir}/app/index.html`;
  const extHtml = readFileSync(extIndex, 'utf8')
    .replace(/\n?<script defer src="https:\/\/cube\.kaik\.space\/analytics\.js"><\/script>/g, '')
    .replace(
      /script-src 'self'[^;]*;/,
      "script-src 'self';"
    )
    .replace(
      /connect-src http:\/\/127\.0\.0\.1:41731[^;]*;/,
      'connect-src http://127.0.0.1:41731;'
    );
  writeFileSync(extIndex, extHtml);
  cpSync('extension/background.js', `${dir}/background.js`);
  writeFileSync(`${dir}/manifest.json`, JSON.stringify({ ...base, ...extra }, null, 2) + '\n');
  execFileSync('npx', ['web-ext', 'build', '--source-dir', dir, '--artifacts-dir', 'dist',
    '--filename', `mermaid-paste-${name}-${version}.zip`, '--overwrite-dest'], { stdio: 'inherit' });
}
