// Draws logo/icon.svg and logo/logo.svg as the pictures the iPhone app and the web page need: node logo/build.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const app = 'ios/Assets.xcassets/AppIcon.appiconset/', launch = 'ios/Assets.xcassets/LaunchLogo.imageset/';
// The app icon must be a full square without see-through pixels: iOS rounds the corners itself
const PICTURES = [['icon.svg', 1024, app + 'icon.png'], ['icon.svg', 180, 'img/icon.png'], ...[1, 2, 3].map(k => ['logo.svg', 112 * k, `${launch}logo@${k}x.png`])];
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const [from, size, to] of PICTURES) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${read(from)}`);
    fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
    await p.screenshot({ path: path.join(root, to), omitBackground: from === 'logo.svg' });
  }
  await b.close();
})();
