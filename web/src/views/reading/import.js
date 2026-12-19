export function pages(text) {
  if(text.includes('\0')||text.includes('\ufffd')) throw Error('Сохрани файл как текст в UTF-8.');
  const result=[];
  let size=0;
  for(let block of text.split(/\r?\n+/)) {
    block=block.trim();
    while(block) {
      let end=block.length;
      if(end>800) {
        const part=block.slice(0,800);
        end=part.lastIndexOf('. ')+1;
        if(end<300) end=part.lastIndexOf(' ');
        if(end<100) end=800;
      }
      if(end<block.length && /[\uD800-\uDBFF]/.test(block[end-1]))end--;
      if(!result.length || size+end>2200 || result.at(-1).length>=30) {result.push([]);size=0}
      result.at(-1).push(block.slice(0,end));
      size+=end;block=block.slice(end).trimStart();
    }
  }
  if(!result.length) throw Error('Нет текста для чтения.');
  return result;
}
async function docx(bytes) {
  // Stream only the main document and enforce a limit on actual bytes, even with no ZIP sizes.
  const {Unzip,UnzipInflate}=await import('fflate');
  const chunks=[];
  let size=0,complete=false;
  const unzip=new Unzip(entry=>{
    if(entry.name!=='word/document.xml')return;
    entry.ondata=(err,chunk,final)=>{
      if(err)throw err;
      size+=chunk.length;
      if(size>64*1024*1024)throw Error('Слишком большой документ.');
      chunks.push(chunk);complete=final;
    };
    entry.start();
  });
  unzip.register(UnzipInflate);
  for(let i=0;i<bytes.length;i+=1024)unzip.push(bytes.subarray(i,i+1024),i+1024>=bytes.length);
  if(!complete)throw Error('Файл не содержит текста Word.');
  const xml=await new Blob(chunks).text();
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Неподдерживаемый XML.');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.querySelector('parsererror'))throw Error('Повреждён документ.');
  return [...doc.getElementsByTagNameNS('*','p')].map(p=>[...p.getElementsByTagNameNS('*','t')].map(n=>n.textContent).join('')).join('\n');
}
export async function readFile(file) {
  const ext=file.name.toLowerCase().split('.').pop();
  if(ext==='docx'){
    if(file.size>64*1024*1024)throw Error('Для очень большой книги выбери TXT.');
    return docx(new Uint8Array(await file.arrayBuffer()));
  }
  if(!['txt','md','csv','srt','vtt'].includes(ext))throw Error('Выбери TXT, DOCX, Markdown, CSV, SRT или VTT.');
  if(!file.text)throw Error('Нужен текстовый файл.');
  const text=await file.text();
  return ['srt','vtt'].includes(ext)?text.split(/\r?\n/).filter(s=>!/^\d+$|^WEBVTT|-->/.test(s)).join('\n'):text;
}
