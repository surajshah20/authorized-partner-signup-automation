/**
 * Builds the submission artifacts from the latest Playwright run:
 *   - test_report.pdf  (steps, timings, pass/fail, environment, screenshot)
 *   - demo_video.mp4   (converted from Playwright's recorded .webm)
 *
 * Usage: node scripts/make_test_report.js   (run after `npx playwright test`)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const RESULTS = path.join(ROOT, 'test-results', 'results.json');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function findFiles(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) findFiles(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

(async () => {
  if (!fs.existsSync(RESULTS)) throw new Error('No test-results/results.json – run `npx playwright test` first.');
  const json = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
  const spec = json.suites.flatMap(function walk(s) { return [...(s.specs || []), ...(s.suites || []).flatMap(walk)]; })[0];
  const result = spec.tests[0].results.at(-1);
  const passed = result.status === 'passed';
  const testData = (result.attachments || []).find((a) => a.name === 'test-data.json');
  const data = testData?.body ? Buffer.from(testData.body, 'base64').toString() : testData?.path ? fs.readFileSync(testData.path, 'utf8') : '{}';

  // ---- video -> mp4
  const webm = findFiles(path.join(ROOT, 'test-results'), '.webm')[0];
  let videoNote = 'No video found';
  if (webm) {
    const ffmpeg = require('ffmpeg-static');
    const r = spawnSync(ffmpeg, ['-y', '-i', webm, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an', path.join(ROOT, 'demo_video.mp4')], { stdio: 'ignore' });
    videoNote = r.status === 0 ? 'demo_video.mp4 created' : 'ffmpeg conversion failed – the raw .webm is in test-results/';
  }
  console.log(videoNote);

  // ---- screenshot (final page)
  const shot = findFiles(path.join(ROOT, 'test-results'), '.png').sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const shotTag = shot ? `<img src="data:image/png;base64,${fs.readFileSync(shot).toString('base64')}">` : '<p>No screenshot</p>';

  const rows = (result.steps || []).map((s, i) => `
    <tr><td>${i + 1}</td><td>${esc(s.title)}</td>
    <td class="${s.error ? 'fail' : 'pass'}">${s.error ? 'FAILED' : 'PASSED'}</td>
    <td>${(s.duration / 1000).toFixed(1)} s</td></tr>
    ${s.error ? `<tr><td></td><td colspan="3" class="err">${esc(s.error.message).slice(0, 600)}</td></tr>` : ''}`).join('');

  const pwVersion = require('@playwright/test/package.json').version;
  const browser = await chromium.launch();
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,sans-serif;font-size:11pt;color:#1d2b36;margin:0}
    h1{font-size:20pt;margin:0 0 4px} h2{font-size:13pt;border-bottom:2px solid #1d9bd1;padding-bottom:3px;margin-top:22px}
    table{border-collapse:collapse;width:100%} td,th{border:1px solid #d5dee5;padding:6px 8px;text-align:left;vertical-align:top}
    th{background:#eef5f9} .pass{color:#13783a;font-weight:bold} .fail{color:#b4231b;font-weight:bold}
    .err{color:#b4231b;font-size:9pt} .badge{display:inline-block;padding:4px 12px;border-radius:12px;color:#fff;background:${passed ? '#13783a' : '#b4231b'}}
    pre{background:#f5f7f9;padding:8px;font-size:9pt;white-space:pre-wrap} img{width:100%;border:1px solid #ccc}
  </style></head><body>
    <h1>Test Report – Authorized Partner Signup Automation</h1>
    <p>QA Trainee Task · Vrit Technologies &nbsp; <span class="badge">${passed ? 'PASSED' : 'FAILED'}</span></p>
    <h2>Summary</h2>
    <table>
      <tr><th>Test case</th><td>${esc(spec.title)}</td></tr>
      <tr><th>Objective</th><td>Complete the full multi-step agency signup with zero manual input (OTP read automatically).</td></tr>
      <tr><th>Result</th><td class="${passed ? 'pass' : 'fail'}">${esc(result.status.toUpperCase())}</td></tr>
      <tr><th>Duration</th><td>${(result.duration / 1000).toFixed(1)} s</td></tr>
      <tr><th>Executed</th><td>${esc(new Date(result.startTime).toString())}</td></tr>
    </table>
    <h2>Step results</h2>
    <table><tr><th>#</th><th>Step</th><th>Status</th><th>Time</th></tr>${rows}</table>
    <h2>Environment</h2>
    <table>
      <tr><th>Target</th><td>https://authorized-partner.vercel.app</td></tr>
      <tr><th>OS</th><td>${esc(os.type())} ${esc(os.release())} (${esc(os.arch())})</td></tr>
      <tr><th>Runtime</th><td>Node.js ${esc(process.version)}</td></tr>
      <tr><th>Framework</th><td>Playwright Test ${esc(pwVersion)} (JavaScript)</td></tr>
      <tr><th>Browser</th><td>Chromium ${esc(browser.version())} (Playwright bundled)</td></tr>
      <tr><th>OTP source</th><td>Mail.tm disposable inbox via REST API</td></tr>
    </table>
    <h2>Test data used (synthetic)</h2><pre>${esc(data)}</pre>
    <h2>Final screen</h2>${shotTag}
    <h2>Notes</h2>
    <ul>
      <li>All data is synthetic and generated per run (unique email, phone, agency name).</li>
      <li>Video: ${esc(videoNote)}. Full interactive report: <code>npx playwright show-report</code>.</li>
    </ul>
  </body></html>`;
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({ path: path.join(ROOT, 'test_report.pdf'), format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' } });
  await browser.close();
  console.log('test_report.pdf created');
})().catch((e) => { console.error(e.message); process.exit(1); });
