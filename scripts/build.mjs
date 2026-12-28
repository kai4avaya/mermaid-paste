// Builds dist/firefox, dist/chrome and a zip of each from docs/ + extension/.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const base = { ...JSON.parse(readFileSync('extension/manifest.json', 'utf8')), version };

mkdirSync('docs/vendor', { recursive: true });
cpSync('node_modules/mermaid/dist/mermaid.min.js', 'docs/vendor/mermaid.min.js');
cpSync('node_modules/mermaid/LICENSE', 'docs/vendor/mermaid.LICENSE');

const targets = {
  firefox: {
    background: { scripts: ['background.js'] },
    browser_specific_settings: {
      gecko: { id: 'mermaid-paste@kai4avaya.github.io', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } }
    }
  },
  chrome: { background: { service_worker: 'background.js' }, minimum_chrome_version: '116' }
};

rmSync('dist', { recursive: true, force: true });
for (const [name, extra] of Object.entries(targets)) {
  const dir = `dist/${name}`;
  mkdirSync(dir, { recursive: true });
  cpSync('docs', `${dir}/app`, { recursive: true, filter: (f) => !f.endsWith('.nojekyll') });
  cpSync('extension/background.js', `${dir}/background.js`);
  writeFileSync(`${dir}/manifest.json`, JSON.stringify({ ...base, ...extra }, null, 2) + '\n');
  execFileSync('npx', ['web-ext', 'build', '--source-dir', dir, '--artifacts-dir', 'dist',
    '--filename', `mermaid-paste-${name}-${version}.zip`, '--overwrite-dest'], { stdio: 'inherit' });
}
