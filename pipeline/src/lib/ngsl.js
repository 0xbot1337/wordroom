// NGSL + SFI 31k lemma list (xlsx). Returns Map lemma -> {list: 'NGSL'|'NAWL'|'Sup'|'', sfiRank}.
import yauzl from 'yauzl';

function readZipFiles(path, want) {
  return new Promise((resolve, reject) => {
    const files = {};
    yauzl.open(path, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      zip.readEntry();
      zip.on('entry', (e) => {
        if (!want.includes(e.fileName)) { zip.readEntry(); return; }
        zip.openReadStream(e, (e2, rs) => {
          if (e2) return reject(e2);
          const chunks = [];
          rs.on('data', (c) => chunks.push(c));
          rs.on('end', () => { files[e.fileName] = Buffer.concat(chunks).toString('utf8'); zip.readEntry(); });
        });
      });
      zip.on('end', () => resolve(files));
      zip.on('error', reject);
    });
  });
}

const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export async function loadNgsl(path) {
  const f = await readZipFiles(path, ['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml']);
  const shared = [...(f['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
  const map = new Map();
  let header = null;
  for (const row of (f['xl/worksheets/sheet1.xml'] || '').matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = c[3]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? c[3]?.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1];
      if (v == null) continue;
      cells[c[1]] = /t="s"/.test(c[2]) ? shared[+v] : unxml(v);
    }
    if (!header) { header = cells; continue; }
    const col = (name) => Object.keys(header).find((k) => String(header[k]).toLowerCase().startsWith(name));
    const lemma = cells[col('lemma')];
    if (!lemma) continue;
    const wl = String(cells[col('wordlist')] || '');
    const list = /NGSL/.test(wl) ? 'NGSL' : /NAWL/.test(wl) ? 'NAWL' : /Sup/.test(wl) ? 'Sup' : '';
    map.set(String(lemma).toLowerCase(), { list, sfiRank: +cells[col('wl_sfi_rank')] || null });
  }
  return map;
}
