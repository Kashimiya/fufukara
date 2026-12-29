import { execFileSync } from 'node:child_process';
import './demo-assets.mjs';
const win = process.platform === 'win32';
const opts = { stdio: 'inherit', windowsHide: true };
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], opts);
const tasks = [
  ...(process.argv.includes('--offline') ? ['--offline'] : []),
  'testDebugUnitTest',
  'assembleDebug',
  'assemblePersonal',
];
if (win)
  execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'gradlew.bat', ...tasks], {
    ...opts,
    cwd: 'android',
  });
else execFileSync('sh', ['./gradlew', ...tasks], { ...opts, cwd: 'android' });
for (const flavor of ['debug', 'personal']) {
  execFileSync(
    process.execPath,
    ['scripts/verify-apk.mjs', 'android/app/build/outputs/apk/' + flavor + '/app-' + flavor + '.apk'],
    opts,
  );
}
