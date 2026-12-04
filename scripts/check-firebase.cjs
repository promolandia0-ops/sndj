const fs = require('node:fs');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync('www/firebase-config.js','utf8'), { window }, { timeout: 1000 });
const config = window.SNDJ_FIREBASE;
for (const name of ['apiKey','authDomain','projectId','appId','messagingSenderId']) {
  if (typeof config?.[name] !== 'string' || !config[name].trim() || /COLE_AQUI/i.test(config[name])) {
    throw new Error('Configure o Firebase antes de publicar: ' + name);
  }
}
