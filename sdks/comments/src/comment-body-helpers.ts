const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function decodeEntity(entity: string, body: string): string {
  if (body.startsWith('#x') || body.startsWith('#X')) {
    const code = Number.parseInt(body.slice(2), 16)
    return Number.isNaN(code) || code > 0x10ffff ? entity : String.fromCodePoint(code)
  }
  if (body.startsWith('#')) {
    const code = Number.parseInt(body.slice(1), 10)
    return Number.isNaN(code) || code > 0x10ffff ? entity : String.fromCodePoint(code)
  }
  return NAMED_ENTITIES[body] ?? entity
}

function stripInline(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/~([^~]+)~/g, '$1')
    .replace(/\^([^^]+)\^/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '!$1')
    .replace(/\[([^\]]+)\]\(([^)]*)\)/g, '$1')
}

function stripBlockPrefix(line: string): string {
  let rest = line
  const pattern = /^\s*(?:>\s+|-\s+|\d+\.\s+)/
  let match = pattern.exec(rest)
  while (match !== null) {
    rest = rest.slice(match[0].length)
    match = pattern.exec(rest)
  }
  return rest
}

function decodeEntities(text: string): string {
  return text.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z]+);/g, decodeEntity)
}

export function commentBodyPlainText(markdown: string): string {
  const lines = markdown.split('\n')
  const kept: string[] = []
  let inFence = false
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    kept.push(inFence ? line : stripInline(stripBlockPrefix(line)))
  }
  return decodeEntities(kept.join('\n')).trim()
}
