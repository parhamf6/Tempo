// Minimal runtime stand-in for the "obsidian" module when tests bundle with
// esbuild (the real package ships types only). Only what the pure logic and
// the timestamp field need is implemented; anything DOM-heavy stays a no-op.
import momentImpl from "moment";

export const moment = momentImpl;

interface FakeElOptions {
    text?: string;
    cls?: string | string[];
    attr?: Record<string, string>;
    type?: string;
    value?: string;
    placeholder?: string;
}

export class FakeEl {
    tagName: string;
    children: FakeEl[] = [];
    style: Record<string, string> = {};
    hidden = false;
    value = "";
    textContent = "";
    private classes = new Set<string>();
    private attrs = new Map<string, string>();
    private listeners = new Map<string, Array<(evt: unknown) => void>>();

    constructor(tag = "div") {
        this.tagName = tag.toUpperCase();
    }

    createEl(tag: string, o?: FakeElOptions): FakeEl {
        const el = new FakeEl(tag);
        if (o?.text)
            el.setText(o.text);
        if (o?.cls)
            el.addClass(...(Array.isArray(o.cls) ? o.cls : o.cls.split(" ").filter(Boolean)));
        if (o?.attr)
            for (const [k, v] of Object.entries(o.attr))
                el.setAttr(k, v);
        if (o?.type)
            el.setAttr("type", o.type);
        if (o?.placeholder)
            el.setAttr("placeholder", o.placeholder);
        if (o?.value)
            el.value = o.value;
        this.children.push(el);
        return el;
    }

    createSpan(o?: FakeElOptions): FakeEl {
        return this.createEl("span", o);
    }

    createDiv(o?: FakeElOptions): FakeEl {
        return this.createEl("div", o);
    }

    addClass(...classes: string[]): void {
        for (const cls of classes)
            for (const part of cls.split(/\s+/))
                if (part)
                    this.classes.add(part);
    }

    removeClass(...classes: string[]): void {
        for (const cls of classes)
            this.classes.delete(cls);
    }

    toggleClass(cls: string, on?: boolean): void {
        const next = on ?? !this.classes.has(cls);
        if (next)
            this.classes.add(cls);
        else
            this.classes.delete(cls);
    }

    hasClass(cls: string): boolean {
        return this.classes.has(cls);
    }

    setAttr(key: string, value: string): void {
        this.attrs.set(key, value);
    }

    setAttribute(key: string, value: string): void {
        this.setAttr(key, value);
    }

    getAttribute(key: string): string | null {
        return this.attrs.get(key) ?? null;
    }

    removeAttribute(key: string): void {
        this.attrs.delete(key);
    }

    setText(text: string): void {
        this.textContent = text;
    }

    empty(): void {
        this.children = [];
        this.textContent = "";
    }

    hide(): void {
        this.hidden = true;
        this.style.display = "none";
    }

    show(): void {
        this.hidden = false;
        delete this.style.display;
    }

    focus(): void {}
    blur(): void {}
    select(): void {}
    click(): void {}

    addEventListener(type: string, fn: (evt: unknown) => void): void {
        const list = this.listeners.get(type) ?? [];
        list.push(fn);
        this.listeners.set(type, list);
    }

    dispatchEvent(type: string, evt: unknown): void {
        for (const fn of this.listeners.get(type) ?? [])
            fn(evt);
    }

    remove(): void {}
    detach(): void {}
    after(): void {}
    before(): void {}
    insertBefore(): void {}
    appendChild(): void {}
    replaceChildren(): void {}
    querySelector(): FakeEl | null { return null; }
    querySelectorAll(): FakeEl[] { return []; }
    closest(): FakeEl | null { return null; }
    contains(): boolean { return false; }
}

export class App {}

export class Component {
    onload(): void {}
    onunload(): void {}
    registerEvent(): void {}
    registerInterval(): void {}
    registerDomEvent(): void {}
    addChild(): void {}
}

export class MarkdownRenderChild extends Component {
    constructor(_containerEl?: unknown) {
        super();
    }
}

export class MarkdownSectionInformation {
    lineStart = 0;
    lineEnd = 0;
    text = "";
}

export class Modal {
    app: unknown;
    contentEl = new FakeEl("div");
    scope = {register: (): void => {}};

    constructor(app?: unknown) {
        this.app = app;
    }
    open(): void {}
    close(): void {}
}

export class ButtonComponent {
    buttonEl = new FakeEl("button");
    constructor(_containerEl?: FakeEl) {}
    setClass(): this { return this; }
    setIcon(): this { return this; }
    setTooltip(): this { return this; }
    setDisabled(): this { return this; }
    setButtonText(): this { return this; }
    onClick(): this { return this; }
}

export class DropdownComponent {
    selectEl = new FakeEl("select");
    constructor(_containerEl?: FakeEl) {}
    addOption(): this { return this; }
    setValue(): this { return this; }
    onChange(): this { return this; }
}

export class TextComponent {
    inputEl = new FakeEl("input");
    constructor(parent?: FakeEl) {
        if (parent?.createEl)
            this.inputEl = parent.createEl("input");
    }
    setValue(value: string): this {
        this.inputEl.value = value;
        return this;
    }
    getValue(): string {
        return this.inputEl.value;
    }
    onChange(): this { return this; }
    setPlaceholder(): this { return this; }
    setDisabled(): this { return this; }
}

export class ToggleComponent {
    toggleEl = new FakeEl("input");
    constructor(_containerEl?: FakeEl) {}
    setValue(): this { return this; }
    setDisabled(): this { return this; }
    onChange(): this { return this; }
}

export class Menu {
    addItem(cb: (item: Menu) => void): this {
        cb(this);
        return this;
    }
    setTitle(): this { return this; }
    setIcon(): this { return this; }
    setDisabled(): this { return this; }
    onClick(): this { return this; }
    showAtMouseEvent(): void {}
}

export class TFile {
    path: string;
    basename: string;
    extension: string;
    stat = {mtime: 0, ctime: 0, size: 0};

    constructor(path = "") {
        this.path = path;
        const name = path.split("/").pop() ?? "";
        const dot = name.lastIndexOf(".");
        this.basename = dot > 0 ? name.slice(0, dot) : name;
        this.extension = dot > 0 ? name.slice(dot + 1) : "";
    }
}

export class Setting {}
export class SettingGroup {}
export class Plugin {}
export class PluginSettingTab {
    app: unknown;
    plugin: unknown;
    constructor(app?: unknown, plugin?: unknown) {
        this.app = app;
        this.plugin = plugin;
    }
}

export const Platform = {isMobile: false, isDesktop: true, isDesktopApp: true, isMobileApp: false};

export const MarkdownRenderer = {
    render: async (): Promise<void> => {},
    renderMarkdown: async (): Promise<void> => {}
};

export function setIcon(): void {}
export function createSpan(): FakeEl { return new FakeEl("span"); }
export function createDiv(): FakeEl { return new FakeEl("div"); }
