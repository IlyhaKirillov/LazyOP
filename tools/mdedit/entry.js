// Состав lazyop/static/vendor/codemirror.js: CodeMirror 6 и разбор Markdown (Lezer), всё под лицензией MIT.
// Пересобрать: в копии этой папки вне проекта — npm ci, npx esbuild entry.js --bundle --minify --format=iife --global-name=CM --charset=utf8 --outfile=codemirror.js
export { EditorState, EditorSelection } from "@codemirror/state";
export { EditorView, ViewPlugin, Decoration, WidgetType, keymap, placeholder, drawSelection } from "@codemirror/view";
export { history, historyKeymap, defaultKeymap } from "@codemirror/commands";
export { Language, defineLanguageFacet, syntaxTree, ensureSyntaxTree } from "@codemirror/language";
export { parser, GFM } from "@lezer/markdown";
