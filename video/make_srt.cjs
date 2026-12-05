// Writes out/RibbitRun_demo.en.srt from the caption cues in timeline.js
const fs = require('fs');
global.document = { getElementById: () => null, querySelectorAll: () => [], fonts: { ready: Promise.resolve() } };
global.window = {};
eval(fs.readFileSync(__dirname + '/timeline.js', 'utf8'));
const ts = (s) => { const ms = Math.round(s * 1000); const h = String(Math.floor(ms / 3600000)).padStart(2, '0'); const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0'); const sec = String(Math.floor(ms / 1000) % 60).padStart(2, '0'); return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, '0')}`; };
fs.writeFileSync(__dirname + '/out/RibbitRun_demo.en.srt', window.CUES.map(([a, b, t], i) => `${i + 1}\n${ts(a)} --> ${ts(b)}\n${t}\n`).join('\n'));
console.log(window.CUES.length, 'cues');
