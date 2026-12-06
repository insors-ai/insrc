/** The parsing half of the pinned editor configuration. No EditorView/DOM is
 * created here; both the pane and its worker use these exact vendor schemas. */
import { Clock, Container, Ctx, type MilkdownPlugin } from '@milkdown/kit/ctx';
import { Editor, config, init, schema, parser, serializer, parserCtx, serializerCtx, schemaCtx, nodesCtx, remarkStringifyOptionsCtx } from '@milkdown/kit/core';
import { schema as commonmarkSchema, remarkAddOrderInListPlugin, remarkInlineLinkPlugin,
  remarkLineBreak, remarkHtmlTransformer, remarkMarker, remarkPreserveEmptyLinePlugin, paragraphSchema } from '@milkdown/kit/preset/commonmark';
import { schema as gfmSchema, remarkGFMPlugin } from '@milkdown/kit/preset/gfm';
import { imageBlockSchema, remarkImageBlockPlugin } from '@milkdown/kit/component/image-block';
import { latex } from '@milkdown/crepe/feature/latex';
import type { Node as ProseNode, Schema } from '@milkdown/kit/prose/model';
import type { ScratchMarkdownCodec } from './scratch-markdown.js';
import { SCRATCH_CODEC_VERSION, type ScratchCodecProof } from './scratch-validation-client.js';

/** Crepe exposes its LaTeX feature registration, but not its schema plugins.
 * Collect its declarative $nodeSchema/$remark groups through that public API.
 * UI configuration, commands, input rules and tooltip plugins are deliberately
 * not executed in a worker. Parity tests cover every node/mark and the corpus. */
class ParsingRegistration extends Editor {
  readonly parsing: MilkdownPlugin[] = [];
  override readonly config = (_configure: Parameters<Editor['config']>[0]): this => this;
  override readonly use = (plugins: MilkdownPlugin | MilkdownPlugin[]): this => {
    if (Array.isArray(plugins) && ('node' in plugins || ('plugin' in plugins && 'options' in plugins))) this.parsing.push(...plugins);
    return this;
  };
}

export async function configureScratchSchema(ctx: Ctx): Promise<void> {
  // Milkdown's text override emits raw trailing spaces, which Markdown parsing
  // drops. Keep the installed default's contextual escaping and canonical
  // references without mutating vendor handlers shared by other contexts.
  ctx.update(remarkStringifyOptionsCtx, options => {
    const handlers = { ...options.handlers };
    delete handlers.text;
    return { ...options, handlers };
  });
  // Preserve only eligible root empty paragraphs. A lone empty document and
  // nested list/table/quote paragraphs keep the vendor's existing behavior.
  ctx.update(paragraphSchema.key, original => context => {
    const spec = original(context);
    return { ...spec, toMarkdown: { ...spec.toMarkdown, runner: (state, node) => {
      const parent = state.top(), previous = parent?.children?.at(-1);
      const meaningful = previous && (previous.type !== 'paragraph' || !!previous.children?.length || !!previous.value);
      if (!node.content.size && parent?.type === 'root' && meaningful) state.addNode('html', undefined, '<br />');
      else spec.toMarkdown.runner(state, node);
    } } };
  });
  // Crepe's default block-image codec replaces alt text with a resize ratio.
  // This shared override preserves standard alt/title semantics in both hosts.
  ctx.update(imageBlockSchema.key, original => context => {
    const spec = original(context);
    return { ...spec, attrs: { ...spec.attrs, alt: { default: '', validate: 'string' } },
      parseMarkdown: { ...spec.parseMarkdown, runner: (state, node, type) => {
        state.addNode(type, { src: node.url as string, alt: (node.alt as string | null) ?? '', caption: (node.title as string | null) ?? '', ratio: 1 });
      } },
      toMarkdown: { ...spec.toMarkdown, runner: (state, node) => {
        state.openNode('paragraph'); state.addNode('image', undefined, undefined, { url: node.attrs['src'], alt: node.attrs['alt'], title: node.attrs['caption'] || null }); state.closeNode();
      } },
    };
  });
  // The public document runner normally omits its final typing paragraph
  // before the paragraph runner can see it. Include that tail only when a
  // preceding nonempty root block makes it eligible for our representation.
  // The stock document is a public $node (not a configurable $nodeSchema).
  // It registers synchronously; finish this config before InitReady/SchemaReady.
  await Promise.resolve();
  ctx.update(nodesCtx, nodes => nodes.map(([name, spec]) => {
    if (name !== 'doc') return [name, spec];
    return [name, { ...spec, toMarkdown: { ...spec.toMarkdown, runner: (state, node) => {
      const last = node.lastChild;
      let meaningful = false;
      if (last?.type.name === 'paragraph' && !last.content.size) {
        for (let i = node.childCount - 2; i >= 0; i--) {
          const previous = node.child(i);
          if (previous.type.name !== 'paragraph' || previous.content.size) { meaningful = true; break; }
        }
      }
      if (meaningful) { state.openNode('root'); state.next(node.content); }
      else spec.toMarkdown.runner(state, node);
    } } }];
  }));
}

/** Markdown cannot encode internal spacing in a one-paragraph item, or
 * inter-item spacing in a one-item list. Never mutate the editor document. */
function scratchComparableAttrs(node: ProseNode): Record<string, unknown> {
  const attrs = { ...node.attrs }, model = node.type.schema;
  if (node.type === model.nodes['heading']) delete attrs['id'];
  const singleParagraph = (item: ProseNode): boolean => item.type === model.nodes['list_item'] &&
    item.childCount === 1 && item.firstChild?.type === model.nodes['paragraph'];
  const list = node.type === model.nodes['bullet_list'] || node.type === model.nodes['ordered_list'];
  if (typeof attrs['spread'] === 'boolean' && (singleParagraph(node) ||
    (list && node.childCount === 1 && singleParagraph(node.firstChild!)))) attrs['spread'] = false;
  return attrs;
}

/** Shared versioned comparison projection. JSON is data, never worker code. */
export function scratchDocumentIntent(document: ProseNode, expectedSchema: Schema): string {
  const value = (node: ProseNode): unknown => {
    if (node.type !== expectedSchema.nodes[node.type.name]) throw new Error('Document belongs to a different configured schema.');
    const attrs = scratchComparableAttrs(node);
    const content: unknown[] = []; node.forEach(child => content.push(value(child)));
    return [node.type.name, attrs, node.text ?? null, node.marks.map(mark => mark.toJSON()), content];
  };
  return JSON.stringify(value(document));
}

async function digestText(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
/** The caller supplies the owning editor/codec schema, not a candidate-derived
 * substitute. Foreign NodeTypes are refused before their names cross a thread. */
export const scratchIntentDigest = async (document: ProseNode, expectedSchema: Schema): Promise<string> => digestText(scratchDocumentIntent(document, expectedSchema));

/** In-process equivalence retains ProseMirror NodeType identity. Names are
 * sufficient only for transport fingerprints bound to a qualified codec. */
function sameScratchDocument(left: ProseNode, right: ProseNode): boolean {
  const pending: [ProseNode, ProseNode][] = [[left, right]];
  while (pending.length) {
    const [a, b] = pending.pop()!;
    if (a.type !== b.type || a.text !== b.text || a.childCount !== b.childCount) return false;
    const aa = scratchComparableAttrs(a), ba = scratchComparableAttrs(b);
    if (JSON.stringify(aa) !== JSON.stringify(ba) || JSON.stringify(a.marks.map(m => m.toJSON())) !== JSON.stringify(b.marks.map(m => m.toJSON()))) return false;
    for (let i = 0; i < a.childCount; i++) pending.push([a.child(i), b.child(i)]);
  }
  return true;
}

/** Qualification hashes come from the actual executing codec, including for
 * refused sources. No document or serialized note is returned to the caller. */
export async function scratchSchemaFingerprint(model: Schema): Promise<string> {
  const shape = (types: Record<string, { spec: object }>): unknown => Object.entries(types).map(([name, type]) => [name, JSON.stringify(type.spec, (_key, value: unknown) => typeof value === 'function' ? undefined : value)]);
  return digestText(JSON.stringify([shape(model.nodes), shape(model.marks)]));
}
/** Journal compatibility includes the configured-codec semantic revision as well
 * as declarative schema flags. Bump SCRATCH_CODEC_VERSION for codec changes. */
export async function scratchJournalCodecFingerprint(model: Schema, codecVersion: 2 | 3 = SCRATCH_CODEC_VERSION): Promise<string> {
  if (codecVersion !== 2 && codecVersion !== 3) throw new Error('Unsupported scratch codec revision.');
  return digestText(`${codecVersion}:${await scratchSchemaFingerprint(model)}`);
}
export async function scratchCodecProof(codec: ScratchMarkdownCodec<ProseNode>, source: string, actualDraft: ProseNode): Promise<ScratchCodecProof> {
  const parsedSource = codec.parse(source), model = parsedSource.type.schema;
  return { schema: await scratchSchemaFingerprint(model),
    sourceIntent: await scratchIntentDigest(parsedSource, model), sourceSerialized: await digestText(codec.serialize(parsedSource)),
    draftIntent: await scratchIntentDigest(actualDraft, model), draftSerialized: await digestText(codec.serialize(actualDraft)) };
}
export interface ScratchConfiguredMarkdownCodec extends ScratchMarkdownCodec<ProseNode> { readonly schema: Schema }

export function scratchConfiguredCodec(ctx: Ctx): ScratchConfiguredMarkdownCodec {
  return { schema: ctx.get(schemaCtx), parse: ctx.get(parserCtx), serialize: ctx.get(serializerCtx),
    equivalent: (left, right) => left.eq(right) || sameScratchDocument(left, right) };
}

export async function createScratchBackgroundCodec(): Promise<ScratchConfiguredMarkdownCodec> {
  const registration = new ParsingRegistration(); latex(registration, {});
  const ctx = new Ctx(new Container(), new Clock());
  const plugins: MilkdownPlugin[] = [schema, parser, serializer, init(Editor.make()), config(configureScratchSchema),
    ...commonmarkSchema, ...gfmSchema, ...remarkAddOrderInListPlugin, ...remarkInlineLinkPlugin,
    ...remarkLineBreak, ...remarkHtmlTransformer, ...remarkMarker, ...remarkPreserveEmptyLinePlugin,
    ...remarkGFMPlugin, ...remarkImageBlockPlugin, ...imageBlockSchema, ...registration.parsing];
  const runners = plugins.map(plugin => plugin(ctx.produce()));
  // These are context timers, not provider calls: parser/schema dependencies
  // must be started together, exactly as Milkdown's Editor.create does.
  await Promise.all(runners.map(run => run()));
  return scratchConfiguredCodec(ctx);
}
