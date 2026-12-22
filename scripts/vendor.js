// Copia para dentro do app só o que ele usa: detecção de rostos, modelos e a fonte.
const fs = require('node:fs'), path = require('node:path');
const raiz = path.join(__dirname, '..'), para = path.join(raiz, 'src/ui/vendor');
const human = path.join(raiz, 'node_modules/@vladmandic/human');
fs.mkdirSync(path.join(para, 'models'), { recursive: true });
fs.copyFileSync(path.join(human, 'dist/human.esm.js'), path.join(para, 'human.esm.js'));
fs.copyFileSync(path.join(human, 'LICENSE'), path.join(para, 'human.LICENSE'));
for (const m of ['blazeface', 'facemesh', 'iris', 'emotion']) for (const e of ['json', 'bin']) fs.copyFileSync(path.join(human, 'models', `${m}.${e}`), path.join(para, 'models', `${m}.${e}`));
const fonte = path.join(raiz, 'node_modules/@fontsource-variable/archivo');
fs.copyFileSync(path.join(fonte, 'files/archivo-latin-standard-normal.woff2'), path.join(para, 'archivo.woff2'));
fs.copyFileSync(path.join(fonte, 'LICENSE'), path.join(para, 'archivo.LICENSE'));
