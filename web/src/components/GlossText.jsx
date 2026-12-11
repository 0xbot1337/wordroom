// English text whose words open the hover glossary (spec/v3-plan.md F2).
//   <GlossText text="I visited London last year." />
//   <GlossText as="p" class="example" text={sentence} focusable />
// The element is a [data-gloss] container: the shell's GlossHost wraps its Latin words into spans on
// the first hover/focus/tap, so a page nobody hovers pays nothing. Plain strings are rendered through
// innerHTML (escaped) so that Preact never diffs text nodes that the host has replaced.
// `focusable`: the container takes a Tab stop; Enter on it walks the words with ← → and opens the popover.
import { escapeHtml } from './gloss-dom.js';

const isPlain = (v) => typeof v === 'string' || typeof v === 'number';

export function GlossText({ text, children, as: Tag = 'span', class: className, focusable = false, ...rest }) {
  const content = children ?? text;
  const extra = focusable ? { tabIndex: 0, 'data-gloss-focus': '', title: 'Enter — посмотреть слова по одному' } : {};
  if (isPlain(content) || content == null) {
    return <Tag class={className} data-gloss="" {...extra} {...rest} dangerouslySetInnerHTML={{ __html: escapeHtml(content ?? '') }} />;
  }
  return <Tag class={className} data-gloss="" {...extra} {...rest}>{content}</Tag>;
}
