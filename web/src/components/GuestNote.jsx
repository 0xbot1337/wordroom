// A guest's progress lives only in this browser and the tutor cannot see it: say so once there is something to lose.
import { useEffect } from 'preact/hooks';
import { X } from 'lucide-preact';
import { detectServer, serverAvailable } from '../lib/api.js';
import { isSignedIn, settings, updateSettings } from '../lib/store.js';
import './guest-note.css';

export function GuestNote() {
  useEffect(() => { if (!isSignedIn.peek()) detectServer(); }, []);
  if (isSignedIn.value || !serverAvailable.value || settings.value.guestNote) return null;
  return (
    <aside class="guest-note" aria-label="Прогресс без аккаунта">
      <p>
        Прогресс сохранён только в этом браузере. <a href="#/account">Создай аккаунт</a>, чтобы не потерять его.
        Тогда и преподаватель увидит твои слова и сможет давать задания.
      </p>
      <button type="button" aria-label="Больше не показывать" onClick={() => updateSettings({ guestNote: true })}><X aria-hidden="true" /></button>
    </aside>
  );
}
