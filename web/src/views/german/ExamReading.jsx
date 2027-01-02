import { useState } from 'preact/hooks';
import { Button } from '../../components/index.js';

const sets = [
  ['Goethe-Zertifikat · A1', 'Hallo Leo, der Bus fährt heute nicht. Ich komme mit dem Fahrrad und bin um halb vier am Bahnhof. Warte bitte am Eingang neben der Bäckerei. Mia', [
    ['Wie kommt Mia?', 'Mit dem Bus|Mit dem Fahrrad|Zu Fuß',1,'Ich komme mit dem Fahrrad — приеду на велосипеде.'],
    ['Wann kommt Mia an?', '15:30|16:30|14:30',0,'Halb vier — половина четвёртого.'],
    ['Wo soll Leo warten?', 'Im Bus|In der Bäckerei|Am Eingang',2,'Am Eingang neben der Bäckerei — у входа рядом с пекарней.']]],
  ['telc · B1','Wegen Bauarbeiten bleibt der Lesesaal bis Freitag geschlossen. Bücher können Sie weiterhin am Automaten vor dem Gebäude zurückgeben. Die Leihfrist verlängert sich automatisch um sieben Tage. Ab Samstag finden die Sprachkurse wieder im ersten Stock statt.',[
    ['Was ist vorübergehend geschlossen?', 'Der Automat|Das ganze Gebäude|Der Lesesaal',2,'В объявлении закрыт именно читальный зал.'],
    ['Wie kann man Bücher zurückgeben?', 'Am Automaten draußen|Nur per Post|Im ersten Stock',0,'Vor dem Gebäude означает перед зданием.'],
    ['Wer muss die Verlängerung beantragen?', 'Alle|Niemand|Nur Kursteilnehmer',1,'Automatisch означает, что заявление не требуется.']]],
  ['TestDaF · чтение','In einer freiwilligen Befragung von 240 Studierenden gaben zwei Drittel an, mit digitalen Karteikarten zu lernen. Diese Gruppe berichtete häufiger von regelmäßigen Wiederholungen. Die Prüfungsnoten wurden jedoch nicht erhoben. Ob die App die Ursache für die häufigeren Wiederholungen war oder ohnehin motivierte Studierende sie bevorzugten, bleibt offen.',[
    ['Wie viele Befragte nutzten digitale Karteikarten?', '120|160|180',1,'Две трети от 240 — это 160.'],
    ['Welche Daten fehlen?', 'Die Zahl der Befragten|Die Lernmethode|Die Prüfungsnoten',2,'Nicht erhoben означает, что оценки не собирали.'],
    ['Was lässt sich aus der Befragung schließen?', 'Die Nutzer berichteten von regelmäßigerem Lernen.|Die App verbesserte die Noten.|Die App war der einzige Grund für den Unterschied.',0,'Опрос показывает связь по самоотчётам. Причина различия пока неизвестна.']]],
];

export default function ExamReading(){
  const [index,pick]=useState(0);
  const [answers,save]=useState({});
  const [,text,tasks]=sets[index];
  const answered=tasks.filter((_,i)=>answers[index+'-'+i]!=null);
  return <section class="panel">
    <h2>Чтение перед экзаменом</h2>
    <p>Авторские мини-тренировки. Результат относится только к этому тексту и сохраняется до выхода из раздела.</p>
    <div class="de-row">{sets.map(([title],i)=><button key={title} aria-pressed={i===index} onClick={()=>pick(i)}>{title}</button>)}</div>
    <p lang="de">{text}</p>
    {tasks.map(([q,options,key,why],i)=>{
      const id=index+'-'+i, choice=answers[id];
      return <section key={id}><h3 lang="de">{q}</h3>
        <div class="de-row">{options.split('|').map((label,j)=>
          <button key={label} lang="de" disabled={choice!=null} aria-pressed={choice===j} onClick={()=>save({...answers,[id]:j})}>{label}</button>)}</div>
        {choice!=null&&<p role="status">{choice===key?'Верно. ':'Ответ — '+options.split('|')[key]+'. '}{why}</p>}
      </section>;
    })}
    {answered.length===tasks.length&&<p>Верно {tasks.filter((q,i)=>answers[index+'-'+i]===q[2]).length} из {tasks.length}</p>}
    <Button variant="secondary" onClick={()=>save(Object.fromEntries(Object.entries(answers).filter(([id])=>!id.startsWith(index+'-'))))}>Начать текст заново</Button>
  </section>;
}
