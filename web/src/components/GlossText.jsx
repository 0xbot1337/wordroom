// English text whose words open the hover glossary (spec/v3-plan.md F2).
// Stub: renders the text; F2 makes Latin-script words hoverable/tappable through one shared popover.
//   <GlossText text="I visited London last year." />
//   <GlossText as="p" text={sentence} />
export function GlossText({ text, children, as: Tag = 'span', class: className, ...rest }) {
  return <Tag class={className} data-gloss="" {...rest}>{children ?? text}</Tag>;
}
