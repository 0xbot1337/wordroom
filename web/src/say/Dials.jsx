// Reusable dot-matrix display for the plan, timer and lesson controls.
const digit=['01110/10001/10001/10001/10001/10001/01110','001/011/101/001/001/001/001','01110/10001/00001/00010/00100/01000/11111','11110/00001/00001/01110/00001/00001/11110','00010/00110/01010/10010/11111/00010/00010','11111/10000/10000/11110/00001/10001/01110','01110/10000/10000/11110/10001/10001/01110','11111/00001/00010/00010/00100/00100/00100','01110/10001/10001/01110/10001/10001/01110','01110/10001/10001/01111/00001/00001/01110'];
export function Numeral({value}) {
  const str=String(value);
  const letters={
    A:'01110/10001/10001/11111/10001/10001/10001',
    B:'11110/10001/10001/11110/10001/10001/11110',
    C:'01111/10000/10000/10000/10000/10000/01111',
  };
  let x=0;
  const cells=[];
  for (const ch of str) {
    const rows=(digit[ch] || letters[ch] || '0/0/1/0/1/0/0').split('/');
    rows.forEach((row,i)=>[...row].forEach((v,j)=>{if(v==='1') cells.push(<circle cx={x+j+.5} cy={i+.5} r=".33"/>);}));
    x+=rows[0].length+1.3;
  }
  return <svg class="sb-num" role="img" aria-label={str} viewBox={'0 0 '+(x-1.3)+' 7'} style={{aspectRatio:(x-1.3)/7}} fill="currentColor">{cells}</svg>;
}
export function Icon({icon:Glyph,label,href,onClick,extra='',...rest}) {
  const Tag=href?'a':'button';
  return <Tag class={'sb-icon '+extra} href={href} aria-label={label} title={label} onClick={onClick} {...rest}><Glyph aria-hidden="true" size={21} strokeWidth={1.7}/></Tag>;
}
