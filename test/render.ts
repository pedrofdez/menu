// Renders a lit-html template to plain text, so the views can be tested without
// a DOM. Event handlers and nothing-values disappear, which is what we want: the
// assertions are about the copy and the numbers the screens show.

interface LitResult {
  strings: readonly string[];
  values: readonly unknown[];
}

function isResult(value: unknown): value is LitResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as LitResult).values) &&
    Array.isArray((value as LitResult).strings)
  );
}

export function renderToText(value: unknown): string {
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  // lit's `nothing` is a symbol, and String() would print "Symbol(lit-nothing)".
  if (typeof value === 'function' || typeof value === 'symbol') return '';
  if (Array.isArray(value)) return value.map(renderToText).join('');
  if (isResult(value)) {
    let out = '';
    value.strings.forEach((part, i) => {
      out += part;
      if (i < value.values.length) out += renderToText(value.values[i]);
    });
    return out;
  }
  if (typeof value === 'object') return '';
  return String(value);
}

/** The text a person would read: markup and attributes stripped. */
export function visibleText(value: unknown): string {
  return renderToText(value)
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * lit-html builds a nested template in the HTML namespace unless it was tagged
 * with svg``, and SVG children built that way are silently never painted. This
 * walks a template and reports every nested html`` result that sits inside an
 * open <svg> element.
 */
export function svgNestingProblems(value: unknown): string[] {
  const problems: string[] = [];
  let depth = 0;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isResult(node)) return;
    const type = (node as unknown as Record<string, unknown>)['_$litType$'];
    if (depth > 0 && type !== 2) {
      problems.push(`html\`${node.strings[0]?.trim().slice(0, 60)}…\` inside <svg>`);
    }
    node.strings.forEach((part, i) => {
      depth += (part.match(/<svg[\s>]/g) ?? []).length;
      depth -= (part.match(/<\/svg>/g) ?? []).length;
      if (i < node.values.length) walk(node.values[i]);
    });
  };
  walk(value);
  return problems;
}
