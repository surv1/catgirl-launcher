// The website's try-on uses the launcher's 3D studio unchanged, except that three.js comes from a CDN.
// Run after changing src/renderer/studio/studio.js:  node tools/sync-site-studio.js   (npm test checks it)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(pkg.dependencies.three).replace(/^[~^]/, '');
function siteCopy() {
  const src = fs.readFileSync(path.join(root, 'src/renderer/studio/studio.js'), 'utf8');
  return src.replace("'../../../node_modules/three/build/three.module.js'", `'https://cdn.jsdelivr.net/npm/three@${version}/build/three.module.js'`);
}
// The admin console is the same two files on the website and in the launcher.
const ADMIN = ['console.js', 'console.css'];
const adminSrc = (f) => fs.readFileSync(path.join(root, 'src/renderer/admin', f), 'utf8');
const adminDst = (f) => path.join(root, 'docs/admin', f);
if (require.main === module) {
  if (process.argv[2] === '--check') {
    const ok = fs.readFileSync(path.join(root, 'docs/studio.js'), 'utf8') === siteCopy();
    if (!ok) { console.error('docs/studio.js is out of date: run node tools/sync-site-studio.js'); process.exit(1); }
    for (const f of ADMIN) {
      if (!fs.existsSync(adminDst(f)) || fs.readFileSync(adminDst(f), 'utf8') !== adminSrc(f)) { console.error(`docs/admin/${f} is out of date: run node tools/sync-site-studio.js`); process.exit(1); }
    }
    console.log('website studio and admin console are up to date');
  } else {
    fs.writeFileSync(path.join(root, 'docs/studio.js'), siteCopy());
    for (const f of ADMIN) fs.writeFileSync(adminDst(f), adminSrc(f));
    console.log('wrote docs/studio.js and docs/admin/console.{js,css}');
  }
}
