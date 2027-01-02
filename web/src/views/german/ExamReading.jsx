import { useState } from 'preact/hooks';
import {flush,settings,updateSettings} from '../../lib/store.js';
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
  ['Goethe-Zertifikat · A2', 'Liebe Gäste, wegen der Reparatur der Küche gibt es diese Woche kein warmes Frühstück. Ab sieben Uhr bekommen Sie an der Rezeption ein kostenloses Paket mit Brot, Obst und Saft. Bitte bestellen Sie es am Vorabend bis 20 Uhr. Das Café gegenüber öffnet erst um neun.',[
    ['Warum gibt es kein warmes Frühstück?', 'Die Küche wird repariert.|Das Hotel ist geschlossen.|Es gibt kein Personal.',0,'Wegen der Reparatur — из-за ремонта.'],
    ['Wann muss man das Paket bestellen?', 'Am Morgen um sieben|Am Abend davor bis acht|Am nächsten Tag um neun',1,'Am Vorabend означает накануне вечером. 20 Uhr — восемь вечера.'],
    ['Wo holt man das Paket ab?', 'Im Café|In der Küche|An der Rezeption',2,'Пакет выдают на стойке регистрации.']]],
  ['telc · B2','Ab Mai dürfen Beschäftigte bis zu zwei Tage pro Woche von zu Hause aus arbeiten. Die Teamleitung muss den jeweiligen Tagen vorher zustimmen. Wer einen festen Arbeitsplatz im Büro behalten möchte, teilt dies bis Ende April mit. Alle anderen reservieren künftig einen Schreibtisch über das interne Portal.',[
    ['Was muss im Voraus vereinbart werden?', 'Die Arbeitszeit im Mai|Die konkreten Tage im Homeoffice|Die Zahl der Beschäftigten',1,'Den jeweiligen Tagen zustimmen — согласовать конкретные дни.'],
    ['Wofür gilt die Frist Ende April?', 'Für den Wunsch nach einem festen Platz|Für die erste Reservierung|Für den Wechsel des Teams',0,'Сообщить нужно о желании сохранить постоянное место.'],
    ['Was gilt für die übrigen Beschäftigten?', 'Sie müssen umziehen.|Sie arbeiten nur zu Hause.|Sie buchen einen Tisch online.',2,'Alle anderen reservieren … über das interne Portal.']]],
  ['TestDaF · исследование','Zwei gleich große Seminare erhielten dieselben Übungsaufgaben. In einem Kurs wurden die Lösungen sofort besprochen, im anderen erst nach einer Woche. Beim Abschlusstest schnitt der zweite Kurs besser ab. Da die Kurse jedoch von unterschiedlichen Personen geleitet wurden, ist bei der Interpretation Vorsicht geboten.',[
    ['Was wurde in beiden Kursen gleich gehalten?', 'Die Aufgaben|Die Lehrkraft|Der Zeitpunkt der Rückmeldung',0,'Dieselben Übungsaufgaben — одни и те же задания.'],
    ['Welche Gruppe erzielte das bessere Ergebnis?', 'Die mit sofortiger Rückmeldung|Die kleinere Gruppe|Die mit späterer Besprechung',2,'Der zweite Kurs — группа, обсуждавшая ответы через неделю.'],
    ['Was erschwert den Vergleich?', 'Verschiedene Gruppengrößen|Unterschiedliche Lehrkräfte|Fehlende Abschlussnoten',1,'Нельзя отделить влияние преподавателя от влияния срока проверки.']]],
];

export default function ExamReading(){
  const [index,pick]=useState(0);
  const answers=settings.value.deReadingChecks ?? {};
  const save = next => { updateSettings({deReadingChecks:next}); void flush(); };
  const [,text,tasks]=sets[index];
  const answered=tasks.filter((_,i)=>answers[index+'-'+i]!=null);
  return <section class="panel">
    <h2>Чтение перед экзаменом</h2>
    <p>Авторские мини-тренировки. Ответы сохраняются в профиле. У каждого текста свой результат.</p>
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
