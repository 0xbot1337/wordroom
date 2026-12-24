// Choosing an avatar: a built-in picture, the first letter of the name or an own picture, cropped to a square here
// and sent at 256 × 256 (photo.js).
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ImageUp } from 'lucide-preact';
import { Button, Dialog } from '../../components/index.js';
import { AVATARS, Avatar } from '../../components/Avatar.jsx';
import { toastSuccess } from '../../lib/toast.js';
import { cropRect, drawPicture, encodePicture, openPicture } from './photo.js';
import { saveAvatar, uploadAvatar } from './profile-api.js';

const CENTRE = { zoom: 1, x: 0.5, y: 0.5 };
const MAX_ZOOM = 4;
const clamp01 = (n) => Math.min(1, Math.max(0, n));

function Crop({ picture, crop, onChange }) {
  const canvas = useRef(null);
  const grip = useRef(null);
  useEffect(() => { drawPicture(canvas.current, picture, crop); }, [picture, crop]);
  const { size } = cropRect(picture, crop);
  const roomX = picture.width - size;
  const roomY = picture.height - size;
  // Dragging moves the picture under the frame; the sliders do the same from the keyboard.
  const drag = (e) => {
    if (!grip.current) return;
    const scale = size / canvas.current.getBoundingClientRect().width;
    onChange({
      ...crop,
      x: roomX > 0 ? clamp01(crop.x - ((e.clientX - grip.current.x) * scale) / roomX) : crop.x,
      y: roomY > 0 ? clamp01(crop.y - ((e.clientY - grip.current.y) * scale) / roomY) : crop.y,
    });
    grip.current = { x: e.clientX, y: e.clientY };
  };
  const slider = (label, key, min, max, disabled) => (
    <label class="cab-crop__slider">
      <span class="field__label">{label}</span>
      <input type="range" min={min} max={max} step="0.01" value={crop[key]} disabled={disabled}
        onInput={(e) => onChange({ ...crop, [key]: Number(e.currentTarget.value) })} />
    </label>
  );
  return (
    <div class="cab-crop">
      <canvas ref={canvas} class="cab-crop__view" role="img" aria-label="Так будет выглядеть аватар"
        onPointerDown={(e) => { grip.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
        onPointerMove={drag}
        onPointerUp={() => { grip.current = null; }}
        onPointerCancel={() => { grip.current = null; }} />
      <div class="cab-crop__sliders">
        {slider('Масштаб', 'zoom', 1, MAX_ZOOM, false)}
        {slider('По горизонтали', 'x', 0, 1, roomX < 1)}
        {slider('По вертикали', 'y', 0, 1, roomY < 1)}
      </div>
    </div>
  );
}

export function AvatarDialog({ open, onClose, u }) {
  const current = u.avatar ?? null;
  const [choice, setChoice] = useState(current);
  const [picture, setPicture] = useState(null);
  const [crop, setCrop] = useState(CENTRE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef(null);
  useLayoutEffect(() => {
    if (!open) { setPicture(null); return; }
    setChoice(current);
    setError('');
  }, [open]);
  useEffect(() => () => picture?.close(), [picture]);

  const pickFile = async (e) => {
    const chosen = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // the same file can be chosen again
    if (!chosen) return;
    setError('');
    try {
      const opened = await openPicture(chosen);
      setCrop(CENTRE);
      setPicture(opened);
    } catch (ex) {
      setError(ex.message);
    }
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      if (picture) {
        const canvas = document.createElement('canvas');
        drawPicture(canvas, picture, crop);
        await uploadAvatar(await encodePicture(canvas));
      } else if (choice !== current) {
        await saveAvatar(choice);
      }
      if (picture || choice !== current) toastSuccess('Аватар сохранён');
      onClose();
    } catch (ex) {
      setError(ex?.message || 'Не получилось сохранить аватар. Попробуй ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  const hasPhoto = Boolean(current?.startsWith('photo:'));
  const options = [
    ...(hasPhoto ? [{ value: current, label: 'Твоя картинка' }] : []),
    { value: null, label: 'Первая буква имени' },
    ...AVATARS.map((a) => ({ value: `set:${a.id}`, label: a.label })),
  ];
  return (
    <Dialog open={open} onClose={onClose} title="Аватар"
      footer={(
        <>
          <Button variant="secondary" onClick={picture ? () => setPicture(null) : onClose}>{picture ? 'Назад к набору' : 'Отмена'}</Button>
          <Button loading={busy} onClick={save}>Сохранить</Button>
        </>
      )}>
      <div class="stack">
        {picture ? <Crop picture={picture} crop={crop} onChange={setCrop} /> : (
          <fieldset class="cab-picks">
            <legend class="visually-hidden">Выбери аватар</legend>
            {options.map((o) => (
              <label key={o.value ?? 'letter'} class="cab-pick" title={o.label}>
                <input type="radio" name="avatar" checked={choice === o.value} onChange={() => setChoice(o.value)} />
                <Avatar user={u} value={o.value} />
                <span class="visually-hidden">{o.label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <div class="stack stack--s">
          <input ref={file} type="file" accept="image/*" hidden onChange={pickFile} />
          <div class="row"><Button variant="secondary" icon={ImageUp} onClick={() => file.current?.click()}>{picture ? 'Выбрать другую картинку' : 'Загрузить свою картинку'}</Button></div>
          <p class="muted">Картинка обрежется до квадрата и уменьшится. Её видишь только ты и владелец сайта.{hasPhoto && ' Если выбрать рисунок или букву, твоя картинка удалится с сервера.'}</p>
        </div>
        {error && <p class="acc-form-error" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
