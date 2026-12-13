# Home (3D smart home app)

One page: `index.html` (built by `python3 build.py` from `src/app.html`, `src/app.js`, `src/devices.js`).
three.js r160 loads from cdn.jsdelivr.net.

- Demo devices: washing machine (Cotton, Quick 15, Wash + Dry; wash, rinse, spin, dry animations; demo runs 1 cycle minute per second), AC, ceiling fan, table lamp, TV, geyser. State is saved in the browser and keeps running across reloads.
- Live: SmartThings personal access token (Settings > link icon). Lists devices, maps by capability (airConditionerMode, washerOperatingState, fanSpeed, switchLevel/colorTemperature, tv, else smart plug), polls status every 8 s, sends switch on/off and the other commands. The token stays in that browser's localStorage.
- Live does not work inside the claude.ai preview (outside connections are blocked there). It needs the page served from its own HTTPS address, for example GitHub Pages. Not yet tested against the real SmartThings API (only against a mock); CORS from a browser is unconfirmed.

Tests: `xvfb-run -a node tools/test.mjs OUT` runs the real app code in jsdom with headless WebGL (needs /tmp/sh/node with three@0.160.0, gl, jsdom, pngjs, @napi-rs/canvas) and clicks through every control. `tools/render.mjs` renders device pictures.
