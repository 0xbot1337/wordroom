export const contrasts=[
  ['sip','ship','/s/','/ʃ/','Для /s/ приблизь язык к верхним зубам. Для /ʃ/ немного отведи его назад и округли губы.'],
  ['seat','sheet','/s/','/ʃ/','Сравни резкий свист /s/ и более низкий шум /ʃ/. Сохраняй одинаковый гласный.'],
  ['record','record','RE·cord','re·CORD','Существительное «запись» начинается с ударного слога. В глаголе «записывать» выдели второй слог.','a record','to record'],
  ['present','present','PRE·sent','pre·SENT','В слове «подарок» сильнее первый слог, в «представлять» — второй.','a present','to present'],
  ['sun','shun','/s/','/ʃ/','Для sun оставь губы нейтральными. Для shun выдвини их вперёд.'],
  ['permit','permit','PER·mit','per·MIT','В существительном «разрешение» выдели первый слог, в глаголе «разрешать» — второй.','a permit','to permit']
];

// A coarse local acoustic cue, never a phonetic grade. Reject ambiguous recordings.
export function cue(frames,stress) {
  const peak=Math.max(0,...frames.map(f=>f.power));
  if(peak<.015)return null;
  if(!stress){
    const onset=frames.filter(f=>f.power>peak*.04).slice(0,8).filter(f=>f.noise>.45);
    if(onset.length<3)return null;
    const high=onset.reduce((s,f)=>s+f.high,0)/onset.length;
    return high>.62?0:high<.38?1:null;
  }
  const groups=[];
  frames.forEach(({power,noise},i)=>{
    if(power<peak*.28||noise>.5)return;
    const last=groups.at(-1);
    if(last && i-last.i<=2){last.i=i;last.energy+=power*power;last.n++;}
    else groups.push({i,energy:power*power,n:1});
  });
  const voiced=groups.filter(g=>g.n>=2);
  if(voiced.length!==2)return null;
  const ratio=voiced[0].energy/voiced[1].energy;
  return ratio>1.4?0:ratio<.71?1:null;
}
export function frame(analyser,sampleRate,bytes,spectrum){
  analyser.getByteTimeDomainData(bytes);
  analyser.getFloatFrequencyData(spectrum);
  let power=0,all=0,noise=0,high=0;
  for(const x of bytes)power+=((x-128)/128)**2;
  for(let i=0;i<spectrum.length;i++){
    const hz=i*sampleRate/analyser.fftSize;
    if(hz<100||hz>11000)continue;
    const p=10**(spectrum[i]/10);
    all+=p;
    if(hz>2000)noise+=p;
    if(hz>5200)high+=p;
  }
  return {power:Math.sqrt(power/bytes.length),noise:noise/(all||1),high:high/(noise||1)};
}
