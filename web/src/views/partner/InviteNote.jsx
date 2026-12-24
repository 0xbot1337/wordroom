// Shown to a guest who came by a tutor's link.
import { useEffect, useState } from 'preact/hooks';
import { Card } from '../../components/index.js';
import { inviteCode, inviterName } from '../../lib/referral.js';
import './partner.css';

export function InviteNote({ link = false }) {
  const code = inviteCode.value;
  const [name, setName] = useState('');
  useEffect(() => {
    let live = true;
    setName('');
    if (code) inviterName(code).then((n) => { if (live) setName(n); }, () => {});
    return () => { live = false; };
  }, [code]);
  if (!code || !name) return null;
  return (
    <Card padding="l" class="invite-note">
      <p><strong>Тебя приглашает {name}.</strong></p>
      <p>Создай аккаунт, и он привяжется к приглашению. Репетитор видит только общее число приглашённых и покупки без имён.</p>
      {link && <p><a href="#/account">Создать аккаунт</a></p>}
    </Card>
  );
}
