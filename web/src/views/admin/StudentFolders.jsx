// The student's word folders (community/Folders.jsx) with ticks for the lesson.
import { useEffect, useState } from 'preact/hooks';
import { WORD_FORMS, countLabel } from '../../lib/labels.js';
import { getFolder, getFolders, nameWords } from './StudentData.js';
import { StudentWordList } from './StudentWordList.jsx';

export function StudentFolders({ student, picked, onToggle, fail }) {
  const [folders, setFolders] = useState(null);
  const [open, setOpen] = useState(null);
  const [words, setWords] = useState(null);
  useEffect(() => {
    let live = true;
    getFolders(student.id).then((res) => { if (live) setFolders(res.folders); }, (err) => { if (live) fail(err); });
    return () => { live = false; };
  }, [student.id]);
  useEffect(() => {
    let live = true;
    setWords(null);
    if (open) getFolder(student.id, open).then((res) => nameWords(res.words)).then((list) => { if (live) setWords(list); }, (err) => { if (live) { setOpen(null); fail(err); } });
    return () => { live = false; };
  }, [open]);
  if (!folders) return <p role="status">Загружаем подборки…</p>;
  if (!folders.length) return <p>Ученик пока не создал ни одной подборки.</p>;
  return folders.map((f) => (
    <section key={f.id} class="st-block">
      <button type="button" aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}>
        <strong>{f.name}</strong> <small>{countLabel(f.size, WORD_FORMS)}, {f.course === 'de' ? 'немецкий' : 'английский'}, {f.published ? 'открыта всем' : 'личная'}</small>
      </button>
      {open === f.id && (words
        ? <StudentWordList words={words} picked={picked} onToggle={onToggle} empty="В подборке пока пусто." />
        : <p role="status">Загружаем слова…</p>)}
    </section>
  ));
}
