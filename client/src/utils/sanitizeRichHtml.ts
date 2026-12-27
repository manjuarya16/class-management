const allowedTags = new Set([
  'a', 'b', 'blockquote', 'br', 'caption', 'code', 'del', 'div', 'em', 'figcaption', 'figure', 'i',
  'h1', 'h2', 'h3', 'h4', 'hr', 'img', 'li', 'mark', 'ol', 'p', 'pre', 's', 'small',
  'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
]);

const blockedTags = new Set([
  'audio', 'button', 'embed', 'form', 'iframe', 'input', 'link', 'math', 'meta', 'object',
  'script', 'style', 'svg', 'video',
]);

const safeStyle = (value: string) => {
  const allowedProperties: Record<string, RegExp> = {
    'font-style': /^(normal|italic|oblique)$/i,
    'font-weight': /^(normal|bold|[1-9]00)$/i,
    'max-height': /^\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%)$/i,
    'max-width': /^\d+(?:\.\d+)?(?:px|rem|em|vw|%)$/i,
    'object-fit': /^(contain|cover|fill|none|scale-down)$/i,
    'text-align': /^(left|center|right|justify)$/i,
    'text-decoration': /^(none|underline|line-through)(?:\s+(?:underline|line-through))*$/i,
  };
  return value.split(';').flatMap(declaration => {
    const separator = declaration.indexOf(':');
    if (separator < 0) return [];
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const styleValue = declaration.slice(separator + 1).trim();
    return allowedProperties[property]?.test(styleValue) ? [`${property}: ${styleValue}`] : [];
  }).join('; ');
};

const safeUrl = (value: string, image: boolean) => {
  const candidate = value.trim();
  if (image && /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(candidate)) return candidate;
  try {
    const url = new URL(candidate, window.location.origin);
    const allowedProtocols = image ? ['http:', 'https:'] : ['http:', 'https:', 'mailto:'];
    return allowedProtocols.includes(url.protocol) ? candidate : null;
  } catch {
    return null;
  }
};

const sanitizeNode = (node: Node, document: Document): Node | null => {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.textContent || '');
  }
  if (!(node instanceof Element)) return null;

  const tagName = node.tagName.toLowerCase();
  if (blockedTags.has(tagName)) return null;
  if (!allowedTags.has(tagName)) {
    const fragment = document.createDocumentFragment();
    Array.from(node.childNodes).forEach(child => {
      const safeChild = sanitizeNode(child, document);
      if (safeChild) fragment.appendChild(safeChild);
    });
    return fragment;
  }

  const cleanElement = document.createElement(tagName);
  Array.from(node.attributes).forEach(attribute => {
    const name = attribute.name.toLowerCase();
    const value = attribute.value;
    if (name === 'class' && /^[\w\s:-]{0,1000}$/.test(value)) {
      cleanElement.setAttribute('class', value);
    } else if (name === 'href' && tagName === 'a') {
      const url = safeUrl(value, false);
      if (url) cleanElement.setAttribute('href', url);
    } else if (name === 'src' && tagName === 'img') {
      const url = safeUrl(value, true);
      if (url) cleanElement.setAttribute('src', url);
    } else if (['alt', 'title'].includes(name)) {
      cleanElement.setAttribute(name, value.slice(0, 500));
    } else if (['colspan', 'rowspan'].includes(name) && /^\d{1,2}$/.test(value)) {
      cleanElement.setAttribute(name, value);
    } else if (name === 'style') {
      const style = safeStyle(value);
      if (style) cleanElement.setAttribute('style', style);
    } else if (name === 'target' && tagName === 'a' && ['_blank', '_self'].includes(value)) {
      cleanElement.setAttribute('target', value);
    } else if (name === 'align' && ['left', 'center', 'right'].includes(value.toLowerCase())) {
      cleanElement.setAttribute('align', value.toLowerCase());
    }
  });
  if (cleanElement.tagName === 'A' && cleanElement.getAttribute('target') === '_blank') {
    cleanElement.setAttribute('rel', 'noopener noreferrer');
  }
  Array.from(node.childNodes).forEach(child => {
    const safeChild = sanitizeNode(child, document);
    if (safeChild) cleanElement.appendChild(safeChild);
  });
  return cleanElement;
};

export const sanitizeRichHtml = (html: string) => {
  if (typeof DOMParser === 'undefined' || typeof window === 'undefined') return '';
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const safeDocument = parsed.implementation.createHTMLDocument('');
  const container = safeDocument.createElement('div');
  Array.from(parsed.body.childNodes).forEach(node => {
    const safeNode = sanitizeNode(node, safeDocument);
    if (safeNode) container.appendChild(safeNode);
  });
  return container.innerHTML;
};
