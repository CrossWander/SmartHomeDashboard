// For the test only: what the sources give to tr and plural, and the Ukrainian text that goes round them.
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'
import { keyFrom } from './tr'

const CYRILLIC = /[\u0400-\u04ff«»№]/ // and the marks that English writes in its own way
export type Place = string // file:line
export type Found = {
  keys: Map<string, Place>
  plurals: Map<string, Place>
  /** «file:line text»: a text that is said in Ukrainian in every language. Comments are not texts. */
  bare: string[]
  /** «file:line key»: a list keyed by the text it shows. Two texts that are one in another language would lose a row. */
  shownKeys: string[]
}

export function scanSource(file: string, src: string, found: Found): void {
  const vue = file.endsWith('.vue')
  const lineAt = (offset: number) => src.slice(0, offset).split('\n').length
  const bare = (offset: number, text: string) => found.bare.push(`${file}:${lineAt(offset)} ${text.replace(/\s+/g, ' ').trim()}`)
  const keep = (to: Map<string, Place>, key: string, offset: number) => void (to.has(key) || to.set(key, `${file}:${lineAt(offset)}`))

  function code(text: string, base: number) {
    const sf = ts.createSourceFile('x.ts', text, ts.ScriptTarget.Latest, true)
    const at = (n: ts.Node) => base + n.getStart(sf)
    const visit = (n: ts.Node): void => {
      if (ts.isTaggedTemplateExpression(n) && n.tag.getText(sf) === 'tr') {
        const t = n.template
        keep(found.keys, keyFrom(ts.isTemplateExpression(t) ? [t.head.text, ...t.templateSpans.map((s) => s.literal.text)] : [t.text]), at(n))
        if (ts.isTemplateExpression(t)) t.templateSpans.forEach((s) => visit(s.expression))
        return
      }
      if (ts.isCallExpression(n) && n.expression.getText(sf) === 'plural' && ts.isStringLiteralLike(n.arguments[1])) {
        keep(found.plurals, n.arguments[1].text, at(n))
        return visit(n.arguments[0])
      }
      const said = ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || n.kind === ts.SyntaxKind.RegularExpressionLiteral
      if (said && CYRILLIC.test(n.getText(sf))) bare(at(n), n.getText(sf))
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }

  if (!vue) return code(src, 0)
  const { descriptor } = parse(src, { filename: file, ignoreEmpty: false })
  for (const s of [descriptor.script, descriptor.scriptSetup]) if (s) code(s.content, s.loc.start.offset)
  type Node = NonNullable<NonNullable<typeof descriptor.template>['ast']>['children'][number]
  const node = (n: Node): void => {
    if (n.type === 2 && CYRILLIC.test(n.content)) bare(n.loc.start.offset, n.content)
    // In brackets, so that `{ a: 1 }` is an object: the offset is one less.
    if (n.type === 5) code(`(${n.content.loc.source})`, n.content.loc.start.offset - 1)
    if (n.type !== 1) return
    const key = n.props.find((p) => p.type === 7 && p.rawName === ':key')
    const loop = n.props.find((p) => p.type === 7 && p.name === 'for')
    if (key?.type === 7 && key.exp && loop?.type === 7) {
      const by = key.exp.loc.source
      const shows = (m: Node): boolean => (m.type === 5 ? m.content.loc.source.trim() === by : m.type === 1 && m.children.some(shows))
      const index = loop.forParseResult?.key?.loc.source // may be shown
      if (by !== index && shows(n)) found.shownKeys.push(`${file}:${lineAt(n.loc.start.offset)} ${by}`)
    }
    for (const p of n.props) {
      if (p.type === 6 && CYRILLIC.test(p.value?.content ?? '')) bare(p.loc.start.offset, p.value!.content)
      if (p.type === 7 && p.exp) code(`(${p.exp.loc.source})`, p.exp.loc.start.offset - 1)
    }
    n.children.forEach(node)
  }
  descriptor.template?.ast?.children.forEach(node)
}

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,vue}', '!/src/**/*.test.ts', '!/src/i18n/**'], { query: '?raw', import: 'default', eager: true })
/** Every source of the site but this folder: the names of the languages stand there, each in its own. */
export function scan(): Found {
  const found: Found = { keys: new Map(), plurals: new Map(), bare: [], shownKeys: [] }
  for (const [file, src] of Object.entries(SOURCES)) scanSource(file.slice(1), src, found)
  return found
}
