import "./style.css";
import "./editor.css";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { buildPreviewDocument } from "./blogPreview";
import {
  buildTree,
  formatUpdatedAt,
  getEmptySnapshot,
  type PostRecord,
  type RepositorySnapshot,
  type TreeNode
} from "./postIndex";

type SessionState = {
  projectPath: string;
};

type InsertTargetKind = "root" | "category" | "post";
type EditorMode = "new" | "edit";
type ToolbarTab = "add" | "style" | "view";
type PreviewMode = "split" | "visual";

type ToolAction =
  | "insert-heading"
  | "insert-link"
  | "insert-image"
  | "insert-table"
  | "insert-code"
  | "insert-divider"
  | "insert-task"
  | "insert-block"
  | "insert-details"
  | "insert-columns"
  | "insert-hovercard"
  | "insert-anchor"
  | "insert-xref"
  | "insert-hover-term"
  | "insert-math-inline"
  | "insert-math-block"
  | "insert-span"
  | "insert-mark"
  | "insert-cell"
  | "toggle-bold"
  | "toggle-italic"
  | "toggle-underline"
  | "toggle-strike"
  | "toggle-highlight"
  | "toggle-sup"
  | "toggle-sub"
  | "set-text-color"
  | "set-background-color"
  | "set-font-size"
  | "set-line-height"
  | "set-indent"
  | "set-align-left"
  | "set-align-center"
  | "set-align-right"
  | "set-align-justify"
  | "set-marker-disc"
  | "set-marker-decimal"
  | "set-marker-lower-alpha"
  | "preview-split"
  | "preview-visual"
  | "focus-visual";

type SavePostRequest = {
  projectPath: string;
  title: string;
  description: string;
  body: string;
  category: string;
  parent: string;
  existingSlug: string;
  existingFilePath: string;
  date: string;
  order: number;
};

type PostDocument = {
  title: string;
  description: string;
  body: string;
  date: string;
  slug: string;
  category: string;
  parent: string;
  order: number;
  filePath: string;
};

type EditorState = {
  session: SessionState | null;
  snapshot: RepositorySnapshot;
  loading: boolean;
  saving: boolean;
  error: string;
  saveMessage: string;
  toolbarCollapsed: boolean;
  articlesCollapsed: boolean;
  tocCollapsed: boolean;
  previewCollapsed: boolean;
  articlesWidth: number;
  tocWidth: number;
  previewWidth: number;
  previewMode: PreviewMode;
  toolbarTab: ToolbarTab;
  mode: EditorMode;
  targetKind: InsertTargetKind;
  targetId: string;
  routeSlug: string;
  title: string;
  description: string;
  body: string;
  currentSlug: string;
  currentFilePath: string;
  currentCategory: string;
  currentParent: string;
  currentDate: string;
  currentOrder: number;
};

const STORAGE_KEY = "kewu-cms:session";
const DRAFT_UID = "draft:new";
const STORAGE_ARTICLES_WIDTH_KEY = "kewu-cms:editor-articles-width";
const STORAGE_TOC_WIDTH_KEY = "kewu-cms:editor-toc-width";
const STORAGE_PREVIEW_WIDTH_KEY = "kewu-cms:editor-preview-width";
const STORAGE_ARTICLES_COLLAPSED_KEY = "kewu-cms:editor-articles-collapsed";
const STORAGE_TOC_COLLAPSED_KEY = "kewu-cms:editor-toc-collapsed";
const STORAGE_PREVIEW_COLLAPSED_KEY = "kewu-cms:editor-preview-collapsed";
const STORAGE_PREVIEW_MODE_KEY = "kewu-cms:editor-preview-mode";
const STORAGE_TOOLBAR_TAB_KEY = "kewu-cms:editor-toolbar-tab";
const DEFAULT_ARTICLES_WIDTH = 320;
const DEFAULT_TOC_WIDTH = 260;
const DEFAULT_PREVIEW_WIDTH = 460;
const MIN_ARTICLES_WIDTH = 180;
const MIN_TOC_WIDTH = 180;
const MIN_PREVIEW_WIDTH = 280;
const params = new URLSearchParams(window.location.search);
const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("App root not found.");
}

const state: EditorState = {
  session: readSession(),
  snapshot: getEmptySnapshot(),
  loading: false,
  saving: false,
  error: "",
  saveMessage: "",
  toolbarCollapsed: false,
  articlesCollapsed: readBool(STORAGE_ARTICLES_COLLAPSED_KEY, false),
  tocCollapsed: readBool(STORAGE_TOC_COLLAPSED_KEY, false),
  previewCollapsed: readBool(STORAGE_PREVIEW_COLLAPSED_KEY, false),
  articlesWidth: readNumber(STORAGE_ARTICLES_WIDTH_KEY, DEFAULT_ARTICLES_WIDTH),
  tocWidth: readNumber(STORAGE_TOC_WIDTH_KEY, DEFAULT_TOC_WIDTH),
  previewWidth: readNumber(STORAGE_PREVIEW_WIDTH_KEY, DEFAULT_PREVIEW_WIDTH),
  previewMode: readPreviewMode(STORAGE_PREVIEW_MODE_KEY),
  toolbarTab: readToolbarTab(STORAGE_TOOLBAR_TAB_KEY),
  mode: parseMode(params.get("mode")),
  targetKind: parseTargetKind(params.get("targetKind")),
  targetId: params.get("targetId") || "",
  routeSlug: params.get("slug") || "",
  title: "",
  description: "",
  body: "",
  currentSlug: "",
  currentFilePath: "",
  currentCategory: "",
  currentParent: "",
  currentDate: new Date().toISOString().slice(0, 10),
  currentOrder: 999
};

function readSession(): SessionState | null {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as SessionState;
    return parsed.projectPath ? parsed : null;
  } catch (_error) {
    return null;
  }
}

function parseMode(value: string | null): EditorMode {
  return value === "edit" ? "edit" : "new";
}

function parseTargetKind(value: string | null): InsertTargetKind {
  if (value === "category" || value === "post") {
    return value;
  }
  return "root";
}

function readNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) {
      return fallback;
    }
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) ? value : fallback;
  } catch (_error) {
    return fallback;
  }
}

function readBool(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) {
      return fallback;
    }
    return raw === "1";
  } catch (_error) {
    return fallback;
  }
}

function normalizePreviewMode(value: string | null): PreviewMode {
  return value === "visual" ? "visual" : "split";
}

function normalizeToolbarTab(value: string | null): ToolbarTab {
  if (value === "add" || value === "style" || value === "view") {
    return value;
  }
  return "add";
}

function readPreviewMode(key: string): PreviewMode {
  try {
    return normalizePreviewMode(window.localStorage.getItem(key));
  } catch (_error) {
    return "split";
  }
}

function readToolbarTab(key: string): ToolbarTab {
  try {
    return normalizeToolbarTab(window.localStorage.getItem(key));
  } catch (_error) {
    return "add";
  }
}

function writeValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch (_error) {
    // ignore
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampArticlesWidth(value: number): number {
  return clamp(value, MIN_ARTICLES_WIDTH, Math.max(MIN_ARTICLES_WIDTH + 40, Math.floor(window.innerWidth * 0.32)));
}

function clampTocWidth(value: number): number {
  return clamp(value, MIN_TOC_WIDTH, Math.max(MIN_TOC_WIDTH + 40, Math.floor(window.innerWidth * 0.28)));
}

function clampPreviewWidth(value: number): number {
  return clamp(value, MIN_PREVIEW_WIDTH, Math.max(MIN_PREVIEW_WIDTH + 40, Math.floor(window.innerWidth * 0.42)));
}

function persistLayoutState(): void {
  writeValue(STORAGE_ARTICLES_WIDTH_KEY, String(state.articlesWidth));
  writeValue(STORAGE_TOC_WIDTH_KEY, String(state.tocWidth));
  writeValue(STORAGE_PREVIEW_WIDTH_KEY, String(state.previewWidth));
  writeValue(STORAGE_ARTICLES_COLLAPSED_KEY, state.articlesCollapsed ? "1" : "0");
  writeValue(STORAGE_TOC_COLLAPSED_KEY, state.tocCollapsed ? "1" : "0");
  writeValue(STORAGE_PREVIEW_COLLAPSED_KEY, state.previewCollapsed ? "1" : "0");
  writeValue(STORAGE_PREVIEW_MODE_KEY, state.previewMode);
  writeValue(STORAGE_TOOLBAR_TAB_KEY, state.toolbarTab);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function loadRepositorySnapshot(projectPath: string): Promise<RepositorySnapshot> {
  if (!isTauri()) {
    return getEmptySnapshot();
  }

  return invoke<RepositorySnapshot>("load_repository_snapshot", { projectPath });
}

async function loadPostDocument(filePath: string): Promise<PostDocument> {
  return invoke<PostDocument>("load_post_document", { filePath });
}

function buildPostEditorUrl(slug: string): string {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set("mode", "edit");
  url.searchParams.set("slug", slug);
  return url.toString();
}

function syncEditorUrl(slug: string): void {
  window.history.replaceState({}, "", buildPostEditorUrl(slug));
}

function createDraftNode(): TreeNode {
  return {
    uid: DRAFT_UID,
    id: DRAFT_UID,
    kind: "post",
    title: state.title.trim() || "未命名文章",
    description: state.description.trim(),
    date: state.currentDate,
    slug: "",
    category: state.currentCategory,
    parent: state.currentParent,
    order: state.currentOrder,
    fileName: "",
    filePath: "",
    updatedAtMs: 0,
    children: []
  };
}

function cloneTreeNode(node: TreeNode): TreeNode {
  return {
    ...node,
    children: node.children.map(cloneTreeNode)
  };
}

function getCurrentHighlightUid(): string {
  return state.currentSlug ? `post:${state.currentSlug}` : DRAFT_UID;
}

function insertDraftNode(nodes: TreeNode[], draftNode: TreeNode): TreeNode[] {
  if (state.currentSlug) {
    return nodes;
  }

  if (state.targetKind === "root") {
    return [draftNode, ...nodes];
  }

  const nextNodes = nodes.map(cloneTreeNode);
  const queue: TreeNode[] = [...nextNodes];

  while (queue.length > 0) {
    const node = queue.shift();
    if (!node) {
      continue;
    }

    if (state.targetKind === "category" && node.kind === "category" && node.id === state.targetId) {
      node.children.unshift(draftNode);
      return nextNodes;
    }

    if (state.targetKind === "post" && node.kind === "post" && node.id === state.targetId) {
      node.children.unshift(draftNode);
      return nextNodes;
    }

    queue.push(...node.children);
  }

  nextNodes.unshift(draftNode);
  return nextNodes;
}

function getTreeNodeTitleMarkup(node: TreeNode): string {
  if (node.kind !== "post" || !node.slug) {
    return `<span class="content-tree-label">${escapeHtml(node.title)}</span>`;
  }

  return `
    <button class="content-tree-open" type="button" data-switch-post-slug="${escapeHtml(node.slug)}">
      <span class="content-tree-label">${escapeHtml(node.title)}</span>
    </button>
  `;
}

function renderArticleTreeNodes(nodes: TreeNode[]): string {
  if (nodes.length === 0) {
    return `<p class="empty-state">当前没有文章。</p>`;
  }

  const currentUid = getCurrentHighlightUid();

  return `
    <ol class="content-tree-list">
      ${nodes
        .map(function (node) {
          const hasChildren = node.children.length > 0;
          const description = node.description ? `<p class="content-tree-description">${escapeHtml(node.description)}</p>` : "";
          const meta = node.updatedAtMs ? `<p class="content-tree-meta">${escapeHtml(formatUpdatedAt(node.updatedAtMs))}</p>` : "";
          const currentClass = node.uid === currentUid ? " is-current" : "";

          return `
            <li class="content-tree-item content-tree-item-${node.kind}${hasChildren ? " has-children" : ""}${currentClass}">
              ${hasChildren
                ? '<button class="content-tree-toggle" type="button" aria-expanded="true" aria-label="收起子节点"></button>'
                : '<span class="content-tree-toggle-placeholder" aria-hidden="true"></span>'}
              <div class="content-tree-entry">
                <div class="content-tree-title-row content-tree-title-row-${node.kind}">
                  ${getTreeNodeTitleMarkup(node)}
                </div>
                ${description}
                ${meta}
              </div>
              ${hasChildren ? renderArticleTreeNodes(node.children) : ""}
            </li>
          `;
        })
        .join("")}
    </ol>
  `;
}

function getArticleTreeMarkup(): string {
  const baseTree = buildTree(state.snapshot, "title", "asc");
  const withDraft = insertDraftNode(baseTree, createDraftNode());
  return renderArticleTreeNodes(withDraft);
}

type TocItem = {
  level: number;
  title: string;
  depth: number;
  children: TocItem[];
};

function parseTocItems(body: string): TocItem[] {
  const lines = body.split(/\r?\n/);
  const flatItems: TocItem[] = [];

  for (const line of lines) {
    const match = /^(#{1,4})\s+(.+?)\s*$/.exec(line);
    if (!match) {
      continue;
    }

    const level = match[1].length;

    flatItems.push({
      level,
      title: match[2].trim(),
      depth: level,
      children: []
    });
  }

  const roots: TocItem[] = [];
  const stack: TocItem[] = [];

  for (const item of flatItems) {
    while (stack.length > 0 && item.level <= stack[stack.length - 1].level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(item);
    } else {
      stack[stack.length - 1].children.push(item);
    }

    stack.push(item);
  }

  return roots;
}

function getTocMarkup(): string {
  const items = parseTocItems(state.body);
  if (items.length === 0) {
    return `<p class="empty-state">正文中暂无目录标题。</p>`;
  }

  function renderItems(nodes: TocItem[]): string {
    return `
      <ol class="editor-toc-list">
        ${nodes
          .map(function (item) {
            const hasChildren = item.children.length > 0;
            return `
              <li class="editor-toc-item editor-toc-level-${item.level} editor-toc-depth-${item.depth}${hasChildren ? " has-children" : ""}">
                <div class="editor-toc-item-row">
                  ${hasChildren
                    ? '<button class="editor-toc-toggle-btn" type="button" aria-expanded="true" aria-label="收起子标题"></button>'
                    : '<span class="editor-toc-toggle-btn" aria-hidden="true"></span>'}
                  <span class="editor-toc-link">${escapeHtml(item.title)}</span>
                </div>
                ${hasChildren ? renderItems(item.children) : ""}
              </li>
            `;
          })
          .join("")}
      </ol>
    `;
  }

  return renderItems(items);
}

function getEditorGridTemplate(): string {
  state.articlesWidth = clampArticlesWidth(state.articlesWidth);
  state.tocWidth = clampTocWidth(state.tocWidth);
  state.previewWidth = clampPreviewWidth(state.previewWidth);

  const articleWidth = state.articlesCollapsed ? "0" : `${state.articlesWidth}px`;
  const tocWidth = state.tocCollapsed ? "0" : `${state.tocWidth}px`;
  const previewWidth = state.previewMode === "visual" || state.previewCollapsed ? "0" : `${state.previewWidth}px`;
  return `${articleWidth} 14px ${tocWidth} 14px minmax(0, 1fr) 14px ${previewWidth}`;
}

function applyLayoutToDom(): void {
  const layoutEl = app.querySelector<HTMLElement>(".editor-layout");
  if (!layoutEl) {
    return;
  }

  layoutEl.classList.toggle("is-articles-collapsed", state.articlesCollapsed);
  layoutEl.classList.toggle("is-toc-collapsed", state.tocCollapsed);
  layoutEl.classList.toggle("is-preview-collapsed", state.previewCollapsed);
  layoutEl.classList.toggle("is-visual-mode", state.previewMode === "visual");
  layoutEl.style.setProperty("--editor-grid-template", getEditorGridTemplate());

  const articlesButton = app.querySelector<HTMLButtonElement>("[data-action='toggle-articles']");
  if (articlesButton) {
    articlesButton.textContent = state.articlesCollapsed ? ">" : "<";
    articlesButton.setAttribute("aria-expanded", String(!state.articlesCollapsed));
  }

  const tocButton = app.querySelector<HTMLButtonElement>("[data-action='toggle-toc']");
  if (tocButton) {
    tocButton.textContent = state.tocCollapsed ? ">" : "<";
    tocButton.setAttribute("aria-expanded", String(!state.tocCollapsed));
  }

  const previewButton = app.querySelector<HTMLButtonElement>("[data-action='toggle-preview']");
  if (previewButton) {
    previewButton.textContent = state.previewCollapsed || state.previewMode === "visual" ? "<" : ">";
    previewButton.setAttribute("aria-expanded", String(!state.previewCollapsed && state.previewMode !== "visual"));
    previewButton.disabled = state.previewMode === "visual";
  }
}

function renderToolbar(): string {
  return `
    <header class="editor-toolbar${state.toolbarCollapsed ? " is-collapsed" : ""}">
      <div class="editor-toolbar-inner">
        <div class="editor-toolbar-actions">
          <button class="editor-toolbar-button editor-toolbar-button-primary" type="button" data-action="save-post">
            ${state.saving ? "保存中..." : "保存"}
          </button>
          ${state.saveMessage ? `<span class="editor-toolbar-status">${escapeHtml(state.saveMessage)}</span>` : ""}
        </div>
      </div>
      <button class="editor-toolbar-toggle" type="button" data-action="toggle-toolbar" aria-expanded="${String(!state.toolbarCollapsed)}">
        ${state.toolbarCollapsed ? "展开" : "收起"}
      </button>
    </header>
  `;
}

type ToolbarButton = {
  action: ToolAction;
  label: string;
  icon: string;
};

const TOOLBAR_TABS: Array<{ id: ToolbarTab; label: string; icon: string }> = [
  { id: "add", label: "添加", icon: "plus" },
  { id: "style", label: "属性", icon: "sliders" },
  { id: "view", label: "视图", icon: "eye" }
];

const TOOLBAR_BUTTONS_BY_TAB: Record<ToolbarTab, ToolbarButton[]> = {
  add: [
    { action: "insert-heading", label: "标题", icon: "heading" },
    { action: "insert-link", label: "超链接", icon: "link" },
    { action: "insert-image", label: "图片", icon: "image" },
    { action: "insert-table", label: "表格", icon: "table" },
    { action: "insert-code", label: "代码块", icon: "code" },
    { action: "insert-divider", label: "分割线", icon: "divider" },
    { action: "insert-task", label: "复选列表", icon: "checklist" },
    { action: "insert-block", label: "样式块", icon: "block" },
    { action: "insert-details", label: "折叠块", icon: "details" },
    { action: "insert-columns", label: "分栏", icon: "columns" },
    { action: "insert-hovercard", label: "悬浮解释块", icon: "hovercard" },
    { action: "insert-anchor", label: "锚点", icon: "anchor" },
    { action: "insert-xref", label: "文内引用", icon: "xref" },
    { action: "insert-hover-term", label: "被解释字", icon: "hoverterm" },
    { action: "insert-math-inline", label: "行内公式", icon: "math" },
    { action: "insert-math-block", label: "块级公式", icon: "mathblock" },
    { action: "insert-span", label: "行内样式", icon: "span" },
    { action: "insert-mark", label: "荧光笔", icon: "highlight" },
    { action: "insert-cell", label: "单元格填色", icon: "cell" }
  ],
  style: [
    { action: "toggle-bold", label: "加粗", icon: "bold" },
    { action: "toggle-italic", label: "斜体", icon: "italic" },
    { action: "toggle-underline", label: "下划线", icon: "underline" },
    { action: "toggle-strike", label: "删除线", icon: "strike" },
    { action: "toggle-highlight", label: "高亮", icon: "highlight" },
    { action: "toggle-sup", label: "上标", icon: "sup" },
    { action: "toggle-sub", label: "下标", icon: "sub" },
    { action: "set-text-color", label: "文字颜色", icon: "textcolor" },
    { action: "set-background-color", label: "背景颜色", icon: "bgcolor" },
    { action: "set-font-size", label: "字号", icon: "fontsize" },
    { action: "set-line-height", label: "行高", icon: "lineheight" },
    { action: "set-indent", label: "首行缩进", icon: "indent" },
    { action: "set-align-left", label: "左对齐", icon: "alignleft" },
    { action: "set-align-center", label: "居中", icon: "aligncenter" },
    { action: "set-align-right", label: "右对齐", icon: "alignright" },
    { action: "set-align-justify", label: "两端对齐", icon: "alignjustify" },
    { action: "set-marker-disc", label: "无序标记", icon: "listdisc" },
    { action: "set-marker-decimal", label: "有序标记", icon: "listdecimal" },
    { action: "set-marker-lower-alpha", label: "字母标记", icon: "listalpha" }
  ],
  view: [
    { action: "preview-split", label: "拆分预览", icon: "splitscreen" },
    { action: "preview-visual", label: "可视化编辑", icon: "visual" },
    { action: "focus-visual", label: "聚焦可视区", icon: "cursor" }
  ]
};

function getIconMarkup(icon: string): string {
  const attrs = 'viewBox="0 0 24 24" aria-hidden="true" focusable="false"';
  if (icon === "plus") return `<svg ${attrs}><path d="M12 5v14M5 12h14"/></svg>`;
  if (icon === "sliders") return `<svg ${attrs}><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="17" r="2"/></svg>`;
  if (icon === "eye") return `<svg ${attrs}><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3.2"/></svg>`;
  if (icon === "heading") return `<svg ${attrs}><path d="M5 6v12M12 6v12M5 12h7M16 6h3M16 12h3M16 18h3"/></svg>`;
  if (icon === "link") return `<svg ${attrs}><path d="M10 14 8 16a4 4 0 1 1-6-6l2-2a4 4 0 0 1 6 0M14 10l2-2a4 4 0 1 1 6 6l-2 2a4 4 0 0 1-6 0M9 15l6-6"/></svg>`;
  if (icon === "image") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4-4 3 3 3-3 4 4"/></svg>`;
  if (icon === "table") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="1.8"/><path d="M3 10h18M3 14h18M9 5v14M15 5v14"/></svg>`;
  if (icon === "code") return `<svg ${attrs}><path d="m9 7-5 5 5 5M15 7l5 5-5 5M13 5l-2 14"/></svg>`;
  if (icon === "divider") return `<svg ${attrs}><path d="M3 12h18M3 8h5M16 8h5M3 16h5M16 16h5"/></svg>`;
  if (icon === "checklist") return `<svg ${attrs}><path d="M4 7h2v2H4zM4 11h2v2H4zM4 15h2v2H4zM9 8h11M9 12h11M9 16h11"/></svg>`;
  if (icon === "block") return `<svg ${attrs}><rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 10h8M8 14h6"/></svg>`;
  if (icon === "details") return `<svg ${attrs}><rect x="4" y="5" width="16" height="14" rx="2"/><path d="m9 10 3 3 3-3"/></svg>`;
  if (icon === "columns") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 5v14M14 5v14"/></svg>`;
  if (icon === "hovercard") return `<svg ${attrs}><rect x="4" y="6" width="12" height="10" rx="2"/><path d="M16 10h4M18 8v4"/><circle cx="9" cy="11" r="1.2"/></svg>`;
  if (icon === "anchor") return `<svg ${attrs}><path d="M12 3v18M8 7h8M9 14a3 3 0 0 1-6 0c0-2 1.8-3 3-3h1M15 11h1c1.2 0 3 1 3 3a3 3 0 0 1-6 0"/></svg>`;
  if (icon === "xref") return `<svg ${attrs}><path d="M5 7h7v7M12 7 5 14M14 10h5v7h-7v-5"/></svg>`;
  if (icon === "hoverterm") return `<svg ${attrs}><path d="M5 7h8M5 11h10M5 15h6"/><circle cx="18" cy="8" r="2.5"/><path d="M18 12v4"/></svg>`;
  if (icon === "math") return `<svg ${attrs}><path d="M4 7h4l4 10h4M5 17h6M14 7h6M16 7l4 10"/></svg>`;
  if (icon === "mathblock") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h4M9 9v6M13 9h4M15 9v6"/></svg>`;
  if (icon === "span") return `<svg ${attrs}><path d="M4 8h16M4 16h16M8 8v8M16 8v8"/></svg>`;
  if (icon === "highlight") return `<svg ${attrs}><path d="m5 14 5 5 9-9-5-5-9 9Z"/><path d="M3 21h8"/></svg>`;
  if (icon === "cell") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="1.8"/><path d="M3 10h18M9 5v14"/><rect x="10" y="11" width="10" height="7"/></svg>`;
  if (icon === "bold") return `<svg ${attrs}><path d="M8 5h5a3 3 0 0 1 0 6H8zm0 6h6a3 3 0 0 1 0 6H8z"/></svg>`;
  if (icon === "italic") return `<svg ${attrs}><path d="M10 5h8M6 19h8M14 5 10 19"/></svg>`;
  if (icon === "underline") return `<svg ${attrs}><path d="M8 5v6a4 4 0 0 0 8 0V5M5 19h14"/></svg>`;
  if (icon === "strike") return `<svg ${attrs}><path d="M5 12h14M8 7c1-1 2-2 4-2 2.5 0 4 1.2 4 3s-1.2 2.6-4 3c-2.8.5-4 1.3-4 3 0 1.6 1.6 3 4 3 2 0 3.3-.8 4.2-1.8"/></svg>`;
  if (icon === "sup") return `<svg ${attrs}><path d="M4 18h8M5 8l6 10M11 8 5 18M14 7h6M17 7v6"/></svg>`;
  if (icon === "sub") return `<svg ${attrs}><path d="M4 6h8M5 6l6 10M11 6 5 16M14 17h6M17 17v-6"/></svg>`;
  if (icon === "textcolor") return `<svg ${attrs}><path d="M6 18h12M12 6l4 10M12 6 8 16"/></svg>`;
  if (icon === "bgcolor") return `<svg ${attrs}><rect x="4" y="5" width="16" height="10" rx="2"/><path d="M4 18h16"/></svg>`;
  if (icon === "fontsize") return `<svg ${attrs}><path d="M4 18h6M7 18V6M14 18h6M17 18V9"/></svg>`;
  if (icon === "lineheight") return `<svg ${attrs}><path d="M8 6v12M5 9l3-3 3 3M5 15l3 3 3-3M13 8h6M13 12h6M13 16h6"/></svg>`;
  if (icon === "indent") return `<svg ${attrs}><path d="M9 7h11M9 12h8M9 17h11M4 12h4M6 10l2 2-2 2"/></svg>`;
  if (icon === "alignleft") return `<svg ${attrs}><path d="M4 7h12M4 11h8M4 15h12M4 19h8"/></svg>`;
  if (icon === "aligncenter") return `<svg ${attrs}><path d="M6 7h12M8 11h8M6 15h12M8 19h8"/></svg>`;
  if (icon === "alignright") return `<svg ${attrs}><path d="M8 7h12M12 11h8M8 15h12M12 19h8"/></svg>`;
  if (icon === "alignjustify") return `<svg ${attrs}><path d="M4 7h16M4 11h16M4 15h16M4 19h16"/></svg>`;
  if (icon === "listdisc") return `<svg ${attrs}><circle cx="6" cy="8" r="1.5"/><circle cx="6" cy="12" r="1.5"/><circle cx="6" cy="16" r="1.5"/><path d="M10 8h10M10 12h10M10 16h10"/></svg>`;
  if (icon === "listdecimal") return `<svg ${attrs}><path d="M4.5 8h2M4.5 12h2M4.5 16h2M10 8h10M10 12h10M10 16h10"/></svg>`;
  if (icon === "listalpha") return `<svg ${attrs}><path d="M4 9h4M6 9V7M6 9v2M4 15h4M6 15v2M10 8h10M10 12h10M10 16h10"/></svg>`;
  if (icon === "splitscreen") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/></svg>`;
  if (icon === "visual") return `<svg ${attrs}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h10M7 13h7M7 17h5"/></svg>`;
  if (icon === "cursor") return `<svg ${attrs}><path d="M6 4v16l4-4 3 5 2-1-3-5h6z"/></svg>`;
  return `<svg ${attrs}><circle cx="12" cy="12" r="8"/></svg>`;
}

function isToolButtonActive(action: ToolAction): boolean {
  if (action === "preview-split") {
    return state.previewMode === "split";
  }
  if (action === "preview-visual") {
    return state.previewMode === "visual";
  }
  return false;
}

function renderToolbarV2(): string {
  const currentButtons = TOOLBAR_BUTTONS_BY_TAB[state.toolbarTab];
  return `
    <header class="editor-toolbar${state.toolbarCollapsed ? " is-collapsed" : ""}">
      <div class="editor-toolbar-inner">
        <div class="editor-toolbar-actions">
          <button class="editor-toolbar-button editor-toolbar-button-primary" type="button" data-action="save-post">
            ${state.saving ? "保存中..." : "保存"}
          </button>
          ${state.saveMessage ? `<span class="editor-toolbar-status">${escapeHtml(state.saveMessage)}</span>` : ""}
        </div>
        <div class="editor-tool-tabs" role="tablist" aria-label="工具页签">
          ${TOOLBAR_TABS.map(function (tab) {
            const activeClass = tab.id === state.toolbarTab ? " is-active" : "";
            return `
              <button class="editor-tool-tab${activeClass}" type="button" role="tab" aria-selected="${String(tab.id === state.toolbarTab)}" data-action="set-toolbar-tab" data-toolbar-tab="${tab.id}" title="${tab.label}">
                <span class="editor-tool-icon">${getIconMarkup(tab.icon)}</span>
                <span class="editor-tool-tab-text">${tab.label}</span>
              </button>
            `;
          }).join("")}
        </div>
        <div class="editor-tool-buttons">
          ${currentButtons
            .map(function (button) {
              const activeClass = isToolButtonActive(button.action) ? " is-active" : "";
              return `
                <button class="editor-tool-button${activeClass}" type="button" data-action="toolbar-tool" data-tool-action="${button.action}" title="${button.label}" aria-label="${button.label}">
                  <span class="editor-tool-icon">${getIconMarkup(button.icon)}</span>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>
      <button class="editor-toolbar-toggle" type="button" data-action="toggle-toolbar" aria-expanded="${String(!state.toolbarCollapsed)}">
        ${state.toolbarCollapsed ? "展开" : "收起"}
      </button>
    </header>
  `;
}

function render(): void {
  if (!state.session) {
    app.innerHTML = `
      <div class="editor-shell">
        <section class="content-panel content-panel-empty">
          <h1 class="page-title">未找到已登录的文章仓库</h1>
        </section>
      </div>
    `;
    return;
  }

  if (state.loading) {
    app.innerHTML = `
      <div class="editor-shell">
        ${renderToolbarV2()}
        <section class="content-panel">
          <p class="empty-state">正在加载文章内容...</p>
        </section>
      </div>
    `;
    bindToolbar();
    return;
  }

  if (state.error) {
    app.innerHTML = `
      <div class="editor-shell">
        ${renderToolbarV2()}
        <section class="content-panel">
          <p class="error-state">${escapeHtml(state.error)}</p>
        </section>
      </div>
    `;
    bindToolbar();
    return;
  }

  const layoutClasses = [
    "editor-layout",
    state.articlesCollapsed ? "is-articles-collapsed" : "",
    state.tocCollapsed ? "is-toc-collapsed" : "",
    state.previewCollapsed ? "is-preview-collapsed" : "",
    state.previewMode === "visual" ? "is-visual-mode" : ""
  ]
    .filter(Boolean)
    .join(" ");

  app.innerHTML = `
    <div class="editor-shell">
      ${renderToolbarV2()}
      <main class="${layoutClasses}" style="--editor-grid-template:${getEditorGridTemplate()}">
        <aside class="editor-pane editor-pane-tree">
          <div class="editor-pane-header">
            <span class="editor-pane-title">文章列表</span>
          </div>
          <div class="editor-pane-body editor-tree-host">
            ${getArticleTreeMarkup()}
          </div>
        </aside>
        <div class="editor-splitter editor-splitter-tree" role="separator" aria-orientation="vertical">
          <button class="editor-splitter-toggle" type="button" data-action="toggle-articles" aria-expanded="${String(!state.articlesCollapsed)}">
            ${state.articlesCollapsed ? ">" : "<"}
          </button>
        </div>
        <aside class="editor-pane editor-pane-toc">
          <div class="editor-pane-header">
            <span class="editor-pane-title">目录</span>
          </div>
          <div class="editor-pane-body editor-toc-host">
            ${getTocMarkup()}
          </div>
        </aside>
        <div class="editor-splitter editor-splitter-toc" role="separator" aria-orientation="vertical">
          <button class="editor-splitter-toggle" type="button" data-action="toggle-toc" aria-expanded="${String(!state.tocCollapsed)}">
            ${state.tocCollapsed ? ">" : "<"}
          </button>
        </div>
        <section class="editor-pane editor-pane-content">
          <div class="editor-fields">
            <label class="editor-field">
              <span class="editor-field-label">标题</span>
              <input class="editor-input" type="text" id="editor-title" value="${escapeHtml(state.title)}" />
            </label>
            <label class="editor-field">
              <span class="editor-field-label">描述</span>
              <textarea class="editor-textarea editor-textarea-description" id="editor-description">${escapeHtml(state.description)}</textarea>
            </label>
            <label class="editor-field editor-field-body">
              <span class="editor-field-label">正文</span>
              <textarea class="editor-textarea editor-textarea-body" id="editor-body">${escapeHtml(state.body)}</textarea>
            </label>
          </div>
        </section>
        <div class="editor-splitter editor-splitter-preview" role="separator" aria-orientation="vertical">
          <button class="editor-splitter-toggle" type="button" data-action="toggle-preview" aria-expanded="${String(!state.previewCollapsed)}">
            ${state.previewCollapsed ? "<" : ">"}
          </button>
        </div>
        <aside class="editor-pane editor-pane-preview">
          <div class="editor-pane-header">
            <span class="editor-pane-title">预览</span>
          </div>
          <div class="editor-pane-body editor-preview-host">
            <iframe class="editor-preview-frame" title="文章预览"></iframe>
          </div>
        </aside>
      </main>
    </div>
  `;

  bindToolbar();
  bindPaneToggles();
  bindSplitterDrag();
  bindTreeToggles();
  bindTreePostOpeners();
  bindTocToggles();
  bindEditorFields();
  syncEditorModeDom();
  updatePreview();
  applyLayoutToDom();
}

function syncEditorModeDom(): void {
  const fieldsEl = app.querySelector<HTMLElement>(".editor-fields");
  if (!fieldsEl) {
    return;
  }

  let visualField = fieldsEl.querySelector<HTMLElement>(".editor-field-visual");
  if (state.previewMode === "visual") {
    if (!visualField) {
      fieldsEl.insertAdjacentHTML(
        "beforeend",
        `
          <section class="editor-field editor-field-visual">
            <div class="editor-field-label-row">
              <span class="editor-field-label">可视化编辑</span>
              <span class="editor-field-hint">渲染结果可直接编辑，工具栏操作会同步回 Markdown。</span>
            </div>
            <div class="editor-visual-host">
              <iframe class="editor-preview-frame editor-preview-frame-visual" title="可视化编辑预览"></iframe>
            </div>
          </section>
        `
      );
    }
    return;
  }

  visualField = fieldsEl.querySelector<HTMLElement>(".editor-field-visual");
  visualField?.remove();
}

function updatePreview(options?: { skipVisualFrame?: boolean }): void {
  const frames = app.querySelectorAll<HTMLIFrameElement>(".editor-preview-frame");
  if (frames.length === 0) {
    return;
  }

  for (const frame of frames) {
    const editable = state.previewMode === "visual" && frame.classList.contains("editor-preview-frame-visual");
    if (options?.skipVisualFrame && editable) {
      continue;
    }
    frame.srcdoc = buildPreviewDocument({
      title: state.title,
      description: state.description,
      body: state.body,
      currentFilePath: state.currentFilePath,
      editable
    });
  }
}

function updateDraftViews(): void {
  const treeHost = app.querySelector<HTMLElement>(".editor-tree-host");
  const tocHost = app.querySelector<HTMLElement>(".editor-toc-host");

  if (treeHost) {
    treeHost.innerHTML = getArticleTreeMarkup();
    bindTreeToggles();
    bindTreePostOpeners();
  }

  if (tocHost) {
    tocHost.innerHTML = getTocMarkup();
    bindTocToggles();
  }

  updatePreview();
}

function updateTocHostOnly(): void {
  const tocHost = app.querySelector<HTMLElement>(".editor-toc-host");
  if (!tocHost) {
    return;
  }
  tocHost.innerHTML = getTocMarkup();
  bindTocToggles();
}

function setPreviewMode(mode: PreviewMode): void {
  if (state.previewMode === mode) {
    return;
  }
  state.previewMode = mode;
  persistLayoutState();
  render();
}

function postVisualCommand(command: "format" | "insert-html" | "focus", name?: string, value?: string): void {
  const frame = app.querySelector<HTMLIFrameElement>(".editor-preview-frame-visual");
  const win = frame?.contentWindow;
  if (!win) {
    return;
  }
  win.postMessage(
    {
      type: "kewu-cms:visual-command",
      command,
      name,
      value
    },
    "*"
  );
}

function updateBodyState(nextBody: string): void {
  state.body = nextBody;
  state.saveMessage = "";
}

function updateBodyFromTextarea(nextBody: string, selectionStart?: number, selectionEnd?: number): void {
  updateBodyState(nextBody);
  const bodyInput = app.querySelector<HTMLTextAreaElement>("#editor-body");
  if (bodyInput) {
    bodyInput.value = state.body;
    if (selectionStart != null && selectionEnd != null) {
      bodyInput.focus();
      bodyInput.setSelectionRange(selectionStart, selectionEnd);
    }
  }
  updateDraftViews();
}

function wrapSelection(prefix: string, suffix: string, fallbackText: string): void {
  const bodyInput = app.querySelector<HTMLTextAreaElement>("#editor-body");
  const source = bodyInput ? bodyInput.value : state.body;
  const start = bodyInput ? bodyInput.selectionStart : source.length;
  const end = bodyInput ? bodyInput.selectionEnd : source.length;
  const selected = source.slice(start, end) || fallbackText;
  const replacement = `${prefix}${selected}${suffix}`;
  const nextBody = `${source.slice(0, start)}${replacement}${source.slice(end)}`;
  const nextStart = start + prefix.length;
  const nextEnd = nextStart + selected.length;
  updateBodyFromTextarea(nextBody, nextStart, nextEnd);
}

function insertSnippet(snippet: string): void {
  const bodyInput = app.querySelector<HTMLTextAreaElement>("#editor-body");
  const source = bodyInput ? bodyInput.value : state.body;
  const start = bodyInput ? bodyInput.selectionStart : source.length;
  const end = bodyInput ? bodyInput.selectionEnd : source.length;
  const replacement = snippet;
  const nextBody = `${source.slice(0, start)}${replacement}${source.slice(end)}`;
  const nextPos = start + replacement.length;
  updateBodyFromTextarea(nextBody, nextPos, nextPos);
}

function appendSnippet(snippet: string): void {
  const suffix = state.body.trim().length === 0 ? snippet : `\n\n${snippet}`;
  updateBodyState(`${state.body}${suffix}`);
  if (state.previewMode === "visual") {
    updateTocHostOnly();
    updatePreview();
    return;
  }
  updateDraftViews();
}

function applyMarkdownToolAction(action: ToolAction): void {
  if (action === "insert-heading") {
    insertSnippet("## 新标题");
    return;
  }
  if (action === "insert-link") {
    wrapSelection("[", "](https://example.com)", "链接文本");
    return;
  }
  if (action === "insert-image") {
    insertSnippet("![图片说明](./assets/example.png \"img:align=center;mode=responsive-scale;ratio=70%\")");
    return;
  }
  if (action === "insert-table") {
    insertSnippet("| 列1 | 列2 |\n| --- | --- |\n| 内容A | 内容B |");
    return;
  }
  if (action === "insert-code") {
    insertSnippet("```ts\nconsole.log(\"Hello CMS\");\n```");
    return;
  }
  if (action === "insert-divider") {
    insertSnippet("---");
    return;
  }
  if (action === "insert-task") {
    insertSnippet("- [ ] 待办事项\n- [x] 已完成事项");
    return;
  }
  if (action === "insert-block") {
    insertSnippet("::: block align=left bg=#f8fafc border=#d0d7de\n样式块内容\n::: endblock");
    return;
  }
  if (action === "insert-details") {
    insertSnippet("::: details title=\"折叠标题\"\n折叠内容\n::: enddetails");
    return;
  }
  if (action === "insert-columns") {
    insertSnippet("::: columns id=demo-columns ratios=1,1,2 gap=20px\n第一栏内容\n::: column\n第二栏内容\n::: column\n第三栏内容\n::: endcolumns");
    return;
  }
  if (action === "insert-hovercard") {
    insertSnippet("::: hovercard id=term-demo title=\"术语解释\" width=420px\n这里是解释框内容，可嵌套 block/details/columns。\n::: endhovercard");
    return;
  }
  if (action === "insert-anchor") {
    wrapSelection("[anchor id=section-a]", "[/anchor]", "锚点文本");
    return;
  }
  if (action === "insert-xref") {
    wrapSelection("[xref to=section-a]", "[/xref]", "跳转文本");
    return;
  }
  if (action === "insert-hover-term") {
    wrapSelection("[hover ref=term-demo]", "[/hover]", "被解释词");
    return;
  }
  if (action === "insert-math-inline") {
    wrapSelection("$", "$", "E = mc^2");
    return;
  }
  if (action === "insert-math-block") {
    insertSnippet("$$\n\\frac{1}{n} \\sum_{i=1}^{n} x_i^2\n$$");
    return;
  }
  if (action === "insert-span") {
    wrapSelection("[span color=#1d4ed8 size=1.05em]", "[/span]", "行内样式文本");
    return;
  }
  if (action === "insert-mark" || action === "toggle-highlight") {
    wrapSelection("[mark highlight=#fde68a]", "[/mark]", "高亮文本");
    return;
  }
  if (action === "insert-cell") {
    wrapSelection("[cell bg=#fff7d6 color=#7a4a00]", "[/cell]", "单元格文本");
    return;
  }
  if (action === "toggle-bold") {
    wrapSelection("**", "**", "粗体文本");
    return;
  }
  if (action === "toggle-italic") {
    wrapSelection("*", "*", "斜体文本");
    return;
  }
  if (action === "toggle-underline") {
    wrapSelection("[u]", "[/u]", "下划线文本");
    return;
  }
  if (action === "toggle-strike") {
    wrapSelection("~~", "~~", "删除线文本");
    return;
  }
  if (action === "toggle-sup") {
    wrapSelection("[sup]", "[/sup]", "上标");
    return;
  }
  if (action === "toggle-sub") {
    wrapSelection("[sub]", "[/sub]", "下标");
    return;
  }
  if (action === "set-text-color") {
    const color = window.prompt("文字颜色（如 #1d4ed8）", "#1d4ed8");
    if (!color) {
      return;
    }
    wrapSelection(`[span color=${color}]`, "[/span]", "彩色文本");
    return;
  }
  if (action === "set-background-color") {
    const color = window.prompt("背景色（如 #fef3c7）", "#fef3c7");
    if (!color) {
      return;
    }
    wrapSelection(`[span bg=${color}]`, "[/span]", "背景文本");
    return;
  }
  if (action === "set-font-size") {
    const size = window.prompt("字号（如 18px / 1.1em）", "18px");
    if (!size) {
      return;
    }
    wrapSelection(`[span size=${size}]`, "[/span]", "字号文本");
    return;
  }
  if (action === "set-line-height") {
    const line = window.prompt("行高（如 1.8）", "1.8");
    if (!line) {
      return;
    }
    wrapSelection(`::: block line=${line}\n`, "\n::: endblock", "段落内容");
    return;
  }
  if (action === "set-indent") {
    const indent = window.prompt("首行缩进（如 2em）", "2em");
    if (!indent) {
      return;
    }
    wrapSelection(`::: block indent=${indent}\n`, "\n::: endblock", "段落内容");
    return;
  }
  if (action === "set-align-left") {
    wrapSelection("::: block align=left\n", "\n::: endblock", "段落内容");
    return;
  }
  if (action === "set-align-center") {
    wrapSelection("::: block align=center\n", "\n::: endblock", "段落内容");
    return;
  }
  if (action === "set-align-right") {
    wrapSelection("::: block align=right\n", "\n::: endblock", "段落内容");
    return;
  }
  if (action === "set-align-justify") {
    wrapSelection("::: block align=justify\n", "\n::: endblock", "段落内容");
    return;
  }
  if (action === "set-marker-disc") {
    wrapSelection("::: block marker=disc\n", "\n::: endblock", "- 列表项1\n- 列表项2");
    return;
  }
  if (action === "set-marker-decimal") {
    wrapSelection("::: block marker=decimal\n", "\n::: endblock", "1. 列表项1\n2. 列表项2");
    return;
  }
  if (action === "set-marker-lower-alpha") {
    wrapSelection("::: block marker=lower-alpha\n", "\n::: endblock", "1. 列表项1\n2. 列表项2");
  }
}

function htmlToMarkdown(html: string): string {
  const doc = document.implementation.createHTMLDocument("");
  const host = doc.createElement("div");
  host.innerHTML = html;

  function inline(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || "").replace(/\s+/g, " ");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const content = Array.from(el.childNodes).map(inline).join("");

    if (tag === "strong" || tag === "b") return `**${content}**`;
    if (tag === "em" || tag === "i") return `*${content}*`;
    if (tag === "u") return `[u]${content}[/u]`;
    if (tag === "del" || tag === "s" || tag === "strike") return `~~${content}~~`;
    if (tag === "sup") return `[sup]${content}[/sup]`;
    if (tag === "sub") return `[sub]${content}[/sub]`;
    if (tag === "mark") return `[mark]${content}[/mark]`;
    if (tag === "span" && el.classList.contains("md-anchor-target")) {
      const id = el.id || "anchor";
      return `[anchor id=${id}]${content}[/anchor]`;
    }
    if (tag === "a" && el.classList.contains("md-xref")) {
      const target = el.getAttribute("data-xref-target") || (el.getAttribute("href") || "").replace(/^#/, "");
      return `[xref to=${target}]${content}[/xref]`;
    }
    if (tag === "a") {
      const href = el.getAttribute("href") || "";
      return `[${content}](${href})`;
    }
    if (tag === "img") {
      const src = el.getAttribute("src") || "";
      const alt = el.getAttribute("alt") || "image";
      return `![${alt}](${src})`;
    }
    if (tag === "br") return "  \n";
    if (tag === "span" && el.classList.contains("md-math")) {
      const tex = el.getAttribute("data-tex") || "";
      return el.classList.contains("md-math-display") ? `$$\n${tex}\n$$` : `$${tex}$`;
    }
    return content;
  }

  function block(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || "").trim();
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      const level = Number.parseInt(tag.slice(1), 10);
      return `${"#".repeat(level)} ${Array.from(el.childNodes).map(inline).join("").trim()}\n\n`;
    }
    if (tag === "p") {
      return `${Array.from(el.childNodes).map(inline).join("").trim()}\n\n`;
    }
    if (tag === "blockquote") {
      const inner = Array.from(el.childNodes)
        .map(block)
        .join("")
        .trim()
        .split(/\r?\n/)
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `${inner}\n\n`;
    }
    if (tag === "pre") {
      const codeEl = el.querySelector("code");
      const language = (codeEl?.className || "").replace(/^language-/, "");
      const code = codeEl ? codeEl.textContent || "" : el.textContent || "";
      return `\`\`\`${language}\n${code}\n\`\`\`\n\n`;
    }
    if (tag === "hr") {
      return "---\n\n";
    }
    if (tag === "ul" || tag === "ol") {
      const ordered = tag === "ol";
      const lines = Array.from(el.children)
        .filter((child) => child.tagName.toLowerCase() === "li")
        .map((child, index) => {
          const text = Array.from(child.childNodes).map(inline).join("").trim() || "列表项";
          return ordered ? `${index + 1}. ${text}` : `- ${text}`;
        });
      return `${lines.join("\n")}\n\n`;
    }
    if (tag === "section" && el.classList.contains("md-block")) {
      const body = Array.from(el.childNodes).map(block).join("").trim() || "内容";
      return `::: block\n${body}\n::: endblock\n\n`;
    }
    if (tag === "details" && el.classList.contains("md-details")) {
      const summary = el.querySelector("summary")?.textContent?.trim() || "折叠标题";
      const bodyNode = el.querySelector(".md-details__body");
      const body = Array.from(bodyNode?.childNodes || []).map(block).join("").trim() || "折叠内容";
      return `::: details title="${summary}"\n${body}\n::: enddetails\n\n`;
    }
    if (tag === "section" && el.classList.contains("md-columns")) {
      const columns = Array.from(el.querySelectorAll<HTMLElement>(":scope > .md-columns__column"));
      if (columns.length > 0) {
        const segments = columns.map((column) => Array.from(column.childNodes).map(block).join("").trim() || "栏位内容");
        const body = segments.join("\n::: column\n");
        return `::: columns id=converted-columns ratios=1,1,1\n${body}\n::: endcolumns\n\n`;
      }
    }
    if (tag === "section" && el.classList.contains("md-hover-card-def")) {
      const id = el.getAttribute("data-hover-id") || "hover-term";
      const title = el.querySelector(".md-hover-card-def__title")?.textContent?.trim() || "解释";
      const bodyNode = el.querySelector(".md-hover-card-def__body");
      const body = Array.from(bodyNode?.childNodes || []).map(block).join("").trim() || "解释内容";
      return `::: hovercard id=${id} title="${title}"\n${body}\n::: endhovercard\n\n`;
    }

    const content = Array.from(el.childNodes).map(block).join("").trim();
    return content ? `${content}\n\n` : "";
  }

  return Array.from(host.childNodes)
    .map(block)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function handleToolbarToolAction(action: ToolAction): void {
  if (action === "preview-split") {
    setPreviewMode("split");
    return;
  }
  if (action === "preview-visual") {
    setPreviewMode("visual");
    return;
  }
  if (action === "focus-visual") {
    if (state.previewMode !== "visual") {
      setPreviewMode("visual");
    }
    window.setTimeout(function () {
      postVisualCommand("focus");
    }, 40);
    return;
  }

  if (state.previewMode === "visual") {
    if (action === "toggle-bold") {
      postVisualCommand("format", "bold");
      return;
    }
    if (action === "toggle-italic") {
      postVisualCommand("format", "italic");
      return;
    }
    if (action === "toggle-underline") {
      postVisualCommand("format", "underline");
      return;
    }
    if (action === "toggle-strike") {
      postVisualCommand("format", "strikeThrough");
      return;
    }
    if (action === "toggle-sup") {
      postVisualCommand("format", "superscript");
      return;
    }
    if (action === "toggle-sub") {
      postVisualCommand("format", "subscript");
      return;
    }
    if (action === "toggle-highlight") {
      postVisualCommand("format", "hiliteColor", "#fde68a");
      return;
    }
    if (action === "set-text-color") {
      const color = window.prompt("文字颜色（如 #1d4ed8）", "#1d4ed8");
      if (color) {
        postVisualCommand("format", "foreColor", color);
      }
      return;
    }
    if (action === "set-background-color") {
      const color = window.prompt("背景色（如 #fef3c7）", "#fef3c7");
      if (color) {
        postVisualCommand("format", "hiliteColor", color);
      }
      return;
    }
    if (action === "insert-link") {
      const href = window.prompt("链接地址", "https://example.com");
      if (href) {
        postVisualCommand("format", "createLink", href);
      }
      return;
    }
    if (action === "insert-divider") {
      postVisualCommand("format", "insertHorizontalRule");
      return;
    }
    if (action === "insert-heading") {
      postVisualCommand("format", "formatBlock", "h2");
      return;
    }
    if (action === "insert-image") {
      const src = window.prompt("图片地址", "./assets/example.png");
      if (src) {
        postVisualCommand("format", "insertImage", src);
      }
      return;
    }
    const fallbackSnippet = getSnippetForVisualFallback(action);
    if (fallbackSnippet) {
      appendSnippet(fallbackSnippet);
    }
    return;
  }

  applyMarkdownToolAction(action);
}

function getSnippetForVisualFallback(action: ToolAction): string {
  if (action === "insert-columns") {
    return "::: columns id=demo-columns ratios=1,1,2 gap=20px\n第一栏内容\n::: column\n第二栏内容\n::: column\n第三栏内容\n::: endcolumns";
  }
  if (action === "insert-hovercard") {
    return "::: hovercard id=term-demo title=\"术语解释\" width=420px\n这里是解释框内容。\n::: endhovercard";
  }
  if (action === "insert-details") {
    return "::: details title=\"折叠标题\"\n折叠内容\n::: enddetails";
  }
  if (action === "insert-block") {
    return "::: block align=left bg=#f8fafc border=#d0d7de\n样式块内容\n::: endblock";
  }
  if (action === "insert-math-block") {
    return "$$\n\\frac{1}{n} \\sum_{i=1}^{n} x_i^2\n$$";
  }
  if (action === "insert-math-inline") {
    return "$E = mc^2$";
  }
  if (action === "insert-span") {
    return "[span color=#1d4ed8 size=1.05em]行内样式文本[/span]";
  }
  if (action === "insert-mark") {
    return "[mark highlight=#fde68a]高亮文本[/mark]";
  }
  if (action === "insert-cell") {
    return "[cell bg=#fff7d6 color=#7a4a00]单元格文本[/cell]";
  }
  if (action === "insert-anchor") {
    return "[anchor id=section-a]锚点文本[/anchor]";
  }
  if (action === "insert-xref") {
    return "[xref to=section-a]跳转文本[/xref]";
  }
  if (action === "insert-hover-term") {
    return "[hover ref=term-demo]被解释词[/hover]";
  }
  if (action === "insert-table") {
    return "| 列1 | 列2 |\n| --- | --- |\n| 内容A | 内容B |";
  }
  if (action === "insert-code") {
    return "```ts\nconsole.log(\"Hello CMS\");\n```";
  }
  if (action === "insert-task") {
    return "- [ ] 待办事项\n- [x] 已完成事项";
  }
  if (action === "set-align-left") {
    return "::: block align=left\n段落内容\n::: endblock";
  }
  if (action === "set-align-center") {
    return "::: block align=center\n段落内容\n::: endblock";
  }
  if (action === "set-align-right") {
    return "::: block align=right\n段落内容\n::: endblock";
  }
  if (action === "set-align-justify") {
    return "::: block align=justify\n段落内容\n::: endblock";
  }
  if (action === "set-marker-disc") {
    return "::: block marker=disc\n- 列表项1\n- 列表项2\n::: endblock";
  }
  if (action === "set-marker-decimal") {
    return "::: block marker=decimal\n1. 列表项1\n2. 列表项2\n::: endblock";
  }
  if (action === "set-marker-lower-alpha") {
    return "::: block marker=lower-alpha\n1. 列表项1\n2. 列表项2\n::: endblock";
  }
  if (action === "set-font-size") {
    return "[span size=18px]字号文本[/span]";
  }
  if (action === "set-line-height") {
    return "::: block line=1.8\n段落内容\n::: endblock";
  }
  if (action === "set-indent") {
    return "::: block indent=2em\n段落内容\n::: endblock";
  }
  return "";
}

let visualBridgeBound = false;

function bindVisualBridge(): void {
  if (visualBridgeBound) {
    return;
  }
  visualBridgeBound = true;

  window.addEventListener("message", function (event) {
    const data = event.data as { type?: string; html?: string };
    if (!data || typeof data.type !== "string") {
      return;
    }
    if (data.type === "kewu-cms:save-request") {
      void savePost();
      return;
    }
    if (data.type !== "kewu-cms:visual-change" || state.previewMode !== "visual") {
      return;
    }

    const markdown = htmlToMarkdown(String(data.html || ""));
    updateBodyState(markdown);
    updateTocHostOnly();
  });
}

function bindToolbar(): void {
  const toolbarEl = app.querySelector<HTMLElement>(".editor-toolbar");
  if (!toolbarEl) {
    return;
  }

  if (toolbarEl.dataset.bound === "1") {
    return;
  }
  toolbarEl.dataset.bound = "1";

  toolbarEl.addEventListener("click", function (event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("button[data-action]");
    if (!button) {
      return;
    }

    const action = String(button.dataset.action || "");
    if (action === "toggle-toolbar") {
      state.toolbarCollapsed = !state.toolbarCollapsed;
      render();
      return;
    }

    if (action === "save-post") {
      void savePost();
      return;
    }

    if (action === "set-toolbar-tab") {
      state.toolbarTab = normalizeToolbarTab(button.dataset.toolbarTab || "");
      persistLayoutState();
      render();
      return;
    }

    if (action === "toolbar-tool") {
      const toolAction = (button.dataset.toolAction || "") as ToolAction;
      handleToolbarToolAction(toolAction);
    }
  });
}

function bindPaneToggles(): void {
  const articlesButton = app.querySelector<HTMLButtonElement>("[data-action='toggle-articles']");
  const tocButton = app.querySelector<HTMLButtonElement>("[data-action='toggle-toc']");
  const previewButton = app.querySelector<HTMLButtonElement>("[data-action='toggle-preview']");

  articlesButton?.addEventListener("click", function () {
    state.articlesCollapsed = !state.articlesCollapsed;
    persistLayoutState();
    applyLayoutToDom();
  });

  tocButton?.addEventListener("click", function () {
    state.tocCollapsed = !state.tocCollapsed;
    persistLayoutState();
    applyLayoutToDom();
  });

  previewButton?.addEventListener("click", function () {
    state.previewCollapsed = !state.previewCollapsed;
    persistLayoutState();
    applyLayoutToDom();
  });
}

function startSplitterDrag(onMove: (event: MouseEvent) => void): void {
  document.body.classList.add("editor-resizing");

  function handleMove(event: MouseEvent): void {
    onMove(event);
  }

  function handleUp(): void {
    document.body.classList.remove("editor-resizing");
    window.removeEventListener("mousemove", handleMove);
    window.removeEventListener("mouseup", handleUp);
  }

  window.addEventListener("mousemove", handleMove);
  window.addEventListener("mouseup", handleUp);
}

function bindSplitterDrag(): void {
  const articleSplitter = app.querySelector<HTMLElement>(".editor-splitter-tree");
  const articleToggle = app.querySelector<HTMLElement>("[data-action='toggle-articles']");
  const tocSplitter = app.querySelector<HTMLElement>(".editor-splitter-toc");
  const tocToggle = app.querySelector<HTMLElement>("[data-action='toggle-toc']");
  const previewSplitter = app.querySelector<HTMLElement>(".editor-splitter-preview");
  const previewToggle = app.querySelector<HTMLElement>("[data-action='toggle-preview']");

  articleSplitter?.addEventListener("mousedown", function (event) {
    if (event.button !== 0 || event.target === articleToggle) {
      return;
    }
    event.preventDefault();

    if (state.articlesCollapsed) {
      state.articlesCollapsed = false;
      persistLayoutState();
      applyLayoutToDom();
    }

    const startX = event.clientX;
    const startWidth = state.articlesWidth;
    startSplitterDrag(function (moveEvent) {
      state.articlesWidth = clampArticlesWidth(startWidth + (moveEvent.clientX - startX));
      persistLayoutState();
      applyLayoutToDom();
    });
  });

  tocSplitter?.addEventListener("mousedown", function (event) {
    if (event.button !== 0 || event.target === tocToggle) {
      return;
    }
    event.preventDefault();

    if (state.tocCollapsed) {
      state.tocCollapsed = false;
      persistLayoutState();
      applyLayoutToDom();
    }

    const startX = event.clientX;
    const startWidth = state.tocWidth;
    startSplitterDrag(function (moveEvent) {
      state.tocWidth = clampTocWidth(startWidth + (moveEvent.clientX - startX));
      persistLayoutState();
      applyLayoutToDom();
    });
  });

  previewSplitter?.addEventListener("mousedown", function (event) {
    if (event.button !== 0 || event.target === previewToggle) {
      return;
    }
    event.preventDefault();

    if (state.previewCollapsed) {
      state.previewCollapsed = false;
      persistLayoutState();
      applyLayoutToDom();
    }

    const startX = event.clientX;
    const startWidth = state.previewWidth;
    startSplitterDrag(function (moveEvent) {
      state.previewWidth = clampPreviewWidth(startWidth - (moveEvent.clientX - startX));
      persistLayoutState();
      applyLayoutToDom();
    });
  });
}

function bindTreeToggles(): void {
  const buttons = app.querySelectorAll<HTMLButtonElement>(".content-tree-toggle");
  for (const button of buttons) {
    button.addEventListener("click", function () {
      const item = button.closest(".content-tree-item");
      if (!item) {
        return;
      }

      const collapsed = item.classList.toggle("is-collapsed");
      button.setAttribute("aria-expanded", String(!collapsed));
      button.setAttribute("aria-label", collapsed ? "展开子节点" : "收起子节点");
    });
  }
}

function bindTreePostOpeners(): void {
  const buttons = app.querySelectorAll<HTMLButtonElement>("[data-switch-post-slug]");
  for (const button of buttons) {
    button.addEventListener("click", function () {
      const slug = button.dataset.switchPostSlug;
      if (!slug || slug === state.currentSlug) {
        return;
      }

      void openPostInCurrentEditor(slug);
    });
  }
}

function bindTocToggles(): void {
  const buttons = app.querySelectorAll<HTMLButtonElement>(
    ".editor-toc-item.has-children > .editor-toc-item-row > .editor-toc-toggle-btn"
  );
  for (const button of buttons) {
    if (button.dataset.bound === "1") {
      continue;
    }

    button.dataset.bound = "1";
    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();

      const itemEl = button.closest<HTMLElement>(".editor-toc-item");
      if (!itemEl) {
        return;
      }

      const collapsed = itemEl.classList.toggle("is-collapsed");
      button.setAttribute("aria-expanded", String(!collapsed));
      button.setAttribute("aria-label", collapsed ? "展开子标题" : "收起子标题");
    });
  }
}

function bindEditorFields(): void {
  const titleInput = app.querySelector<HTMLInputElement>("#editor-title");
  const descriptionInput = app.querySelector<HTMLTextAreaElement>("#editor-description");
  const bodyInput = app.querySelector<HTMLTextAreaElement>("#editor-body");

  titleInput?.addEventListener("input", function () {
    state.title = titleInput.value;
    state.saveMessage = "";
    updateDraftViews();
  });

  descriptionInput?.addEventListener("input", function () {
    state.description = descriptionInput.value;
    state.saveMessage = "";
    updateDraftViews();
  });

  bodyInput?.addEventListener("input", function () {
    state.body = bodyInput.value;
    state.saveMessage = "";
    updateDraftViews();
  });
}

function resolvePlacement(): { category: string; parent: string } {
  if (state.currentSlug) {
    return {
      category: state.currentCategory,
      parent: state.currentParent
    };
  }

  if (state.targetKind === "category") {
    return {
      category: state.targetId,
      parent: ""
    };
  }

  if (state.targetKind === "post") {
    const parentPost = state.snapshot.posts.find((post) => post.slug === state.targetId);
    return {
      category: parentPost?.category || "",
      parent: state.targetId
    };
  }

  return {
    category: "",
    parent: ""
  };
}

async function refreshRepository(): Promise<void> {
  if (!state.session) {
    state.snapshot = getEmptySnapshot();
    return;
  }

  state.snapshot = await loadRepositorySnapshot(state.session.projectPath);
}

function applyDocument(document: PostDocument): void {
  state.mode = "edit";
  state.routeSlug = document.slug;
  state.title = document.title;
  state.description = document.description;
  state.body = document.body;
  state.currentSlug = document.slug;
  state.currentFilePath = document.filePath;
  state.currentCategory = document.category;
  state.currentParent = document.parent;
  state.currentDate = document.date || new Date().toISOString().slice(0, 10);
  state.currentOrder = document.order;
}

async function loadExistingPostBySlug(slug: string): Promise<void> {
  const matchedPost = state.snapshot.posts.find((post) => post.slug === slug);
  if (!matchedPost) {
    throw new Error(`未找到文章: ${slug}`);
  }

  const document = await loadPostDocument(matchedPost.filePath);
  applyDocument(document);
}

async function openPostInCurrentEditor(slug: string): Promise<void> {
  if (!state.session) {
    return;
  }

  state.loading = true;
  state.error = "";
  state.saveMessage = "";
  render();

  try {
    await loadExistingPostBySlug(slug);
    syncEditorUrl(slug);
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  } finally {
    state.loading = false;
    render();
  }
}

async function savePost(): Promise<void> {
  if (!state.session) {
    return;
  }

  const title = state.title.trim();
  if (!title) {
    window.alert("标题不能为空。");
    return;
  }

  if (!isTauri()) {
    window.alert("保存功能仅在 Tauri 桌面模式下可用。");
    return;
  }

  const placement = resolvePlacement();
  const request: SavePostRequest = {
    projectPath: state.session.projectPath,
    title,
    description: state.description,
    body: state.body,
    category: placement.category,
    parent: placement.parent,
    existingSlug: state.currentSlug,
    existingFilePath: state.currentFilePath,
    date: state.currentDate,
    order: state.currentOrder
  };

  state.saving = true;
  state.error = "";
  state.saveMessage = "";
  render();

  try {
    const savedPost = await invoke<PostRecord>("save_post", { request });
    state.currentSlug = savedPost.slug;
    state.currentFilePath = savedPost.filePath;
    state.currentCategory = savedPost.category;
    state.currentParent = savedPost.parent;
    state.currentDate = savedPost.date;
    state.currentOrder = savedPost.order;
    state.mode = "edit";
    state.routeSlug = savedPost.slug;
    syncEditorUrl(savedPost.slug);
    await refreshRepository();
    state.saveMessage = "已保存";
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  } finally {
    state.saving = false;
    render();
  }
}

async function bootstrap(): Promise<void> {
  bindVisualBridge();
  render();

  if (!state.session) {
    return;
  }

  state.loading = true;
  render();

  try {
    await refreshRepository();
    state.error = "";

    if (state.mode === "edit" && state.routeSlug) {
      await loadExistingPostBySlug(state.routeSlug);
    }
  } catch (error) {
    state.snapshot = getEmptySnapshot();
    state.error = error instanceof Error ? error.message : String(error);
  } finally {
    state.loading = false;
    render();
  }
}

void bootstrap();
