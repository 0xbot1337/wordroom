// The regular application keeps the original presentation and controls.
export const simple = import.meta.env.MODE === 'redesign';

export function Options({ title, group, children, expanded = false, defer = false }) {
  if (!simple) return <>{children}</>;
  if (defer && ![children].flat(3).some(Boolean)) return null;
  return <details class="sd-fold" name={group} open={expanded}>
    <summary>{title}</summary>
    <div class="sd-inset">{children}</div>
  </details>;
}
