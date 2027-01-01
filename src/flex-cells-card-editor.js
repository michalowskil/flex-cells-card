import { LitElement, html, css, nothing } from 'lit';
import { t } from './localize/localize.js';
import {
  ensureHomeAssistantRegistryData,
  metadataPathNeedsRegistry,
  resolveEntityRegistryMeta,
} from './ha-registry-utils.js';

class FccTextfield extends LitElement {
  static properties = {
    disabled: { type: Boolean, reflect: true },
    label: { type: String },
    max: {},
    min: {},
    name: { type: String },
    placeholder: { type: String },
    readonly: { type: Boolean, reflect: true },
    required: { type: Boolean, reflect: true },
    step: {},
    type: { type: String },
    value: {},
  };

  constructor() {
    super();
    this.disabled = false;
    this.label = '';
    this.placeholder = '';
    this.readonly = false;
    this.required = false;
    this.type = 'text';
    this.value = '';
  }

  static styles = css`
    :host {
      --fcc-textfield-height: 56px;
      display: block;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
      color: var(--primary-text-color);
    }
    :host([hidden]) {
      display: none;
    }
    :host([disabled]) {
      opacity: 0.65;
    }
    :host(.mini) {
      --fcc-textfield-height: 48px;
    }
    .field {
      display: block;
      position: relative;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }
    .label {
      position: absolute;
      inset: 7px 12px auto 12px;
      z-index: 1;
      color: var(--secondary-text-color);
      font-size: 12px;
      line-height: 16px;
      pointer-events: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    input {
      width: 100%;
      min-width: 0;
      height: var(--fcc-textfield-height);
      box-sizing: border-box;
      border: 0;
      border-radius: 4px 4px 0 0;
      background: var(--ha-color-form-background, var(--secondary-background-color, var(--card-background-color, #fff)));
      box-shadow: inset 0 -1px var(--divider-color, #ccc);
      color: var(--primary-text-color);
      font: inherit;
      font-size: 16px;
      outline: none;
      padding: 20px 12px 4px;
      transition: background 0.2s, box-shadow 0.2s;
      user-select: text;
      -webkit-user-select: text;
    }
    :host(.mini) input {
      font-size: 13px;
      padding: 17px 8px 3px;
    }
    :host(.mini) .label {
      inset: 5px 8px auto 8px;
      font-size: 11px;
      line-height: 14px;
    }
    .field:not(.has-label) input {
      height: 40px;
      padding-top: 4px;
    }
    input:hover:not(:disabled) {
      background: var(--ha-color-form-background-hover, var(--secondary-background-color, var(--card-background-color, #fff)));
    }
    input:focus {
      box-shadow: inset 0 -2px var(--primary-color, #03a9f4);
    }
    input:disabled {
      background: var(--ha-color-form-background-disabled, var(--disabled-color, var(--secondary-background-color, #f5f5f5)));
      color: var(--disabled-text-color, var(--secondary-text-color, #999));
      cursor: not-allowed;
    }
    input::placeholder {
      color: var(--secondary-text-color);
      opacity: 0.75;
    }
  `;

  render() {
    const value = this.value == null ? '' : String(this.value);
    const label = this.label || '';
    const placeholder = this.placeholder || '';
    const ariaLabel = label || placeholder || nothing;
    return html`
      <label class=${label ? 'field has-label' : 'field'}>
        ${label ? html`<span part="label" class="label">${label}</span>` : nothing}
        <input
          part="input"
          type=${this.type || 'text'}
          .value=${value}
          name=${this.name || nothing}
          min=${this.min ?? nothing}
          max=${this.max ?? nothing}
          step=${this.step ?? nothing}
          placeholder=${placeholder || nothing}
          aria-label=${ariaLabel}
          ?disabled=${this.disabled}
          ?readonly=${this.readonly}
          ?required=${this.required}
          @input=${this._onInput}
          @change=${this._onChange}
        />
      </label>
    `;
  }

  focus(options) {
    this.renderRoot?.querySelector('input')?.focus(options);
  }

  select() {
    this.renderRoot?.querySelector('input')?.select();
  }

  _onInput(ev) {
    ev.stopPropagation();
    this.value = ev.target.value;
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }

  _onChange(ev) {
    ev.stopPropagation();
    this.value = ev.target.value;
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }
}

if (!customElements.get('fcc-textfield')) {
  customElements.define('fcc-textfield', FccTextfield);
}

class FccCombobox extends LitElement {
  static properties = {
    disabled: { type: Boolean, reflect: true },
    label: { type: String },
    name: { type: String },
    placeholder: { type: String },
    readonly: { type: Boolean, reflect: true },
    required: { type: Boolean, reflect: true },
    value: {},
    suggestions: { type: Array },
    _open: { state: true },
    _activeIndex: { state: true },
  };

  constructor() {
    super();
    this.disabled = false;
    this.label = '';
    this.placeholder = '';
    this.readonly = false;
    this.required = false;
    this.value = '';
    this.suggestions = [];
    this._open = false;
    this._activeIndex = -1;
    this._listId = `fcc-combobox-list-${Math.random().toString(36).slice(2, 10)}`;
    this._listening = false;
    this._pointer = null;
    this._touchTap = null;
    this._suppressClick = false;
    this._onDocPointerDown = (ev) => this._handleDocPointerDown(ev);
  }

  static styles = css`
    :host {
      --fcc-textfield-height: 56px;
      display: block;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
      color: var(--primary-text-color);
    }
    :host([hidden]) {
      display: none;
    }
    :host([disabled]) {
      opacity: 0.65;
    }
    :host(.mini) {
      --fcc-textfield-height: 48px;
    }
    .field {
      display: block;
      position: relative;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }
    .label {
      position: absolute;
      inset: 7px 12px auto 12px;
      z-index: 1;
      color: var(--secondary-text-color);
      font-size: 12px;
      line-height: 16px;
      pointer-events: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    input {
      width: 100%;
      min-width: 0;
      height: var(--fcc-textfield-height);
      box-sizing: border-box;
      border: 0;
      border-radius: 4px 4px 0 0;
      background: var(--ha-color-form-background, var(--secondary-background-color, var(--card-background-color, #fff)));
      box-shadow: inset 0 -1px var(--divider-color, #ccc);
      color: var(--primary-text-color);
      font: inherit;
      font-size: 16px;
      outline: none;
      padding: 20px 12px 4px;
      transition: background 0.2s, box-shadow 0.2s;
      user-select: text;
      -webkit-user-select: text;
      touch-action: pan-y;
    }
    :host(.mini) input {
      font-size: 13px;
      padding: 17px 8px 3px;
    }
    :host(.mini) .label {
      inset: 5px 8px auto 8px;
      font-size: 11px;
      line-height: 14px;
    }
    .field:not(.has-label) input {
      height: 40px;
      padding-top: 4px;
    }
    input:hover:not(:disabled) {
      background: var(--ha-color-form-background-hover, var(--secondary-background-color, var(--card-background-color, #fff)));
    }
    input:focus {
      box-shadow: inset 0 -2px var(--primary-color, #03a9f4);
    }
    input:disabled {
      background: var(--ha-color-form-background-disabled, var(--disabled-color, var(--secondary-background-color, #f5f5f5)));
      color: var(--disabled-text-color, var(--secondary-text-color, #999));
      cursor: not-allowed;
    }
    input::placeholder {
      color: var(--secondary-text-color);
      opacity: 0.75;
    }
    :host {
      position: relative;
    }
    .menu {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      z-index: 20;
      max-height: min(280px, 40vh);
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: pan-y;
      -webkit-overflow-scrolling: touch;
      border-radius: 8px;
      border: 1px solid var(--divider-color, #ccc);
      background: var(--card-background-color, var(--secondary-background-color, #fff));
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      padding: 4px 0;
      color: var(--primary-text-color);
    }
    .option {
      display: block;
      width: 100%;
      box-sizing: border-box;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 14px;
      line-height: 1.3;
      text-align: left;
      padding: 10px 12px;
      cursor: pointer;
      touch-action: pan-y;
      -webkit-tap-highlight-color: transparent;
    }
    .option.active {
      background: var(--primary-color, #03a9f4);
      color: var(--text-primary-color, #fff);
    }
  `;

  get _suggestionList() {
    if (!Array.isArray(this.suggestions)) return [];
    return this.suggestions.map((opt) => {
      if (opt && typeof opt === 'object') return String(opt.value ?? '');
      return String(opt ?? '');
    });
  }

  render() {
    const value = this.value == null ? '' : String(this.value);
    const label = this.label || '';
    const placeholder = this.placeholder || '';
    const ariaLabel = label || placeholder || nothing;
    return html`
      <label class=${label ? 'field has-label' : 'field'}>
        ${label ? html`<span part="label" class="label">${label}</span>` : nothing}
        <input
          part="input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded=${this._open ? 'true' : 'false'}
          aria-controls=${this._listId}
          aria-activedescendant=${this._open && this._activeIndex >= 0 ? `${this._listId}-${this._activeIndex}` : nothing}
          .value=${value}
          name=${this.name || nothing}
          placeholder=${placeholder || nothing}
          aria-label=${ariaLabel}
          autocomplete="off"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          ?disabled=${this.disabled}
          ?readonly=${this.readonly}
          ?required=${this.required}
          @input=${this._onInput}
          @change=${this._onChange}
          @click=${this._onInputClick}
          @keydown=${this._onKeydown}
        />
        ${this._open ? this._renderMenu() : nothing}
      </label>
    `;
  }

  _renderMenu() {
    const items = this._suggestionList;
    const current = String(this.value ?? '');
    return html`
      <div
        class="menu"
        id=${this._listId}
        role="listbox"
      >
        ${items.map((opt, idx) => html`
          <div
            class=${idx === this._activeIndex ? 'option active' : 'option'}
            id=${`${this._listId}-${idx}`}
            role="option"
            aria-selected=${opt === current || idx === this._activeIndex}
            @pointerdown=${(ev) => this._onOptionPointerDown(ev, opt)}
            @pointerup=${(ev) => this._onOptionPointerUp(ev)}
            @pointercancel=${() => { this._pointer = null; this._touchTap = null; }}
            @click=${(ev) => this._onOptionClick(ev, opt)}
          >${opt}</div>
        `)}
      </div>
    `;
  }

  focus(options) {
    this.renderRoot?.querySelector('input')?.focus(options);
  }

  select() {
    this.renderRoot?.querySelector('input')?.select();
  }

  updated(changed) {
    const items = this._suggestionList;
    if (this._open && !items.length) {
      this._closeMenu();
      return;
    }
    if (this._open && this._activeIndex >= items.length) {
      this._activeIndex = items.length ? 0 : -1;
    }
    if (this._open) {
      this._addMenuListeners();
      if (changed.has('_open') || changed.has('_activeIndex')) this._scrollActiveIntoView();
    } else if (changed.has('_open')) {
      this._removeMenuListeners();
    }
  }

  disconnectedCallback() {
    this._open = false;
    this._activeIndex = -1;
    this._removeMenuListeners();
    super.disconnectedCallback();
  }

  _onInputClick() {
    if (this.disabled || this.readonly) return;
    this._openMenu();
  }

  _onInput(ev) {
    ev.stopPropagation();
    this.value = ev.target.value;
    this._openMenu();
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }

  _onChange(ev) {
    ev.stopPropagation();
    this.value = ev.target.value;
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  _onKeydown(ev) {
    if (this.disabled || this.readonly || ev.isComposing) return;
    const items = this._suggestionList;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this._openMenu();
      if (!items.length) return;
      this._activeIndex = Math.min((this._activeIndex < 0 ? -1 : this._activeIndex) + 1, items.length - 1);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this._openMenu();
      if (!items.length) return;
      this._activeIndex = Math.max((this._activeIndex < 0 ? items.length : this._activeIndex) - 1, 0);
    } else if (ev.key === 'Enter') {
      if (this._open && this._activeIndex >= 0 && items[this._activeIndex] != null) {
        ev.preventDefault();
        this._selectOption(items[this._activeIndex]);
      }
    } else if (ev.key === 'Escape' && this._open) {
      ev.preventDefault();
      this._closeMenu();
    } else if (ev.key === 'Tab') {
      this._closeMenu();
    }
  }

  _openMenu() {
    if (this.disabled || this.readonly) return;
    const items = this._suggestionList;
    if (!items.length) {
      if (this._open) this._closeMenu();
      return;
    }
    const current = String(this.value ?? '');
    const idx = items.indexOf(current);
    this._activeIndex = idx >= 0 ? idx : (this._activeIndex >= 0 && this._activeIndex < items.length ? this._activeIndex : 0);
    this._open = true;
  }

  _closeMenu() {
    this._open = false;
    this._activeIndex = -1;
  }

  _onOptionPointerDown(ev, opt) {
    this._pointer = {
      id: ev.pointerId,
      opt,
      x: ev.clientX,
      y: ev.clientY,
      type: ev.pointerType || 'mouse',
    };
    this._touchTap = null;
    this._suppressClick = false;
    if (this._pointer.type === 'mouse') {
      ev.preventDefault();
      this._pointer = null;
      this._selectOption(opt);
    }
  }

  _onOptionPointerUp(ev) {
    const start = this._pointer;
    this._pointer = null;
    if (!start || start.type === 'mouse') return;
    if (start.id != null && ev.pointerId != null && start.id !== ev.pointerId) return;
    const isTap = Math.abs(ev.clientX - start.x) <= 10 && Math.abs(ev.clientY - start.y) <= 10;
    this._touchTap = isTap ? start.opt : null;
    this._suppressClick = !isTap;
  }

  _onOptionClick(ev, opt) {
    ev.preventDefault();
    ev.stopPropagation();
    if (this._suppressClick) {
      this._suppressClick = false;
      this._touchTap = null;
      return;
    }
    const value = this._touchTap || opt;
    this._touchTap = null;
    this._selectOption(value);
  }

  _selectOption(next) {
    const value = next == null ? '' : String(next);
    const input = this.renderRoot?.querySelector('input');
    if (input) input.value = value;
    const changed = value !== String(this.value ?? '');
    this.value = value;
    if (changed) {
      this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
    this._closeMenu();
    input?.focus();
  }

  get _menuEl() {
    return this.renderRoot?.querySelector('.menu') || null;
  }

  _handleDocPointerDown(ev) {
    const path = ev.composedPath();
    if (path.includes(this) || (this._menuEl && path.includes(this._menuEl))) return;
    this._closeMenu();
  }

  _addMenuListeners() {
    if (this._listening) return;
    this._listening = true;
    document.addEventListener('pointerdown', this._onDocPointerDown, true);
  }

  _removeMenuListeners() {
    if (!this._listening) return;
    this._listening = false;
    document.removeEventListener('pointerdown', this._onDocPointerDown, true);
  }

  _scrollActiveIntoView() {
    const menu = this._menuEl;
    const active = menu?.querySelector('.option.active');
    if (!menu || !active) return;
    const menuRect = menu.getBoundingClientRect();
    const optRect = active.getBoundingClientRect();
    if (optRect.bottom > menuRect.bottom) menu.scrollTop += optRect.bottom - menuRect.bottom;
    else if (optRect.top < menuRect.top) menu.scrollTop -= menuRect.top - optRect.top;
  }
}

if (!customElements.get('fcc-combobox')) {
  customElements.define('fcc-combobox', FccCombobox);
}

class FlexCellsCardEditor extends LitElement {
  static properties = { config: {}, hass: {} };

  static styles = css`
    .row { margin-bottom: 16px; }
    fcc-textfield, fcc-combobox, ha-select { width: 100%; box-sizing: border-box; margin-bottom: 8px; min-width: 0; }
    fcc-combobox { overflow: visible; }
    :is(.cols1, .cols2, .cols3, .cols4, .cols21, .cell-grid) > fcc-textfield,
    :is(.cols1, .cols2, .cols3, .cols4, .cols21, .cell-grid) > fcc-combobox,
    :is(.cols1, .cols2, .cols3, .cols4, .cols21, .cell-grid) > ha-select {
      margin-bottom: 0;
    }
    fcc-textfield::part(label),
    fcc-combobox::part(label) {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    input[list], select, .text-input {
      width: 100%; padding: 10px 12px; font-size: 14px;
      border: 1px solid var(--divider-color,#ccc); border-radius: 8px; box-sizing: border-box;
      background: var(--card-background-color, white);
      transition: border 0.2s, box-shadow 0.2s;
    }
    input[list]:focus, select:focus, .text-input:focus {
      border-color: var(--primary-color, #03a9f4);
      outline: none; box-shadow: 0 0 4px rgba(3,169,244,.4);
    }
    .template-editor-frame {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      align-self: stretch;
      box-sizing: border-box;
      resize: vertical;
      overflow: auto;
      min-height: 160px;
      max-height: 85vh;
    }
    .template-editor-frame.card-template {
      height: 420px;
      margin-top: 12px;
    }
    .template-editor-frame.cell-template {
      height: 260px;
      min-height: 120px;
    }
    ha-code-editor {
      --codemirror-keyword: var(--primary-text-color);
      --codemirror-property: var(--primary-text-color);
      --codemirror-variable: var(--primary-text-color);
      --codemirror-variable-2: var(--primary-text-color);
      --codemirror-qualifier: var(--primary-text-color);
      --codemirror-def: var(--primary-text-color);
      --codemirror-number: var(--primary-text-color);
      --codemirror-operator: var(--primary-text-color);
      --codemirror-comment: var(--primary-text-color);
      --codemirror-meta: var(--primary-text-color);
      --codemirror-atom: var(--primary-text-color);
      --codemirror-string: var(--primary-text-color);
      --codemirror-string2: var(--primary-text-color);
    }
    .template-editor-frame ha-code-editor:not(.fullscreen) {
      display: block;
      width: 100%;
      height: 100%;
      min-width: 0;
      overflow: hidden;
    }
    .template-editor-frame:has(> ha-code-editor.fullscreen) {
      overflow: visible;
      resize: none;
    }
    ha-code-editor.fullscreen {
      z-index: 999 !important;
    }
    .cols3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .cols3 > * { min-width: 0; }
    .cols2 > * { min-width: 0; }
    .cols2 {
      /* prevent overflow from MWC internals */
       display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 8px; }
    .cols2 > * { min-width: 0; }
    .option.group .cols1, .option.group .cols2, .option.group .cols3 { width: 100%; }
    .cols1 { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .cols2 > * { min-width: 0; }
    .cols4 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr)); /* było: repeat(4, 1fr) */
      gap: 8px;
    }
    .cols4 > * { min-width: 0; }
    .cols21 { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 8px; }
    .cols21 > * { min-width: 0; }
    .cols2 > * { min-width: 0; }
    .row > .cols1,
    .row > .cols2,
    .row > .cols3,
    .row > .cols4,
    .row > .cols21,
    .chart-overwrite > .cols1 {
      margin-bottom: 8px;
    }
    .chart-line {
      display: grid;
      gap: 8px;
      margin-bottom: 8px;
      padding: 8px;
      border: 1px solid var(--divider-color, #ddd);
      border-radius: 10px;
    }
    .chart-line .inline fcc-textfield { flex: 1 1 auto; min-width: 0; }

    .cell-grid { display: grid; grid-template-columns: 160px minmax(0, 1fr); gap: 8px; align-items: center; margin-bottom: 8px; }
    .cell-grid > * { min-width: 0; max-width: 100%; }
    .cell-wide { grid-template-columns: minmax(0, 1fr); }
    ha-icon-picker, ha-entity-picker { width: 100%; min-width: 0; max-width: 100%; }

    .flex { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .inline { display: inline-flex; align-items: center; gap: 8px; }
    .cols2 > * { min-width: 0; }
    .muted { color: #888; font-size: 12px; margin-top: -4px; margin-bottom: 8px; }
    .muted.after-box { margin-top: 8px; }
    .option-group.freeze-option .muted { margin: 0; }
    .datetime-token-help.no-bottom { margin-bottom: 0; }
    .rulehdr { color: #888; font-size: 12px; margin: 0 0 4px; }
    .mini { width: 140px; padding: 6px 8px; font-size: 13px; margin: 0; }
    .mini-wide { width: 220px; padding: 6px 8px; font-size: 13px; margin: 0; }
    button { padding: 8px 12px; border-radius: 8px; border: 1px solid var(--divider-color, #ddd); background: var(--card-background-color, #fff); cursor: pointer; }

    .options { display: grid; grid-template-columns: 1fr; gap: 8px; margin: 8px 0; }
    .option {
      display: flex; align-items: center; gap: 10px;
      padding: 10px 12px; border: 1px solid var(--divider-color, #ddd);
      border-radius: 10px; background: var(--card-background-color, #fff);
      cursor: pointer; user-select: none;
    }
    .option input { margin: 0; }
    .option.unit { align-items: center; gap: 12px; }
    .option.unit span.label { flex: 0 0 auto; }
    .option.unit fcc-textfield { flex: 1 1 auto; margin: 0; }
    .option.group { display:block; cursor: default; margin-bottom:12px; }
    .option.group.dyn-ref { margin-top: 8px; margin-bottom: 0; }
    .option.full { width: 100%; box-sizing: border-box; }
    .option.option-stack { flex-direction: column; align-items: flex-start; gap: 8px; }
    .option.option-stack label { display: flex; align-items: center; gap: 10px; width: 100%; cursor: pointer; }
    .option.option-stack label span { flex: 1 1 auto; }
    .option.option-stack label + label { margin-top: 4px; }
    .action-sections {
      border: 1px solid var(--divider-color, #ddd);
      border-radius: 10px;
      background: var(--card-background-color, #fff);
      overflow: hidden;
    }
    .action-block {
      padding: 10px 12px;
    }
    .action-block + .action-block {
      border-top: 1px solid var(--divider-color, #e0e0e0);
    }
    .action-confirmation {
      margin-top: 8px;
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
    }
    .action-confirmation .simple-check {
      padding: 0 2px;
    }
    .action-confirmation fcc-textfield {
      margin-bottom: 0;
    }
    .copy-section { display: flex; flex-direction: column; gap: 12px; margin-top: 12px; }
    .copy-group {
      border: 1px solid var(--divider-color, #ddd);
      border-radius: 10px;
      background: var(--card-background-color, #fff);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .copy-group-title { font-weight: 600; font-size: 13px; }
    .copy-group-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
    .muted.copy-summary { margin: 0; }

    .tabs { display: flex; gap: 6px; margin: 8px 0 12px; flex-wrap: wrap; }
    .tab {
      padding: 6px 10px; border-radius: 8px; border: 1px solid var(--divider-color,#ddd);
      background: var(--card-background-color,#fff); cursor: pointer; font-size: 13px;
    }
    .tab.active {
      border-color: var(--primary-color,#03a9f4);
      box-shadow: 0 0 0 2px rgba(3,169,244,0.15);
    }

    .rowbox { touch-action: pan-y; border: 1px solid var(--divider-color, #e0e0e0); border-radius: 10px; background: var(--card-background-color, #fff); overflow: unset; }
    .rowhdr { display: grid; grid-template-columns: auto auto auto 1fr auto; gap: 8px; align-items: center; padding: 10px 8px; border-bottom: 1px solid var(--divider-color, #e0e0e0);
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    }
    .rowhdr.collapsed { border-bottom: none; }

    .handle {
      cursor: grab; padding: 6px 8px; border-radius: 8px;
      border: 1px dashed var(--divider-color, #ddd);
      font-family: system-ui, sans-serif; font-size: 14px; line-height: 1;
      color: var(--primary-text-color, #000);
      touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    }

    .toggle { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--divider-color,#ddd); background: var(--card-background-color,#fff); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-size: 14px; line-height: 1; }
    .title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .preview { color: #777; min-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rowtools { display: inline-flex; gap: 6px; margin-left: auto; }
    .rowtools button { padding: 6px 10px; }
    .rowtools button.danger { color: var(--error-color, #d32f2f); }
    .rowbody { padding: 10px; }

    .dragover { outline: 2px dashed var(--primary-color, #03a9f4); outline-offset: 4px; }

    .colbar { border: 1px solid var(--divider-color, #e0e0e0); border-radius: 10px; background: var(--card-background-color, #fff); margin: 8px 0 12px; overflow: hidden; }
    .colstrip { display: flex; gap: 8px; padding: 8px; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .colchip { display: flex; flex-direction: column; gap: 6px; border: 1px solid var(--divider-color, #e0e0e0); border-radius: 10px; background: var(--card-background-color, #fff); padding: 8px; min-width: 120px; box-sizing: border-box; overflow: hidden; }
    .colchip.is-over { outline: 2px dashed var(--primary-color,#03a9f4); outline-offset: -4px; }

    .chiplabel { font-weight: 600; font-size: 13px; text-align: center; white-space: nowrap; }
    .chiptools { display: flex; gap: 6px; justify-content: center; align-items: center; width: 100%; }
    .chiptools button { display: inline-flex; align-items: center; justify-content: center; padding: 4px 8px; height: 28px; line-height: 1; box-sizing: border-box; flex: 0 0 auto; }
    .chiptools button.danger { color: var(--error-color, #d32f2f); }

    .colhandle {
      margin-top: 4px; height: 24px;
      display: flex; align-items: center; justify-content: center;
      border: 1px dashed var(--divider-color,#ddd); border-radius: 8px;
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #000);
      cursor: grab; user-select: none; touch-action: none;
      padding: 0 6px;
    }
    .colhandle:active { cursor: grabbing; }
    .dots {
      display: grid; grid-template-columns: repeat(5, min-content);
      column-gap: 6px; row-gap: 4px; align-items: center; justify-content: center;
    }
    .dot { width: 2px; height: 2px; border-radius: 50%; background: currentColor; }

    .addrow {
      margin: 6px 0 16px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .addrow button .btn-icon {
      margin-right: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .addrow button.secondary .btn-icon {
      color: var(--secondary-text-color, #888);
    }

    .rowhdr.separator {
      grid-template-columns: auto auto 1fr auto;
    }
    .rowhdr.separator .preview {
      display: none;
    }
    .option-group {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid var(--divider-color, #ddd);
      border-radius: 10px;
      background: var(--card-background-color, #fff);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .option-group label {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      cursor: pointer;
    }
    .option-group label.disabled {
      opacity: 0.6;
      cursor: pointer;
    }
    .option-group input {
      margin: 0;
    }
    .service-id-preview {
      display: block;
      margin: 6px 0 10px;
      padding-left: 2px;
      font-size: 12px;
      font-family: "Roboto Mono", monospace;
      letter-spacing: 0.1px;
      color: var(--secondary-text-color, #666);
      opacity: 0.9;
    }
    .service-id-preview::before {
      content: "• ";
      color: var(--primary-text-color, #444);
      opacity: 0.7;
    }
    .attr-edit-toggle { 
      margin-bottom: 10px;
      margin-top: 10px;
    }
    .attr-edit-fields.disabled { opacity: 0.6; pointer-events: none; }
    @media (max-width: 1100px) {
      .attr-edit-fields .cols2,
      .attr-edit-fields .cols3 {
        grid-template-columns: 1fr;
      }
    }
    .simple-check {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      padding: 0;
      border: none;
      background: transparent;
      cursor: pointer;
    }
    .simple-check input {
      margin: 0;
    }
    .simple-check span {
      font-size: 14px;
    }

    /* Kompaktowe pola: szeroko 2 kolumny, wąsko jedna kolumna */
    .option.group.scale,
    .option.group.camera-size {
      display: grid;
      grid-template-columns: repeat(2, minmax(140px, 1fr));
      gap: 8px 12px;
      padding: 0 !important;
      border: none;
      border-radius: 12px;
      background: var(--card-background-color, #fff);
      margin: 8px 0 0;
    }

    .option.group.scale .label,
    .option.group.scale .muted,
    .option.group.camera-size .label,
    .option.group.camera-size .muted {
      grid-column: 1 / -1;
    }

    .option.group.scale fcc-textfield.mini,
    .option.group.camera-size fcc-textfield.mini {
      width: 100%;
      margin: 0;
      padding: 0;
    }

    @media (max-width: 680px) {
      .cols3, .cols21 { grid-template-columns: 1fr; }
      .cols4 { grid-template-columns: 1fr; }
      .rule-color-row {
        grid-template-columns: 1fr;
        row-gap: 0;
      }
      .rowhdr { gap: 6px; padding: 8px 8px; }
      .handle { padding: 4px 6px; }
      .toggle { width: 28px; height: 28px; }
      .rowtools { gap: 6px; }
      .rowtools button, .chiptools button { padding: 4px 8px; height: 28px; }
      .preview { display: none; }
      .option.group.scale,
      .option.group.camera-size { grid-template-columns: 1fr; }
    }

    .toggle, .rowtools button { display: inline-flex; align-items: center; justify-content: center; line-height: 1; }

    .rowhdr *:not(input):not(textarea):not(select) { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }

    /* Mobile scroll + selection fixes */
    .rowbox, .rowhdr, .rowbody,
    .rowhdr > *:not(.handle),
    .rowbody * { touch-action: pan-y; }
    .handle, .colhandle { touch-action: none; }
    .rowbox *:not(input):not(textarea):not(select):not(fcc-combobox) {
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }
    .rowtools button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
      color: var(--disabled-text-color, var(--secondary-text-color, #999));
      border-color: var(--divider-color, #ddd);
      box-shadow: none;
    }
    .chiptools button:disabled { opacity:.5; cursor:not-allowed; }
  
    .right { display: flex; justify-content: flex-end; }
    .dyn-hint { margin-top: 6px; }
    .option.group .attr-input { margin-top: 8px; margin-bottom: 8px; }
    .option.group button.danger { margin-top: 8px; }
    .option.group button.danger.mini { width: auto; }

    .option.group .mask-input { margin-top: 8px; }
`;

  _isSimpleControlEntity(cell) {
    const id = cell?.value || '';
    // Require entity id present and no attribute override
    if (!id || cell?.attribute) return false;
    const domain = (id.split ? id.split('.')[0] : '');
    const allowed = [
      'input_boolean',
      'switch',
      'input_number',
      'number',
      'input_select',
      'select',
      'input_button',
      'button',
      'input_datetime',
      'datetime',
      'date',
      'time',
      'input_text',
      'text'
    ];
    return allowed.includes(domain);
  }
  _cellShowControlChanged(r, c, e) {
    const val = !!(e?.target?.checked);
    const cell = { ...(this.config?.rows?.[r]?.cells?.[c] || {}) };
    if (val) {
      cell.show_control = true;
    } else {
      delete cell.show_control;
      delete cell.show_control_value_right;
      delete cell.control_value_position;
      delete cell.step_buttons;
      delete cell.step_buttons_position;
      delete cell.show_slider;
    }
    this._writeCell(r, c, cell);
  }

  _isNumberSliderCell(cell) {
    const entityId = cell?.value || '';
    const domain = entityId.split('.')[0];
    if (domain !== 'input_number' && domain !== 'number') return false;
    const modeRaw = this._getStateObject(entityId)?.attributes?.mode;
    const entityMode = typeof modeRaw === 'string' ? modeRaw.trim().toLowerCase() : '';
    return !entityMode || entityMode === 'slider' || entityMode === 'auto';
  }
  _numberControlConfig(cell) {
    const position = this._normalizeAttrSliderValuePosition(cell?.control_value_position);
    return {
      step_buttons: cell?.step_buttons === true,
      step_buttons_position: ['sides', 'left', 'right'].includes(cell?.step_buttons_position)
        ? cell.step_buttons_position
        : 'sides',
      ...(position ? { value_position: position } : {}),
    };
  }
  _cellShowSliderChanged(r, c, e) {
    const show = !!(e?.target?.checked);
    const cell = { ...(this.config?.rows?.[r]?.cells?.[c] || {}) };
    if (show) {
      if (cell.show_slider === undefined) return;
      delete cell.show_slider;
    } else {
      cell.show_slider = false;
      cell.step_buttons = true;
      if (!['sides', 'left', 'right'].includes(cell.step_buttons_position)) {
        cell.step_buttons_position = 'sides';
      }
    }
    this._writeCell(r, c, cell);
  }
  _shownNumberStepLayout(cell) {
    return ['sides', 'left', 'right'].includes(cell?.step_buttons_position)
      ? cell.step_buttons_position
      : 'sides';
  }
  _shownNumberButtonsValue(cell) {
    const position = this._normalizeAttrSliderValuePosition(cell?.control_value_position);
    if (position === 'hidden' || (!position && cell?.show_control_value_right === false)) return 'hidden';
    return 'shown';
  }
  _cellNumberStepLayoutChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const sliderHidden = this._isNumberSliderCell(cell) && cell?.show_slider === false;
    const shown = sliderHidden
      ? this._shownNumberStepLayout(cell)
      : this._shownAttrSliderStepLayout(this._numberControlConfig(cell));
    if (value === shown) return;
    if (value === 'none') {
      if (sliderHidden) return;
      this._patchCell(r, c, { step_buttons: false });
      return;
    }
    if (!['sides', 'left', 'right'].includes(value)) return;
    this._patchCell(r, c, { step_buttons: true, step_buttons_position: value });
  }
  _cellNumberButtonsValueChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    if (value !== 'shown' && value !== 'hidden') return;
    const cell = { ...(this.config?.rows?.[r]?.cells?.[c] || {}) };
    if (value === this._shownNumberButtonsValue(cell)) return;
    if (value === 'hidden') {
      cell.control_value_position = 'hidden';
      cell.show_control_value_right = false;
    } else {
      delete cell.control_value_position;
      cell.show_control_value_right = true;
    }
    this._writeCell(r, c, cell);
  }
  _renderShowControlNumberOptions(r, c, cell, isNumberSlider) {
    const stepLabel = t(this.hass, 'editor.attr_edit_step_buttons_position');
    const valueLabel = t(this.hass, 'editor.attr_edit_value_position');
    if (isNumberSlider && cell?.show_slider === false) {
      const valueShown = this._shownNumberButtonsValue(cell) !== 'hidden';
      return html`
        <label>
          <input type="checkbox"
            .checked=${false}
            @change=${(e) => this._cellShowSliderChanged(r, c, e)} />
          <span>${t(this.hass, 'editor.show_slider')}</span>
        </label>
        <ha-select
          .label=${valueLabel}
          .value=${valueShown ? 'shown' : 'hidden'}
          naturalMenuWidth
          fixedMenuPosition
          .options=${[
            { value: 'shown', label: t(this.hass, 'editor.attr_edit_value_position_visible') },
            { value: 'hidden', label: t(this.hass, 'editor.attr_edit_value_position_hidden') },
          ]}
          @selected=${(e) => this._cellNumberButtonsValueChanged(r, c, e)}
          @closed=${(e) => e.stopPropagation()}>
        </ha-select>
        ${valueShown ? html`
          <ha-select
            .label=${stepLabel}
            .value=${this._shownNumberStepLayout(cell)}
            naturalMenuWidth
            fixedMenuPosition
            .options=${[
              { value: 'sides', label: t(this.hass, 'editor.attr_edit_step_buttons_position_sides') },
              { value: 'left', label: t(this.hass, 'editor.attr_edit_step_buttons_position_left') },
              { value: 'right', label: t(this.hass, 'editor.attr_edit_step_buttons_position_right') },
            ]}
            @selected=${(e) => this._cellNumberStepLayoutChanged(r, c, e)}
            @closed=${(e) => e.stopPropagation()}>
          </ha-select>
        ` : nothing}
      `;
    }
    if (isNumberSlider) {
      const numberConfig = this._numberControlConfig(cell);
      return html`
        <label>
          <input type="checkbox"
            .checked=${true}
            @change=${(e) => this._cellShowSliderChanged(r, c, e)} />
          <span>${t(this.hass, 'editor.show_slider')}</span>
        </label>
        <ha-select
          .label=${stepLabel}
          .value=${this._shownAttrSliderStepLayout(numberConfig)}
          naturalMenuWidth
          fixedMenuPosition
          .options=${[
            { value: 'none', label: t(this.hass, 'editor.attr_edit_step_buttons_position_none') },
            { value: 'sides', label: t(this.hass, 'editor.attr_edit_step_buttons_position_slider_sides') },
            { value: 'left', label: t(this.hass, 'editor.attr_edit_step_buttons_position_slider_left') },
            { value: 'right', label: t(this.hass, 'editor.attr_edit_step_buttons_position_slider_right') },
          ]}
          @selected=${(e) => this._cellNumberStepLayoutChanged(r, c, e)}
          @closed=${(e) => e.stopPropagation()}>
        </ha-select>
        <ha-select
          .label=${valueLabel}
          .value=${this._shownAttrSliderValuePosition(cell, numberConfig)}
          naturalMenuWidth
          fixedMenuPosition
          .options=${this._attrSliderValuePositionOptions(numberConfig)}
          @selected=${(e) => this._cellNumberValuePositionChanged(r, c, e)}
          @closed=${(e) => e.stopPropagation()}>
        </ha-select>
      `;
    }
    return html`
      <ha-select
        .label=${stepLabel}
        .value=${this._shownAttrSliderStepLayout(this._numberControlConfig(cell))}
        naturalMenuWidth
        fixedMenuPosition
        .options=${[
          { value: 'none', label: t(this.hass, 'editor.attr_edit_step_buttons_position_none') },
          { value: 'sides', label: t(this.hass, 'editor.attr_edit_step_buttons_position_field_sides') },
          { value: 'left', label: t(this.hass, 'editor.attr_edit_step_buttons_position_field_left') },
          { value: 'right', label: t(this.hass, 'editor.attr_edit_step_buttons_position_field_right') },
        ]}
        @selected=${(e) => this._cellNumberStepLayoutChanged(r, c, e)}
        @closed=${(e) => e.stopPropagation()}>
      </ha-select>
    `;
  }
  _shownBooleanValuePosition(cell) {
    const position = this._normalizeAttrSliderValuePosition(cell?.control_value_position);
    if (position === 'slider_left' || position === 'buttons_left') return 'slider_left';
    if (position === 'slider_right' || position === 'buttons_right') return 'slider_right';
    return 'hidden';
  }
  _cellBooleanValuePositionChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    if (!['slider_right', 'slider_left', 'hidden'].includes(value)) return;
    const cell = { ...(this.config?.rows?.[r]?.cells?.[c] || {}) };
    if (value === this._shownBooleanValuePosition(cell)) return;
    if (value === 'hidden') delete cell.control_value_position;
    else cell.control_value_position = value;
    this._writeCell(r, c, cell);
  }
  _renderShowControlBooleanOptions(r, c, cell) {
    return html`
      <ha-select
        .label=${t(this.hass, 'editor.attr_edit_value_position')}
        .value=${this._shownBooleanValuePosition(cell)}
        naturalMenuWidth
        fixedMenuPosition
        .options=${this._attrSimpleValuePositionOptions('switch')}
        @selected=${(e) => this._cellBooleanValuePositionChanged(r, c, e)}
        @closed=${(e) => e.stopPropagation()}>
      </ha-select>
    `;
  }
  _cellNumberValuePositionChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    if (!this._normalizeAttrSliderValuePosition(value)) return;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._numberControlConfig(cell);
    if (current.value_position === value) return;
    if (value === this._shownAttrSliderValuePosition(cell, current)) return;
    this._patchCell(r, c, {
      show_control_value_right: value !== 'hidden',
      control_value_position: value,
    });
  }

  _defaultRowCss() {
    return `tr {\n   background-color: yellow;\n   border: 2px dashed red;\n}\n`;
  }

  _defaultCellCss() {
    return `th, td {\n   background-color: yellow;\n   border: 2px dashed red;\n}\n`;
  }

  _toggleRowCustomCss(rIdx, e) {
    const enabled = !!(e?.target?.checked);
    const row = this.config?.rows?.[rIdx] || {};
    const currentCss = typeof row.custom_css === 'string' ? row.custom_css : '';
    const cssValue = currentCss && currentCss.trim() ? currentCss : this._defaultRowCss();
    if (enabled) {
      this._patchRow(rIdx, { custom_css_enabled: true, custom_css: cssValue });
    } else {
      this._patchRow(rIdx, { custom_css_enabled: false });
    }
  }

  _updateRowCustomCss(rIdx, e) {
    const value = e?.target?.value ?? '';
    this._patchRow(rIdx, { custom_css: value });
  }

  _toggleCellCustomCss(r, c, e) {
    const enabled = !!(e?.target?.checked);
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const currentCss = typeof cell.custom_css === 'string' ? cell.custom_css : '';
    const cssValue = currentCss && currentCss.trim() ? currentCss : this._defaultCellCss();
    if (enabled) {
      this._patchCell(r, c, { custom_css_enabled: true, custom_css: cssValue });
    } else {
      this._patchCell(r, c, { custom_css_enabled: false });
    }
  }

  _updateCellCustomCss(r, c, e) {
    const value = e?.target?.value ?? '';
    this._patchCell(r, c, { custom_css: value });
  }

  _toggleCellCustomTemplate(r, c, e) {
    const enabled = !!(e?.target?.checked);
    const patch = { custom_template_enabled: enabled };
    if (!enabled) patch.custom_template_html = undefined;
    this._patchCell(r, c, patch);
  }

  _updateCellCustomTemplate(r, c, e) {
    const value = e?.target?.value ?? '';
    this._patchCell(r, c, { custom_template_html: value });
  }

  _renderCodeEditor(size, value, commit) {
    const card = size === 'card';
    const current = value || '';
    if (customElements.get('ha-code-editor')) {
      return html`
        <div class=${card ? 'template-editor-frame card-template' : 'template-editor-frame cell-template'}>
          <ha-code-editor
            .hass=${this.hass}
            .value=${current}
            .autocompleteEntities=${true}
            .linewrap=${true}
            @value-changed=${(e) => {
              e.stopPropagation();
              const next = e.detail?.value ?? '';
              if (next === current) return;
              commit(next);
            }}
          ></ha-code-editor>
        </div>
      `;
    }
    return html`
      <textarea
        class="text-input"
        rows=${card ? '8' : '5'}
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        style=${card
          ? 'margin-top:12px; min-height:160px; height:420px; resize:vertical;'
          : 'width:100%; box-sizing:border-box; font-family:monospace; min-height:120px; height:260px; resize:vertical;'}
        .value=${current}
        @input=${(e) => commit(e.target?.value ?? '')}
      ></textarea>
    `;
  }

  updated(changed) {
    super.updated(changed);
    this._fitTemplateCodeEditors();
  }

  async _fitTemplateCodeEditors() {
    const editors = [...(this.renderRoot?.querySelectorAll('ha-code-editor') || [])];
    await Promise.all(editors.map((editor) => editor.updateComplete));
    if (!this.isConnected) return;
    editors.forEach((editor) => this._fitCodeEditorSurface(editor));
  }

  _fitCodeEditorSurface(editor) {
    const surface = editor.codemirror?.dom;
    if (!surface) return;
    const fullscreen = editor.classList.contains('fullscreen');
    const height = fullscreen ? '' : '100%';
    const width = fullscreen ? '' : '100%';
    if (surface.style.height !== height) surface.style.height = height;
    if (surface.style.width !== width) surface.style.width = width;
    if (editor._fccFullscreenWatch) return;
    editor._fccFullscreenWatch = true;
    const observer = new MutationObserver(() => this._fitCodeEditorSurface(editor));
    observer.observe(editor, { attributes: true, attributeFilter: ['class'] });
    editor._fccFullscreenObserver = observer;
    this._bindCodeEditorTooltipFlip(editor);
  }

  _bindCodeEditorTooltipFlip(editor) {
    if (editor._fccTooltipFlip) return;
    const root = editor.shadowRoot;
    if (!root) return;
    editor._fccTooltipFlip = true;
    const flip = () => this._flipCodeEditorTooltips(editor);
    const observer = new MutationObserver(flip);
    if (root) {
      observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class'] });
    }
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    editor._fccTooltipObserver = observer;
  }

  _flipCodeEditorTooltips(editor) {
    if (!editor.matches(':focus-within')) return;
    const root = editor.shadowRoot;
    const host = editor.getBoundingClientRect();
    const limit = Math.min(host.bottom, window.innerHeight - 8);
    const seen = new Set();
    const tips = [];
    const collect = (node) => {
      node?.querySelectorAll?.('.cm-tooltip-autocomplete')?.forEach((tip) => {
        if (seen.has(tip)) return;
        seen.add(tip);
        tips.push(tip);
      });
    };
    collect(root);
    if (!tips.length) collect(document);
    tips.forEach((tip) => {
      const rect = tip.getBoundingClientRect();
      if (rect.height < 2 || rect.left >= host.right || rect.right <= host.left) return;
      const placed = `${tip.style.top}|${tip.style.left}`;
      if (tip.dataset.fccFlip === placed) return;
      const outside = rect.bottom - limit;
      const aboveTop = rect.top - rect.height - 6;
      if (outside < 12 || aboveTop < 8) {
        if (tip.dataset.fccFlip) {
          tip.style.transform = '';
          delete tip.dataset.fccFlip;
        }
        return;
      }
      if (!tip._fccStyleWatch) {
        tip._fccStyleWatch = true;
        const watch = new MutationObserver(() => this._flipCodeEditorTooltips(editor));
        watch.observe(tip, { attributes: true, attributeFilter: ['style'] });
      }
      tip.dataset.fccFlip = placed;
      tip.style.transform = 'translateY(calc(-100% - 6px))';
    });
  }

  constructor() {
    super();
    this.config = {
      rows: [],
      column_count: 2,
      card_padding: '',
      overflow_x: true,
      header_from_first_row: false,
      freeze_header: false,
      freeze_first_column: false,
      max_height: '',
      zebra: false,
      narrow_breakpoint: '',
      text_size: '',
      cell_padding: { top: 4, right: 0, bottom: 4, left: 0 },
      custom_template_enabled: false,
      custom_template_html: ''
    };
    this._activeTabs = {};
    this._clipboardCell = this._createClipboardBucket();
    this._clipboardRow = this._createClipboardBucket();
    this._collapsed = [];
    this._dragIndex = null;
    this._dragOverIndex = null;

    this._fullCells = []; // bufor pełnych komórek

    // DnD kolumn
    this._colDragFrom = null;
    this._colDragOver = null;
    this._colDragActive = false;
    this._boundPointerMove = (e)=>this._onColPointerMove(e);
    this._boundPointerUp = (e)=>this._onColPointerUp(e);

    // DnD wierszy (bez autoscrolla)
    this._rowDragFrom = null;
    this._rowDragActive = false;
    this._boundRowPointerMove = (e)=>this._onRowPointerMove(e);
    this._boundRowPointerUp = (e)=>this._onRowPointerUp(e);

    this._isTouchDevice =
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints || 0) > 0;
    this._preventContextMenu = (ev)=>{ try { ev.preventDefault(); } catch(_) {} };
    this._boundRowPointerCancel = (e)=>this._onRowPointerCancel?.(e);
    this._boundColPointerCancel = (e)=>this._onColPointerCancel?.(e);
    this._registryConnection = null;
    this._registryData = null;
    this._registryLoadPromise = null;
    this._registrySource = null;
    this._codeEditorWait = false;
  }

  connectedCallback() {
    super.connectedCallback();
    if (customElements.get('ha-code-editor') || this._codeEditorWait) return;
    this._codeEditorWait = true;
    customElements.whenDefined('ha-code-editor').then(() => {
      if (this.isConnected) this.requestUpdate();
    });
  }

  disconnectedCallback() {
    this.renderRoot?.querySelectorAll('ha-code-editor').forEach((editor) => {
      editor._fccFullscreenObserver?.disconnect();
      editor._fccTooltipObserver?.disconnect();
    });
    super.disconnectedCallback();
  }
  /* === Attribute suggestions helpers === */
  _getStateObject(entityId) {
    if (!entityId) return undefined;
    return this.hass?.states?.[entityId];
  }

  _ensureRegistryData() {
    return ensureHomeAssistantRegistryData(this);
  }

  _resolveRegistryMeta(stateObjOrEntityId, load = false) {
    const registryData = load ? this._ensureRegistryData() : this._registryData;
    return resolveEntityRegistryMeta(registryData, stateObjOrEntityId);
  }

  _buildEntityValueTree(stateObj, includeRegistry = false) {
    if (!stateObj) return {};
    const attrs = stateObj.attributes || {};
    const registry = this._resolveRegistryMeta(stateObj, includeRegistry);
    const tree = {
      ...attrs,
      attributes: attrs,
      entity_id: stateObj.entity_id,
      state: stateObj.state,
      last_changed: stateObj.last_changed,
      last_updated: stateObj.last_updated,
      entity_registry: registry.entity_registry,
      device: registry.device,
      device_id: registry.device_id,
      device_name: registry.device_name,
      area: registry.area,
      area_id: registry.area_id,
      area_name: registry.area_name,
    };
    if (stateObj.context !== undefined) tree.context = stateObj.context;
    Object.defineProperty(tree, '__fcc_registry_included', {
      value: includeRegistry || !!this._registryData,
      enumerable: false,
    });
    return tree;
  }

  _resolveEntityValue(stateObj, path) {
    if (!stateObj || !path) return undefined;
    const tree = this._buildEntityValueTree(stateObj, metadataPathNeedsRegistry(path));
    return this._resolvePath(tree, path);
  }

  _getEntityAttributesObject(rIdx, cIdx) {
    try {
      const id = this.config?.rows?.[rIdx]?.cells?.[cIdx]?.value;
      const st = this._getStateObject(id);
      return this._buildEntityValueTree(st, true);
    } catch (_) { return {}; }
  }


  _resolvePath(obj, path) {
    if (!obj) return undefined;
    const parts = String(path || "").replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
    let cur = obj;
    for (const raw of parts) {
      const key = (Array.isArray(cur) && /^\d+$/.test(raw)) ? Number(raw) : raw;
      if (cur == null || typeof cur !== 'object' || !(key in cur)) return undefined;
      cur = cur[key];
    }
    return cur;
  }

  _listKeys(node) {
    if (node == null) return [];
    if (Array.isArray(node)) return node.map((_, i) => String(i));
    if (typeof node === 'object') return Object.keys(node);
    return [];
  }

  _buildAttrSuggestions(rIdx, cIdx, inputValue) {
    const tree = this._getEntityAttributesObject(rIdx, cIdx) || {};
    const val = String(inputValue || '');
    if (val === '') return Object.keys(tree).sort();
    const norm = val.replace(/\[(\d+)\]/g, '.$1');
    const parts = norm.split('.');
    const endsWithDot = norm.endsWith('.');
    const last = endsWithDot ? '' : parts[parts.length - 1];
    const basePath = parts.length > 1 ? parts.slice(0, -1).join('.') : '';
    let node = tree;
    if (parts.length > 1) {
      node = this._resolvePath(tree, parts.slice(0, -1).join('.'));
      if (node === undefined) return [];
    }
    const children = this._listKeys(node).sort();
    const filtered = last ? children.filter(k => k.startsWith(last)) : children;
    return filtered.map(k => (basePath ? basePath + '.' : '') + k);
  }


  _buildAttrSuggestionsForEntity(entityId, inputValue) {
    const tree = this._buildEntityValueTree(this._getStateObject(entityId), true);
    const val = String(inputValue || '');
    if (val === '') return Object.keys(tree || {}).sort();
    const norm = val.replace(/\[(\d+)\]/g, '.$1');
    const parts = norm.split('.');
    const endsWithDot = norm.endsWith('.');
    const last = endsWithDot ? '' : parts[parts.length - 1];
    const basePath = parts.length > 1 ? parts.slice(0, -1).join('.') : '';
    let node = tree;
    if (parts.length > 1) {
      node = this._resolvePath(tree, parts.slice(0, -1).join('.'));
      if (node === undefined) return [];
    }
    const children = this._listKeys(node).sort();
    const filtered = last ? children.filter(k => k.startsWith(last)) : children;
    return filtered.map(k => (basePath ? basePath + '.' : '') + k);
  }

  _chartAttrSuggestionRank(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return 0;
    if (typeof val === 'string') {
      const text = val.trim().replace(',', '.');
      if (text && text !== 'unavailable' && text !== 'unknown' && text !== 'none' && text !== 'null') {
        if (Number.isFinite(Number(text)) || /-?\d+(?:\.\d+)?/.test(text)) return 0;
      }
      return 2;
    }
    if (val === null || (val && typeof val === 'object')) return 1;
    return 2;
  }

  _buildChartAttrSuggestions(entityId, inputValue) {
    const attrs = this._getStateObject(entityId)?.attributes;
    if (!attrs || typeof attrs !== 'object') return [];
    let val = String(inputValue || '');
    if (val.startsWith('attributes.')) val = val.slice('attributes.'.length);
    const sortKeys = (node, keys) => {
      if (Array.isArray(node)) return keys;
      return keys.slice().sort((a, b) => {
        const ra = this._chartAttrSuggestionRank(node?.[a]);
        const rb = this._chartAttrSuggestionRank(node?.[b]);
        if (ra !== rb) return ra - rb;
        return a.localeCompare(b);
      });
    };
    if (val === '') return sortKeys(attrs, Object.keys(attrs));
    const norm = val.replace(/\[(\d+)\]/g, '.$1');
    const parts = norm.split('.');
    const endsWithDot = norm.endsWith('.');
    const last = endsWithDot ? '' : parts[parts.length - 1];
    const basePath = parts.length > 1 ? parts.slice(0, -1).join('.') : '';
    let node = attrs;
    if (parts.length > 1) {
      node = this._resolvePath(attrs, parts.slice(0, -1).join('.'));
      if (node === undefined) return [];
    }
    const children = sortKeys(node, this._listKeys(node));
    const filtered = last ? children.filter((k) => k.startsWith(last)) : children;
    return filtered.map((k) => (basePath ? `${basePath}.` : '') + k);
  }

  _listServiceNames() {
    const services = this.hass?.services || {};
    const result = [];
    Object.keys(services).forEach((domain) => {
      const svc = services[domain];
      if (!svc || typeof svc !== 'object') return;
      Object.keys(svc).forEach((name) => result.push(`${domain}.${name}`));
    });
    return result.sort();
  }

  _listServiceFields(serviceId) {
    const svc = typeof serviceId === 'string' ? serviceId.trim() : '';
    if (!svc || !svc.includes('.')) return [];
    const [domain, name] = svc.split('.', 2);
    const serviceObj = this.hass?.services?.[domain]?.[name];
    const fields = serviceObj?.fields;
    if (!fields || typeof fields !== 'object') return [];
    return Object.keys(fields).sort();
  }

  async _ensureEntityPickerLoaded() {
    try {
      if (!customElements.get("ha-entity-picker")) {
        const helpers = await (window.loadCardHelpers ? window.loadCardHelpers() : undefined);
        if (helpers) {
          const ent = await helpers.createCardElement({ type: "entities", entities: [] });
          if (ent?.constructor?.getConfigElement) await ent.constructor.getConfigElement();
        }
      }
    } catch (_e) {}
  }
  async _ensureServicePickerLoaded() {
    try {
      if (!customElements.get("ha-service-picker")) {
        const helpers = await (window.loadCardHelpers ? window.loadCardHelpers() : undefined);
        if (helpers) {
          const el = await helpers.createCardElement({ type: "entities", entities: [] });
          if (el?.constructor?.getConfigElement) await el.constructor.getConfigElement();
        }
      }
    } catch (_e) {}
  }

  _clone(x){
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map((item) => this._clone(item));
    const out = {};
    Object.keys(x).forEach((key) => {
      out[key] = this._clone(x[key]);
    });
    return out;
  }

  _createClipboardBucket(){
    return { full: null, appearance: null, rules: null, actions: null };
  }

  _defaultSeparator() {
    return {
      color: '#d0d7de',
      background: '',
      style: 'solid',
      thickness: 1,
      length: '100%',
      align: 'stretch',
      opacity: 1,
      margin_top: 0,
      margin_bottom: 0,
    };
  }

  _firstNonSeparatorRowIndex() {
    const rows = this.config?.rows || [];
    for (let i = 0; i < rows.length; i += 1) {
      if ((rows[i]?.type || '') !== 'separator') return i;
    }
    return -1;
  }

  _isHeaderRowIndex(idx) {
    if (!this.config?.header_from_first_row) return false;
    const first = this._firstNonSeparatorRowIndex();
    return first !== -1 && idx === first;
  }

  _displayRowNumber(idx) {
    const rows = this.config?.rows || [];
    let count = 0;
    for (let i = 0; i <= idx; i += 1) {
      if ((rows[i]?.type || '') !== 'separator') count += 1;
    }
    return count;
  }

  setConfig(config) {
    const fallbackCount = (() => {
      if (!Array.isArray(config.rows)) return 1;
      for (const row of config.rows) {
        if (Array.isArray(row?.cells) && row.cells.length) return row.cells.length;
      }
      return 1;
    })();

    const columnCount =
      Number.isInteger(config.column_count) && config.column_count > 0
        ? config.column_count
        : fallbackCount;

    const defaultPad = { top: 4, right: 0, bottom: 4, left: 0 };
    const cell_padding = { ...defaultPad, ...(config.cell_padding || {}) };
    const normalizedRows = (config.rows || []).map((r) => this._ensureCells(r, columnCount));

    if (!Array.isArray(this._fullCells) || this._fullCells.length === 0) {
      this._fullCells = normalizedRows.map(r => r.cells.map(c => this._clone(c)));
    } else {
      const newLen = normalizedRows.length;
      const oldLen = this._fullCells.length;
      if (newLen > oldLen) {
        for (let i = oldLen; i < newLen; i++) this._fullCells.push((normalizedRows[i]?.cells || []).map(c => this._clone(c)));
      } else if (newLen < oldLen) {
        this._fullCells.length = newLen;
      }
      for (let i = 0; i < newLen; i++) {
        const incoming = normalizedRows[i]?.cells || [];
        const full = Array.isArray(this._fullCells[i]) ? this._fullCells[i] : [];
        const maxCols = Math.max(full.length, incoming.length);
        const merged = new Array(maxCols);
        for (let c = 0; c < maxCols; c++) merged[c] = full[c] || (incoming[c] && this._clone(incoming[c])) || undefined;
        this._fullCells[i] = merged;
      }
    }

    const newTabs = {};
    normalizedRows.forEach((_, i) => newTabs[i] = Math.min(this._activeTabs[i] || 0, columnCount - 1));

    let collapsed = this._collapsed;
    if (!Array.isArray(collapsed) || collapsed.length !== normalizedRows.length) {
      collapsed = Array.from({ length: normalizedRows.length }, () => true);
    }

    const customTemplateEnabled = !!config.custom_template_enabled;
    const customTemplateHtml = typeof config.custom_template_html === 'string' ? config.custom_template_html : '';

    this.config = {
      ...this.config,
      ...config,
      column_count: columnCount,
      rows: normalizedRows,
      cell_padding,
      custom_template_enabled: customTemplateEnabled,
      custom_template_html: customTemplateHtml,
    };
    this._activeTabs = newTabs;
    this._collapsed = collapsed;
  }

  getConfig() { return this.config; }
  _fireConfigChanged() { this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: this.config }, bubbles: true, composed: true })); }

  _ensureCells(row, count) {
    if ((row?.type || '') === 'separator') {
      const defaults = this._defaultSeparator();
      return { ...row, type: 'separator', separator: { ...defaults, ...(row?.separator || {}) }, cells: [] };
    }
    const cells = Array.isArray(row?.cells) ? [...row.cells] : [];
    for (let i = cells.length; i < count; i++) cells.push({ type: 'string', value: '', align: 'right' });
    if (cells.length > count) cells.length = count;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i] || {};
      if (!c.align) c.align = 'right';
      if (c.type === 'entity' && c.use_entity_unit === undefined) c.use_entity_unit = true;
      cells[i] = c;
    }
    return { ...row, cells };
  }

  _upd(k,v){ this.config = { ...this.config, [k]: v }; this._fireConfigChanged(); }
  _toggle(k,e){ this._upd(k, !!e.target.checked); }
  _parseCsvList(s){ return s.split(',').map(x=>x.trim()).filter(Boolean); }
  _parseCsvIntList(s){ return s.split(',').map(x=>parseInt(x.trim())).filter(n=>Number.isInteger(n)&&n>0); }

  _inputNumberAllowEmpty(k, e) {
    const raw = (e.target.value ?? '').trim();
    if (raw === '') { this._upd(k, ''); return; }
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) this._upd(k, n);
  }

  _updateTextSize(e){ const v=(e.target.value||'').trim(); this._upd('text_size', v||''); }
  _updateCardPadding(e){ this._inputNumberAllowEmpty('card_padding', e); }
  _updateMaxHeight(e){ const v=(e.target.value||'').trim(); this._upd('max_height', v||''); }
  _toggleCustomTemplate(e){
    this.config = { ...this.config, custom_template_enabled: !!e.target.checked };
    this._fireConfigChanged();
  }
  _updateCustomTemplateHtml(e){
    const val = e.target?.value ?? '';
    this.config = { ...this.config, custom_template_html: val };
    this._fireConfigChanged();
  }

  _updateColumnCount(e){
    let value=parseInt(e.target.value,10);
    if(!Number.isInteger(value) || value<1) return;
    const ensured = (this.config.rows||[]).map(r => this._ensureCells(r, value));
    const restored = ensured.map((r, i) => {
      const full = this._fullCells?.[i] || [];
      const cells = r.cells.slice(0, value);
      for (let c = 0; c < value; c++) if (full[c]) cells[c] = this._clone(full[c]);
      return { ...r, cells };
    });
    const tabs = {}; restored.forEach((_, i) => tabs[i] = Math.min(this._activeTabs[i] || 0, value - 1));
    this.config={...this.config, column_count:value, rows: restored};
    this._activeTabs=tabs;
    this._fireConfigChanged();
  }

  _updateCellPadding(side,e){
    const raw=(e.target.value??'').trim();
    const cp={...(this.config.cell_padding||{})};
    if (raw==='') { cp[side] = (side==='top'||side==='bottom') ? 4 : 0; }
    else {
      const n=parseInt(raw,10);
      if (Number.isFinite(n)) cp[side]=n;
    }
    this._upd('cell_padding',cp);
  }

  _updateBreakpoint(e){ this._inputNumberAllowEmpty('narrow_breakpoint', e); }

  /* ==== DnD kolumn (jak wcześniej) ==== */
  __mapIndexAfterMove(oldIndex, from, to){
    if (from === to) return oldIndex;
    if (to > from) {
      if (oldIndex === from) return to;
      if (oldIndex > from && oldIndex <= to) return oldIndex - 1;
      return oldIndex;
    } else {
      if (oldIndex === from) return to;
      if (oldIndex >= to && oldIndex < from) return oldIndex + 1;
      return oldIndex;
    }
  }
  __buildIndexMap(length, from, to){
    if (!Number.isInteger(length) || length <= 0) return null;
    const map = new Map();
    for (let i = 0; i < length; i += 1) {
      map.set(i, this.__mapIndexAfterMove(i, from, to));
    }
    return map;
  }
  __buildIndexMapAfterDelete(length, removedIdx){
    if (!Number.isInteger(length) || length <= 0 || removedIdx < 0 || removedIdx >= length) return null;
    const map = new Map();
    const maxIndexAfter = Math.max(0, length - 2); // last valid index after removal
    for (let i = 0; i < length; i += 1) {
      let mapped;
      if (i <= removedIdx) {
        mapped = removedIdx === length - 1 ? Math.min(i, maxIndexAfter) : i;
      } else {
        mapped = i - 1;
      }
      map.set(i, mapped);
    }
    return map;
  }
  __templateRowOrderList(rows){
    const out = [];
    let order = 0;
    (rows || []).forEach((r) => {
      const isSeparator = (r?.type || '') === 'separator';
      if (isSeparator) return;
      order += 1;
      out.push({ row: r, order });
    });
    return out;
  }
  __buildRowOrderMap(beforeRows, afterRows){
    const before = this.__templateRowOrderList(beforeRows);
    const after = this.__templateRowOrderList(afterRows);
    const map = new Map();
    before.forEach((entry) => {
      const found = after.find((a) => a.row === entry.row);
      if (!found) return;
      map.set(entry.order - 1, found.order - 1); // store zero-based
    });
    return map;
  }
  __updateFccTemplateHtml(raw, rowMap, colMap){
    const hasRowMap = rowMap instanceof Map && rowMap.size > 0;
    const hasColMap = colMap instanceof Map && colMap.size > 0;
    if (typeof raw !== 'string' || (!hasRowMap && !hasColMap)) return raw;
    const tagRegex = /<fcc\b[^>]*\/>/gi;
    return raw.replace(tagRegex, (full) => {
      const match = full.match(/<fcc\b([^>]*)\/>/i);
      if (!match) return full;
      const attrs = match[1] || '';
      let newAttrs = attrs;
      if (hasRowMap) {
        newAttrs = newAttrs.replace(/(\brow\s*=\s*)(['"])(\d+)(\2)/i, (m, prefix, quote, numStr) => {
          const oldNum = parseInt(numStr, 10);
          if (!Number.isFinite(oldNum)) return m;
          const mapped = rowMap.get(oldNum - 1);
          if (mapped === undefined) return m;
          const next = mapped + 1;
          return next === oldNum ? m : `${prefix}${quote}${next}${quote}`;
        });
      }
      if (hasColMap) {
        newAttrs = newAttrs.replace(/(\bcol\s*=\s*)(['"])(\d+)(\2)/i, (m, prefix, quote, numStr) => {
          const oldNum = parseInt(numStr, 10);
          if (!Number.isFinite(oldNum)) return m;
          const mapped = colMap.get(oldNum - 1);
          if (mapped === undefined) return m;
          const next = mapped + 1;
          return next === oldNum ? m : `${prefix}${quote}${next}${quote}`;
        });
      }
      if (newAttrs === attrs) return full;
      return full.replace(attrs, newAttrs);
    });
  }
  __updateFccTemplatesAfterMove({ rows, fullCells, rowMap, colMap }){
    const hasRowMap = rowMap instanceof Map && rowMap.size > 0;
    const hasColMap = colMap instanceof Map && colMap.size > 0;
    if (!hasRowMap && !hasColMap) {
      return { rows, fullCells, customTemplateHtml: this.config?.custom_template_html };
    }
    const updateHtml = (value) => this.__updateFccTemplateHtml(value, rowMap, colMap);
    let customTemplateHtml = this.config?.custom_template_html;
    const updatedCardTpl = updateHtml(customTemplateHtml);
    if (updatedCardTpl !== customTemplateHtml) customTemplateHtml = updatedCardTpl;

    const updatedRows = Array.isArray(rows) ? rows.map((row) => {
      const cells = Array.isArray(row?.cells) ? row.cells : null;
      let rowChanged = false;
      const newCells = cells ? cells.map((cell) => {
        if (!cell || typeof cell.custom_template_html !== 'string') return cell;
        const updated = updateHtml(cell.custom_template_html);
        if (updated === cell.custom_template_html) return cell;
        rowChanged = true;
        return { ...cell, custom_template_html: updated };
      }) : cells;
      return rowChanged ? { ...row, cells: newCells } : row;
    }) : rows;

    const updatedFull = Array.isArray(fullCells) ? fullCells.map((rowArr) => {
      if (!Array.isArray(rowArr)) return rowArr;
      let changed = false;
      const mapped = rowArr.map((cell) => {
        if (!cell || typeof cell.custom_template_html !== 'string') return cell;
        const updated = updateHtml(cell.custom_template_html);
        if (updated === cell.custom_template_html) return cell;
        changed = true;
        return { ...cell, custom_template_html: updated };
      });
      return changed ? mapped : rowArr;
    }) : fullCells;

    return { rows: updatedRows, fullCells: updatedFull, customTemplateHtml };
  }
  __reorderColumn(from, to){
    const count = this.config.column_count || 1;
    if (from === null || to === null || from < 0 || to < 0 || from >= count || to >= count || from === to) return;
    const colMap = this.__buildIndexMap(count, from, to);
    const rows = (this.config.rows || []).map(r=>{
      const cells=[...(r.cells||[])];
      const [m]=cells.splice(from,1);
      cells.splice(to,0,m);
      return { ...r, cells };
    });
    if (Array.isArray(this._fullCells) && this._fullCells.length === rows.length) {
      this._fullCells = this._fullCells.map(arr => {
        const a=[...arr]; const [m]=a.splice(from,1); a.splice(to,0,m); return a;
      });
    }
    let widths = this.config.column_widths;
    if (Array.isArray(widths) && widths.length){ widths=[...widths]; const [w]=widths.splice(from,1); widths.splice(to,0,w); }
    let hide = this.config.hide_on_narrow;
    if (Array.isArray(hide) && hide.length){
      hide = hide.map(v => this.__mapIndexAfterMove(v-1, from, to) + 1).filter((v,i,self)=> self.indexOf(v)===i).sort((a,b)=>a-b);
    }
    let sortCols = this.config.sort_columns;
    if (Array.isArray(sortCols) && sortCols.length){
      sortCols = sortCols
        .map((v)=> this.__mapIndexAfterMove((v||0)-1, from, to) + 1)
        .filter((v)=> Number.isInteger(v) && v>=1 && v<=count)
        .filter((v, idx, arr)=> arr.indexOf(v)===idx);
    }
    const tabs = {}; rows.forEach((_, ri) => { const cur=this._activeTabs[ri]||0; tabs[ri] = this.__mapIndexAfterMove(cur, from, to); });
    const updated = this.__updateFccTemplatesAfterMove({ rows, fullCells: this._fullCells, rowMap: null, colMap });
    this._fullCells = updated.fullCells;
    this.config = { ...this.config, rows: updated.rows, column_widths: widths, hide_on_narrow: hide, custom_template_html: updated.customTemplateHtml, sort_columns: sortCols };
    this._activeTabs = tabs;
    this._fireConfigChanged();
  }
  _moveColumn(i, d){ this.__reorderColumn(i, i+d); }
  _deleteColumn(idx){
    const count=this.config.column_count||1; if(count<=1) return;
    const newCount=count-1;
    const colMap = this.__buildIndexMapAfterDelete(count, idx);
    const rows=(this.config.rows||[]).map(r=>{
      const cells=[...r.cells]; cells.splice(idx,1);
      while(cells.length<newCount) cells.push({ type:'string', value:'', align:'right' });
      return { ...r, cells };
    });
    if (Array.isArray(this._fullCells) && this._fullCells.length === rows.length)
      this._fullCells = this._fullCells.map(a=>{ const b=[...a]; b.splice(idx,1); return b; });
    let widths=this.config.column_widths; if(Array.isArray(widths)&&widths.length){ widths=[...widths]; widths.splice(idx,1); }
    let hide=this.config.hide_on_narrow;
    if(Array.isArray(hide)&&hide.length){
      hide=hide.filter(v=>v!==idx+1).map(v=> v>idx+1 ? v-1 : v).filter((v,i,self)=> self.indexOf(v)===i).sort((a,b)=>a-b);
    }
    let sortCols = this.config.sort_columns;
    if (Array.isArray(sortCols) && sortCols.length){
      sortCols = sortCols
        .map((v)=>{
          const zero = (v||0)-1;
          if (zero < 0 || zero >= count) return null;
          const mapped = colMap?.get(zero);
          return (mapped !== undefined && mapped !== null) ? mapped + 1 : null;
        })
        .filter((v)=> Number.isInteger(v) && v>=1 && v<=newCount)
        .filter((v, idx, arr)=> arr.indexOf(v)===idx);
    }
    const tabs={}; rows.forEach((_,ri)=>{ const cur=this._activeTabs[ri]||0; tabs[ri]=Math.min(cur, newCount-1); });
    const updated = this.__updateFccTemplatesAfterMove({ rows, fullCells: this._fullCells, rowMap: null, colMap });
    this._fullCells = updated.fullCells;
    this.config={...this.config, rows: updated.rows, column_count:newCount, column_widths: widths, hide_on_narrow: hide, sort_columns: sortCols, custom_template_html: updated.customTemplateHtml};
    this._activeTabs=tabs; this._fireConfigChanged();
  }
  _onColDragStart(i, e){ this._colDragFrom = i; this._colDragOver = i; this._colDragActive = true; try { e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain', String(i)); } catch {} this.requestUpdate(); }
  _onColDragOver(i, e){ e.preventDefault(); this._colDragOver = i; this.requestUpdate(); this._autoScrollColstrip(e.clientX); }
  _onColDragLeave(i,_e){ if(this._colDragOver===i){ this._colDragOver=null; this.requestUpdate(); } }
  _onColDrop(i,e){ e.preventDefault(); this.__reorderColumn(this._colDragFrom, i); this._colDragFrom=null; this._colDragActive=false; this._colDragOver=null; }
  _onColDragEnd(){ this._colDragFrom=null; this._colDragActive=false; this._colDragOver=null; }
  _onColPointerDown(i,e){
    if (e.pointerType!=='touch' && e.pointerType!=='pen') return;
    e.preventDefault(); e.stopPropagation();
    this._colDragFrom=i; this._colDragOver=i; this._colDragActive=true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    window.addEventListener('pointermove', this._boundPointerMove, { passive: false });
    window.addEventListener('pointerup', this._boundPointerUp, { passive: false });
    this.requestUpdate();
  }
  _onColPointerMove(e){
    if(!this._colDragActive) return;
    e.preventDefault();
    const chips = Array.from(this.renderRoot.querySelectorAll('.colstrip .colchip'));
    const x=e.clientX,y=e.clientY; let over=null;
    for(let idx=0; idx<chips.length; idx++){
      const r=chips[idx].getBoundingClientRect();
      if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){ over=idx; break; }
    }
    this._colDragOver=over; this.requestUpdate(); this._autoScrollColstrip(e.clientX);
  }
  _onColPointerUp(e){
    if (this._colDragActive && this._colDragFrom!==null && this._colDragOver!==null)
      this.__reorderColumn(this._colDragFrom, this._colDragOver);
    try { e.currentTarget?.releasePointerCapture?.(e.pointerId); } catch {}
    this._colDragFrom=null; this._colDragActive=false; this._colDragOver=null;
    window.removeEventListener('pointermove', this._boundPointerMove);
    window.removeEventListener('pointerup', this._boundPointerUp);
  }
  _autoScrollColstrip(clientX){
    const strip=this.renderRoot.querySelector('.colstrip'); if(!strip) return;
    const r=strip.getBoundingClientRect(); const t=24;
    if (clientX < r.left + t) strip.scrollLeft -= 16; else if (clientX > r.right - t) strip.scrollLeft += 16;
  }

  /* ==== Wiersze – DnD bez autoscrolla ==== */
  __reorderRows(from,to){
    if(from===null||to===null||from===to) return;
    const rows=[...(this.config.rows||[])];
    const beforeRows = rows.slice();
    const collapsed=Array.from(this._collapsed||[]);
    const tabsArr=rows.map((_,ix)=>this._activeTabs[ix]||0);
    const move=(arr,a,b)=>{ const x=arr.splice(a,1)[0]; arr.splice(b,0,x); };
    move(rows,from,to); move(collapsed,from,to); move(tabsArr,from,to);
    if (Array.isArray(this._fullCells) && this._fullCells.length) {
      const move2=(arr,a,b)=>{ const x=arr.splice(a,1)[0]; arr.splice(b,0,x); };
      move2(this._fullCells, from, to);
    }
    const rowMap = this.__buildRowOrderMap(beforeRows, rows);
    const newTabs={}; rows.forEach((_,ix)=>newTabs[ix]=Math.min(tabsArr[ix],(this.config.column_count||1)-1));
    const updated = this.__updateFccTemplatesAfterMove({ rows, fullCells: this._fullCells, rowMap, colMap: null });
    this._fullCells = updated.fullCells;
    this.config={...this.config, rows: updated.rows, custom_template_html: updated.customTemplateHtml}; this._collapsed=collapsed; this._activeTabs=newTabs; this._fireConfigChanged();
  }
  _onDragStart(i,e){ this._dragIndex=i; this._dragOverIndex=i; e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain', String(i)); }catch{} this.requestUpdate(); }
  _onDragOver(i,e){ e.preventDefault(); e.dataTransfer.dropEffect='move'; this._dragOverIndex=i; this.requestUpdate(); }
  _onDragLeave(i,_e){ if(this._dragOverIndex===i){ this._dragOverIndex=null; this.requestUpdate(); } }
  _onDrop(i,e){ e.preventDefault(); this.__reorderRows(this._dragIndex, i); this._dragIndex=null; this._dragOverIndex=null; this.requestUpdate(); }
  _onDragEnd(){ this._dragIndex=null; this._dragOverIndex=null; this.requestUpdate(); }
  _onRowPointerDown(i,e){
    if (e.pointerType!=='touch' && e.pointerType!=='pen') return;
    e.preventDefault(); e.stopPropagation();
    this._rowDragFrom=i; this._rowDragActive=true; this._dragOverIndex=i;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    window.addEventListener('pointermove', this._boundRowPointerMove, { passive: false });
    window.addEventListener('pointerup', this._boundRowPointerUp, { passive: false });
    this.requestUpdate();
  }
  _onRowPointerMove(e){
    if(!this._rowDragActive) return;
    e.preventDefault();
    const boxes = Array.from(this.renderRoot.querySelectorAll('.rowbox'));
    const x=e.clientX,y=e.clientY; let over=null;
    for(let idx=0; idx<boxes.length; idx++){
      const r=boxes[idx].getBoundingClientRect();
      if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){ over=idx; break; }
    }
    this._dragOverIndex=over; this.requestUpdate();
  }
  _onRowPointerUp(e){
    if(this._rowDragActive && this._rowDragFrom!==null && this._dragOverIndex!==null)
      this.__reorderRows(this._rowDragFrom, this._dragOverIndex);
    try { e.currentTarget?.releasePointerCapture?.(e.pointerId); } catch {}
    this._rowDragFrom=null; this._rowDragActive=false; this._dragOverIndex=null;
    window.removeEventListener('pointermove', this._boundRowPointerMove);
    window.removeEventListener('pointerup', this._boundRowPointerUp);
    this.requestUpdate();
  }

  /* ====== patchowanie komórek + bufor ====== */
  _patchRow(r, patch, cleanupKeys = []){
    const rows = Array.isArray(this.config.rows) ? [...this.config.rows] : [];
    if (r < 0 || r >= rows.length) return;
    const current = { ...(rows[r] || {}) };
    const next = { ...current, ...patch };
    cleanupKeys.forEach((key) => {
      if (next[key] === undefined) delete next[key];
    });
    rows[r] = next;
    this.config = { ...this.config, rows };
    this._fireConfigChanged();
  }

  _patchCell(r,c,patch){
    const rows=[...this.config.rows]; const row={...rows[r]}; const cells=[...row.cells];
    const current={...(cells[c]||{})}; const next={...current, ...patch};
    cells[c]=next; rows[r]={...row,cells}; this.config={...this.config, rows}; this._fireConfigChanged();
    if (Array.isArray(this._fullCells) && this._fullCells[r]) {
      const full=[...this._fullCells[r]]; if (c>=full.length) { for(let i=full.length;i<=c;i++) full[i]={type:'string',value:'',align:'right'}; }
      full[c]=this._clone(next); this._fullCells[r]=full;
    }
  }
  _writeCell(r, c, next) {
    const rows = [ ...(this.config?.rows || []) ];
    const row = { ...(rows[r] || {}) };
    const cells = [ ...(row.cells || []) ];
    cells[c] = next;
    rows[r] = { ...row, cells };
    this.config = { ...this.config, rows };
    this._fireConfigChanged();
    if (Array.isArray(this._fullCells) && this._fullCells[r]) {
      const full = [...this._fullCells[r]];
      if (c >= full.length) {
        for (let i = full.length; i <= c; i++) full[i] = { type: 'string', value: '', align: 'right' };
      }
      full[c] = this._clone(next);
      this._fullCells[r] = full;
    }
  }
  _patchCellStyle(r,c,stylePatch){
    const rows=[...this.config.rows]; const row={...rows[r]}; const cells=[...row.cells];
    const current={...(cells[c]||{})}; const style={...(current.style||{}), ...stylePatch};
    const next={...current, style}; cells[c]=next; rows[r]={...row,cells}; this.config={...this.config, rows}; this._fireConfigChanged();
    if (Array.isArray(this._fullCells) && this._fullCells[r]) {
      const full=[...this._fullCells[r]]; if (c>=full.length) { for(let i=full.length;i<=c;i++) full[i]={type:'string',value:'',align:'right'}; }
      full[c]=this._clone(next); this._fullCells[r]=full;
    }
  }

  _cellTypeChanged(r,c,e){
    const type=e.target.value; const patch={ type };
    if (type==='icon' && !this.config.rows?.[r]?.cells?.[c]?.value) patch.value='mdi:information-outline';
    if (type!=='entity') {
      patch.use_entity_unit=undefined; patch.unit=undefined; patch.precision=undefined; patch.entity_display=undefined;
    } else {
      if (this.config.rows?.[r]?.cells?.[c]?.use_entity_unit===undefined) patch.use_entity_unit=true;
    }
    this._patchCell(r,c,patch);
  }

  _cellChartNumberChanged(r, c, key, e) {
    const raw = String(e?.target?.value ?? '').trim();
    if (!raw) {
      this._patchCell(r, c, { [key]: undefined });
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return;
    this._patchCell(r, c, { [key]: n });
  }
  _cellChartStyleChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    const style = value === 'line' || value === 'step' || value === 'bar' ? value : undefined;
    this._patchCell(r, c, { chart_style: style });
  }
  _cellChartFlagChanged(r, c, key, e) {
    this._patchCell(r, c, { [key]: e?.target?.checked ? true : undefined });
  }
  _chartLineNumber(raw) {
    const text = String(raw ?? '').trim().replace(',', '.');
    if (!text) return undefined;
    const n = Number(text);
    return Number.isFinite(n) ? n : undefined;
  }
  _setChartLine(lines, index, patch) {
    const next = (Array.isArray(lines) ? lines : []).map((line, i) => (
      i === index ? { ...(line || {}), ...patch } : line
    ));
    return next;
  }
  _onChartLinePalette(ev, current, apply) {
    ev.stopPropagation();
    const toHex = (v) => {
      const s = String(v || '').trim();
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
        return s.length === 4 ? `#${s.slice(1).split('').map((c) => c + c).join('')}` : s;
      }
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
      return m ? `#${[m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('')}` : '#ffffff';
    };
    const btn = ev.currentTarget || ev.target;
    const rect = btn?.getBoundingClientRect?.();
    let x = rect ? rect.right - 8 : 24;
    let y = rect ? rect.bottom + 8 : 24;
    const dialog = this.closest?.('ha-dialog');
    let container = document.body;
    let position = 'fixed';
    if (dialog?.shadowRoot) {
      const surface = dialog.shadowRoot.querySelector('.mdc-dialog__surface')
        || dialog.shadowRoot.querySelector('.mdc-dialog')
        || dialog.shadowRoot.querySelector('.mdc-dialog__container');
      if (surface) {
        const srect = surface.getBoundingClientRect();
        x -= srect.left;
        y -= srect.top;
        container = surface;
        position = 'absolute';
      }
    }
    const input = document.createElement('input');
    input.type = 'color';
    input.value = toHex(current);
    input.tabIndex = -1;
    Object.assign(input.style, {
      position,
      left: `${Math.round(x)}px`,
      top: `${Math.round(y)}px`,
      width: '18px',
      height: '18px',
      opacity: '0.001',
      pointerEvents: 'auto',
      border: '0',
      padding: '0',
      margin: '0',
      zIndex: '2147483647',
    });
    let cleaned = false;
    let armed = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      input.removeEventListener('change', onChange);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onOutsidePointer, true);
      input.remove();
    };
    const onChange = (e) => { apply(e.target.value); cleanup(); };
    const onKeyDown = (e) => { if (e.key === 'Escape') cleanup(); };
    const onOutsidePointer = (e) => { if (!armed) return; if (e.target !== input) cleanup(); };
    input.addEventListener('change', onChange);
    window.addEventListener('keydown', onKeyDown, true);
    setTimeout(() => { armed = true; window.addEventListener('pointerdown', onOutsidePointer, true); }, 250);
    container.appendChild(input);
    requestAnimationFrame(() => {
      try { (typeof input.showPicker === 'function' ? input.showPicker() : input.click()); }
      catch { input.click(); }
    });
    setTimeout(() => cleanup(), 60000);
  }
  _renderChartLinesEditor(lines, commit) {
    const list = Array.isArray(lines) ? lines : [];
    const styles = [
      { value: 'solid', label: t(this.hass, 'editor.chart_line_solid') },
      { value: 'dashed', label: t(this.hass, 'editor.chart_line_dashed') },
      { value: 'dotted', label: t(this.hass, 'editor.chart_line_dotted') },
    ];
    const places = [
      { value: 'under', label: t(this.hass, 'editor.chart_line_under') },
      { value: 'over', label: t(this.hass, 'editor.chart_line_over') },
    ];
    const write = (next) => commit(next.length ? next : undefined);
    return html`
      ${list.map((line, i) => html`
        <div class="chart-line">
          <fcc-textfield
            type="number"
            step="any"
            .label=${t(this.hass, 'editor.chart_line_value')}
            .value=${line?.value ?? ''}
            @input=${(e) => {
              const value = this._chartLineNumber(e?.target?.value);
              if (value === undefined && String(e?.target?.value ?? '').trim()) return;
              write(this._setChartLine(list, i, { value }));
            }}>
          </fcc-textfield>
          <div class="inline">
            <fcc-textfield
              .label=${t(this.hass, 'editor.chart_line_color')}
              .value=${line?.color || ''}
              .placeholder=${'#ff5722 | red | var(--color)'}
              @input=${(e) => write(this._setChartLine(list, i, { color: e?.target?.value || undefined }))}>
            </fcc-textfield>
            <button type="button" class="toggle" title="Palette"
              @click=${(ev) => this._onChartLinePalette(ev, line?.color, (color) => write(this._setChartLine(list, i, { color })))}>
              <ha-icon icon="mdi:palette"></ha-icon>
            </button>
          </div>
          <fcc-textfield
            type="number"
            step="any"
            .label=${t(this.hass, 'editor.chart_line_width')}
            .placeholder=${'1'}
            .value=${line?.width ?? ''}
            @input=${(e) => {
              const width = this._chartLineNumber(e?.target?.value);
              if (width !== undefined && width <= 0) return;
              if (width === undefined && String(e?.target?.value ?? '').trim()) return;
              write(this._setChartLine(list, i, { width }));
            }}>
          </fcc-textfield>
          <ha-select
            .label=${t(this.hass, 'editor.chart_line_style')}
            .value=${line?.style === 'dashed' || line?.style === 'dotted' ? line.style : 'solid'}
            naturalMenuWidth
            fixedMenuPosition
            .options=${styles}
            @selected=${(e) => {
              const value = e?.detail?.value ?? e?.target?.value;
              const style = value === 'dashed' || value === 'dotted' ? value : 'solid';
              const prev = line?.style === 'dashed' || line?.style === 'dotted' ? line.style : 'solid';
              if (style === prev) return;
              write(this._setChartLine(list, i, { style: style === 'solid' ? undefined : style }));
            }}
            @closed=${(e) => e.stopPropagation()}>
          </ha-select>
          <ha-select
            .label=${t(this.hass, 'editor.chart_line_place')}
            .value=${line?.over === true ? 'over' : 'under'}
            naturalMenuWidth
            fixedMenuPosition
            .options=${places}
            @selected=${(e) => {
              const value = e?.detail?.value ?? e?.target?.value;
              const over = value === 'over';
              if ((line?.over === true) === over) return;
              write(this._setChartLine(list, i, { over: over ? true : undefined }));
            }}
            @closed=${(e) => e.stopPropagation()}>
          </ha-select>
          <label class="option full">
            <input type="checkbox" .checked=${line?.expand === true} @change=${(e) => write(this._setChartLine(list, i, { expand: e?.target?.checked ? true : undefined }))} />
            ${t(this.hass, 'editor.chart_line_expand')}
          </label>
          <button type="button" class="danger mini" @click=${() => write(list.filter((_, j) => j !== i))}>
            ${t(this.hass, 'editor.chart_line_delete')}
          </button>
        </div>
      `)}
      <div class="cell-grid cell-wide">
        <button type="button" class="mini" @click=${() => write([...list, { value: 0, width: 1 }])}>
          + ${t(this.hass, 'editor.chart_line_add')}
        </button>
      </div>
    `;
  }

_cellValueChanged(r,c,e){ this._patchCell(r,c,{ value:e.target.value }); }
_cellAlignChanged(r,c,e){
  const value = e?.detail?.value ?? e?.target?.value;
  this._patchCell(r,c,{ align:value });
}
  _cellUseEntityUnitChanged(r,c,e){
    const checked = !!e.target.checked;
    const patch = { use_entity_unit: checked };
    if (checked) {
      const cell = this.config?.rows?.[r]?.cells?.[c];
      if (cell?.attribute) patch.unit = undefined;
    }
    this._patchCell(r,c,patch);
  }
  _cellUnitChanged(r,c,e){ this._patchCell(r,c,{ unit:e.target.value }); }
  _cellAttributeChanged(r,c,e){
    const raw = (e && e.target && typeof e.target.value === 'string') ? e.target.value : '';
    const v = raw.trim();
    this._patchCell(r,c,{ attribute: v ? v : undefined });
  }
  _cellEntityDisplayChanged(r,c,e){
    const raw = e?.detail?.value ?? e?.target?.value;
    const value = (typeof raw === 'string' && raw.trim()) ? raw.trim() : 'value';
    this._patchCell(r,c,{ entity_display: value });
  }
  _isCameraEntityId(entityId){
    return typeof entityId === 'string' && entityId.startsWith('camera.');
  }
  _entityDisplayOptions(entityId){
    const base = [
      { value: "value", label: t(this.hass,"editor.entity_display_option_value") },
      { value: "icon", label: t(this.hass,"editor.entity_display_option_icon") },
      { value: "icon_value", label: t(this.hass,"editor.entity_display_option_icon_value") },
    ];
    if (this._isCameraEntityId(entityId)) {
      base.push(
        { value: "camera_stream", label: t(this.hass,"editor.entity_display_option_camera_stream") },
        { value: "camera_snapshot", label: t(this.hass,"editor.entity_display_option_camera_snapshot") },
      );
    }
    return base;
  }
  _isCameraDisplay(mode){
    const m = (typeof mode === 'string' ? mode : '').toLowerCase();
    return m === 'camera_stream' || m === 'camera-stream' || m === 'camera-snapshot' || m === 'camera_snapshot' || m === 'camera' || m === 'stream' || m === 'snapshot';
  }
  _cellSnapshotTtlChanged(r,c,e){
    const raw = (e?.target?.value ?? '').trim();
    const num = Number(raw);
    const val = raw === '' ? undefined : (Number.isFinite(num) ? num : undefined);
    this._patchCell(r,c,{ camera_snapshot_ttl_ms: val });
  }
  _cellCameraHeightChanged(r,c,e){
    const raw = (e?.target?.value ?? '').trim();
    const num = Number(raw);
    const val = raw === '' ? undefined : (Number.isFinite(num) ? num : undefined);
    this._patchCell(r,c,{ camera_height: val });
  }
  _cellCameraSizingChanged(r,c,key,e){
    const raw = (e?.target?.value ?? '').trim();
    this._patchCell(r,c,{ [key]: raw || undefined });
  }
  _initialEntityDisplay(cell){
    const raw = cell?.entity_display;
    const entityId = cell?.value;
    const isCamera = this._isCameraEntityId(entityId);
    if (!raw) return isCamera ? 'camera_stream' : 'value';
    if (!isCamera && this._isCameraDisplay(raw)) return 'value';
    return raw;
  }
  _cellPrecisionChanged(r,c,e){
    const v = e?.detail?.value ?? e?.target?.value;
    const precision=v===''?undefined:parseInt(v);
    this._patchCell(r,c,{ precision });
  }
  _cellScaleChanged(r,c,key,e){
    const raw = (e.target.value ?? '').trim();
    const val = raw === '' ? undefined : Number(String(raw).replace(',', '.'));
    if (val === undefined || Number.isFinite(val)) {
      this._patchCell(r, c, { [key]: val });
    }
  }
  _getAttrEditConfig(cell){
    const raw = (cell?.attr_edit && typeof cell.attr_edit === 'object') ? cell.attr_edit : {};
    const controlRaw = typeof raw.control === 'string' ? raw.control.trim().toLowerCase() : 'slider';
    const control = controlRaw === 'switch'
      ? 'switch'
      : (controlRaw === 'stepper' ? 'stepper'
        : (['select','dropdown','list'].includes(controlRaw) ? 'select'
        : (['buttons','button','button_group','button-group','segmented','segmented_buttons','segmented-buttons'].includes(controlRaw) ? 'buttons'
        : (['text','text_box','text-box','textbox','string'].includes(controlRaw) ? 'text'
        : (['number','number_box','number-box','box'].includes(controlRaw) ? 'number'
        : (['color','color-slider','color_hs'].includes(controlRaw) ? 'color'
        : (['color_sat','color-sat','color_saturation'].includes(controlRaw) ? 'color_sat' : 'slider')))))));
    const stepButtonsPositionRaw = typeof raw.step_buttons_position === 'string'
      ? raw.step_buttons_position.trim().toLowerCase()
      : 'sides';
    const step_buttons_position = ['sides', 'left', 'right'].includes(stepButtonsPositionRaw)
      ? stepButtonsPositionRaw
      : 'sides';
    const minNum = Number(raw.min);
    const maxNum = Number(raw.max);
    const stepNum = Number(raw.step);
    const defaultField = (control === 'color' || control === 'color_sat') ? 'hs_color' : '';
    const fieldRaw = typeof raw.field === 'string' ? raw.field : (cell?.attribute || defaultField);
    const satFallbackNum = Number(raw.sat_fallback);
    const options = Array.isArray(raw.options)
      ? raw.options
      : (typeof raw.options === 'string'
        ? raw.options
        : (typeof raw.options_path === 'string' ? raw.options_path : ''));
    return {
      enabled: raw.enabled === true,
      service: typeof raw.service === 'string' ? raw.service : '',
      field: (control === 'color' || control === 'color_sat')
        ? (this._stripIndexFromPath(fieldRaw) || 'hs_color')
        : fieldRaw,
      control,
      min: control === 'color' ? undefined : (Number.isFinite(minNum) ? minNum : undefined),
      max: control === 'color'
        ? undefined
        : (Number.isFinite(maxNum)
          ? (Number.isFinite(minNum) && maxNum <= minNum ? minNum : maxNum)
          : undefined),
      step: control === 'color' ? undefined : (Number.isFinite(stepNum) && stepNum > 0 ? stepNum : undefined),
      checked: raw.checked !== undefined ? raw.checked : true,
      unchecked: raw.unchecked !== undefined ? raw.unchecked : false,
      options,
      hue_path: typeof raw.hue_path === 'string' ? raw.hue_path : '',
      sat_path: typeof raw.sat_path === 'string' ? raw.sat_path : '',
      sat_fallback: Number.isFinite(satFallbackNum) ? satFallbackNum : undefined,
      step_buttons: raw.step_buttons === true,
      step_buttons_position,
      ...(this._normalizeAttrSliderValuePosition(raw.value_position)
        ? { value_position: this._normalizeAttrSliderValuePosition(raw.value_position) }
        : {}),
      ...((control === 'color' || control === 'color_sat') && this._normalizeSwatchView(raw.swatch_view) !== 'color'
        ? { swatch_view: this._normalizeSwatchView(raw.swatch_view) }
        : {}),
    };
  }
  _normalizeSwatchView(value) {
    const raw = typeof value === 'string' ? value.trim().toLowerCase().replace(/-/g, '_') : '';
    if (raw === 'brightness') return 'brightness';
    if (raw === 'color_temp' || raw === 'temperature' || raw === 'temp') return 'color_temp';
    if (raw === 'color' || raw === 'color_wheel' || raw === 'wheel') return 'color';
    return 'color';
  }
  _attrSwatchViewChanged(r, c, e) {
    const value = this._normalizeSwatchView(e?.detail?.value ?? e?.target?.value);
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._getAttrEditConfig(cell);
    const shown = current.swatch_view || 'color';
    if (value === shown) return;
    if (value === 'color') {
      const next = { ...current };
      delete next.swatch_view;
      this._patchCell(r, c, { attr_edit: next });
      return;
    }
    this._patchAttrEdit(r, c, { swatch_view: value });
  }
  _lightMoreInfoViewChoices(entityId) {
    const modes = this._getStateObject(entityId)?.attributes?.supported_color_modes;
    const list = Array.isArray(modes) ? modes.map((mode) => String(mode)) : [];
    if (!list.length) return ['brightness', 'color', 'color_temp'];
    const choices = [];
    if (list.some((mode) => ['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww', 'white'].includes(mode))) {
      choices.push('brightness');
    }
    if (list.some((mode) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(mode))) choices.push('color');
    if (list.includes('color_temp')) choices.push('color_temp');
    return choices;
  }
  _moreInfoViewDomain(cell) {
    return String(cell?.value || '').split('.')[0] || '';
  }
  _supportsFeatureBits(stateObj, bits) {
    const raw = Number(stateObj?.attributes?.supported_features);
    return Number.isFinite(raw) && bits.some((bit) => (raw & bit) !== 0);
  }
  _moreInfoViewChoices(entityId) {
    const domain = String(entityId || '').split('.')[0];
    if (domain === 'light') return this._lightMoreInfoViewChoices(entityId);
    const state = this._getStateObject(entityId);
    if (domain === 'climate') {
      if (!state) return ['temperature', 'humidity'];
      return this._supportsFeatureBits(state, [4]) ? ['temperature', 'humidity'] : ['temperature'];
    }
    if (domain === 'cover' || domain === 'valve') {
      if (!state) return ['position', 'button'];
      const positionBits = domain === 'cover' ? [4, 128] : [4];
      const buttonBits = domain === 'cover' ? [1, 2, 8, 16, 32, 64] : [1, 2, 8];
      const choices = [];
      if (this._supportsFeatureBits(state, positionBits)) choices.push('position');
      if (this._supportsFeatureBits(state, buttonBits)) choices.push('button');
      return choices;
    }
    return [];
  }
  _moreInfoViewDefault(domain) {
    if (domain === 'light') return 'brightness';
    if (domain === 'climate') return 'temperature';
    if (domain === 'cover' || domain === 'valve') return 'position';
    return '';
  }
  _showMoreInfoView(cell) {
    if (this._shownMoreInfoPage(cell) !== 'info') return false;
    const domain = this._moreInfoViewDomain(cell);
    if (!['light', 'climate', 'cover', 'valve'].includes(domain)) return false;
    if (cell?.show_control || cell?.attr_edit?.enabled) return false;
    const choices = this._moreInfoViewChoices(cell?.value);
    if (domain === 'light') return choices.includes('color') || choices.includes('color_temp');
    if (domain === 'climate') return choices.includes('humidity');
    return choices.includes('position') && choices.includes('button');
  }
  _shownMoreInfoView(cell) {
    const domain = this._moreInfoViewDomain(cell);
    const value = cell?.more_info_view;
    const choices = this._moreInfoViewChoices(cell?.value);
    return value && choices.includes(value) ? value : this._moreInfoViewDefault(domain);
  }
  _moreInfoViewOptions(cell) {
    const labels = {
      brightness: 'editor.attr_edit_swatch_view_brightness',
      color: 'editor.attr_edit_swatch_view_color',
      color_temp: 'editor.attr_edit_swatch_view_color_temp',
      temperature: 'editor.more_info_view_temperature',
      humidity: 'editor.more_info_view_humidity',
      position: 'editor.more_info_view_position',
      button: 'editor.more_info_view_buttons',
    };
    const choices = this._moreInfoViewChoices(cell?.value);
    const shown = this._shownMoreInfoView(cell);
    const values = choices.includes(shown) ? choices : [shown, ...choices];
    return values.filter((value) => labels[value]).map((value) => ({
      value,
      label: t(this.hass, labels[value]),
    }));
  }
  _moreInfoViewChanged(r, c, e) {
    const raw = e?.detail?.value ?? e?.target?.value;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const fallback = this._moreInfoViewDefault(this._moreInfoViewDomain(cell));
    const choices = this._moreInfoViewChoices(cell?.value);
    const value = choices.includes(raw) ? raw : fallback;
    if (this._shownMoreInfoView(cell) === value) return;
    const next = { ...cell };
    if (!value || value === fallback) delete next.more_info_view;
    else next.more_info_view = value;
    this._writeCell(r, c, next);
  }
  _moreInfoPageChoices(entityId) {
    const domain = String(entityId || '').split('.')[0];
    const pages = ['info', 'history', 'related', 'details'];
    if (domain === 'camera' || domain === 'configurator') return pages.filter((page) => page !== 'history');
    return pages;
  }
  _showMoreInfoPage(cell) {
    return !(cell?.show_control || cell?.attr_edit?.enabled);
  }
  _shownMoreInfoPage(cell) {
    const value = cell?.more_info_page;
    return this._moreInfoPageChoices(cell?.value).includes(value) ? value : 'info';
  }
  _moreInfoPageOptions(cell) {
    const labels = {
      info: 'editor.more_info_page_info',
      history: 'editor.more_info_page_history',
      related: 'editor.more_info_page_related',
      details: 'editor.more_info_page_details',
    };
    const choices = this._moreInfoPageChoices(cell?.value);
    const shown = this._shownMoreInfoPage(cell);
    const values = choices.includes(shown) ? choices : [shown, ...choices];
    return values.map((value) => ({ value, label: t(this.hass, labels[value]) }));
  }
  _moreInfoPageChanged(r, c, e) {
    const raw = e?.detail?.value ?? e?.target?.value;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const choices = this._moreInfoPageChoices(cell?.value);
    const value = choices.includes(raw) ? raw : 'info';
    if (this._shownMoreInfoPage(cell) === value) return;
    const next = { ...cell };
    if (value === 'info') delete next.more_info_page;
    else next.more_info_page = value;
    this._writeCell(r, c, next);
  }
  _normalizeAttrSliderValuePosition(position) {
    const raw = typeof position === 'string' ? position.trim().toLowerCase() : '';
    return ['hidden', 'slider_right', 'slider_left', 'buttons_right', 'buttons_left', 'between_buttons'].includes(raw)
      ? raw
      : '';
  }
  _legacyAttrSliderValuePosition(cell, attrEdit) {
    if (cell?.show_control_value_right === false) return 'hidden';
    if (attrEdit?.step_buttons && (attrEdit?.step_buttons_position || 'sides') === 'sides') return 'buttons_right';
    return 'slider_right';
  }
  _attrSliderValuePositionOptions(attrEdit) {
    const options = [
      ['slider_right', 'editor.attr_edit_value_position_slider_right'],
      ['slider_left', 'editor.attr_edit_value_position_slider_left'],
    ];
    if (attrEdit?.step_buttons) {
      options.push(
        ['buttons_right', 'editor.attr_edit_value_position_buttons_right'],
        ['buttons_left', 'editor.attr_edit_value_position_buttons_left'],
        ['between_buttons', 'editor.attr_edit_value_position_between_buttons'],
      );
    }
    options.push(['hidden', 'editor.attr_edit_value_position_hidden']);
    return options.map(([value, key]) => ({ value, label: t(this.hass, key) }));
  }
  _shownAttrSliderValuePosition(cell, attrEdit) {
    const position = attrEdit?.value_position || this._legacyAttrSliderValuePosition(cell, attrEdit);
    if (attrEdit?.step_buttons) return position;
    if (position === 'hidden') return 'hidden';
    if (position === 'slider_left' || position === 'buttons_left') return 'slider_left';
    return 'slider_right';
  }
  _shownAttrSliderStepLayout(attrEdit) {
    return attrEdit?.step_buttons ? (attrEdit.step_buttons_position || 'sides') : 'none';
  }
  _attrSliderStepLayoutChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._getAttrEditConfig(cell);
    if (value === this._shownAttrSliderStepLayout(current)) return;
    if (value === 'none') {
      this._patchAttrEdit(r, c, { step_buttons: false });
      return;
    }
    if (!['sides', 'left', 'right'].includes(value)) return;
    this._patchAttrEdit(r, c, { step_buttons: true, step_buttons_position: value });
  }
  _shownAttrSimpleValuePosition(cell, attrEdit) {
    if (attrEdit?.value_position === 'hidden' || (!attrEdit?.value_position && cell?.show_control_value_right === false)) return 'hidden';
    if (attrEdit?.value_position === 'slider_left' || attrEdit?.value_position === 'buttons_left') return 'slider_left';
    return 'slider_right';
  }
  _attrSimpleValuePositionOptions(control) {
    const pair = control === 'switch'
      ? ['switch_right', 'switch_left']
      : control === 'number'
        ? ['field_right', 'field_left']
        : ['slider_right', 'slider_left'];
    return [
      { value: 'slider_right', label: t(this.hass, `editor.attr_edit_value_position_${pair[0]}`) },
      { value: 'slider_left', label: t(this.hass, `editor.attr_edit_value_position_${pair[1]}`) },
      { value: 'hidden', label: t(this.hass, 'editor.attr_edit_value_position_hidden') },
    ];
  }
  _attrSimpleValuePositionChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    if (!['slider_right', 'slider_left', 'hidden'].includes(value)) return;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._getAttrEditConfig(cell);
    if (value === this._shownAttrSimpleValuePosition(cell, current)) return;
    this._patchCell(r, c, {
      show_control_value_right: value !== 'hidden',
      attr_edit: { ...current, value_position: value },
    });
  }
  _attrStepperValueChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    if (value !== 'shown' && value !== 'hidden') return;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._getAttrEditConfig(cell);
    const shown = current.value_position === 'hidden' ? 'hidden' : 'shown';
    if (value === shown) return;
    if (value === 'hidden') {
      this._patchCell(r, c, {
        show_control_value_right: false,
        attr_edit: { ...current, value_position: 'hidden' },
      });
      return;
    }
    const next = { ...current };
    delete next.value_position;
    this._patchCell(r, c, { show_control_value_right: true, attr_edit: next });
  }
  _attrSliderValuePositionChanged(r, c, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    if (!this._normalizeAttrSliderValuePosition(value)) return;
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._getAttrEditConfig(cell);
    if (current.value_position === value) return;
    if (value === this._shownAttrSliderValuePosition(cell, current)) return;
    this._patchCell(r, c, {
      show_control_value_right: value !== 'hidden',
      attr_edit: { ...current, value_position: value },
    });
  }
  _patchAttrEdit(r,c,patch){
    const cell = this.config?.rows?.[r]?.cells?.[c] || {};
    const current = this._getAttrEditConfig(cell);
    const next = { ...current, ...(patch || {}) };
    this._patchCell(r,c,{ attr_edit: next });
  }
  _stripIndexFromPath(path){
    if (typeof path !== 'string') return '';
    const trimmed = path.trim();
    if (!trimmed) return '';
    return trimmed.replace(/(\.|\[)\d+(\])?$/, '');
  }
_toggleAttrEditEnabled(r,c,e){
  const enabled = !!(e?.target?.checked);
  this._patchAttrEdit(r,c,{ enabled });
}
_updateAttrEditText(r,c,key,e){
  const raw = e?.detail?.value ?? e?.target?.value ?? '';
  const val = (typeof raw === 'string' ? raw : String(raw)).trim();
  this._patchAttrEdit(r,c,{ [key]: val });
}
  _updateAttrEditNumber(r,c,key,e){
    const raw = (e?.target?.value ?? '').trim();
    if (raw === '') {
      const next = { ...this._getAttrEditConfig(this.config?.rows?.[r]?.cells?.[c]) };
      delete next[key];
      this._patchCell(r,c,{ attr_edit: next });
      return;
    }
    const val = Number(String(raw).replace(',', '.'));
    if (Number.isFinite(val)) this._patchAttrEdit(r,c,{ [key]: val });
  }
  _updateAttrEditLiteral(r,c,key,e){
    const raw = (e?.target?.value ?? '').trim();
    if (!raw) { this._patchAttrEdit(r,c,{ [key]: '' }); return; }
    if (/^(true|false)$/i.test(raw)) { this._patchAttrEdit(r,c,{ [key]: raw.toLowerCase() === 'true' }); return; }
    const num = Number(raw);
    if (Number.isFinite(num)) { this._patchAttrEdit(r,c,{ [key]: num }); return; }
    this._patchAttrEdit(r,c,{ [key]: raw });
  }
  _isEntityNumeric(cell){
    const id = cell?.value;
    const st = this._getStateObject(id);
    if (!st) return false;
    const raw = cell?.attribute ? this._resolveEntityValue(st, cell.attribute) : st.state;
    const num = Number(raw);
    return Number.isFinite(num);
  }
_styleToggle(r,c,key,e){ this._patchCellStyle(r,c,{ [key]: !!e.target.checked }); }
_styleValue(r,c,key,e){
  const value = e?.detail?.value ?? e?.target?.value;
  this._patchCellStyle(r,c,{ [key]: value });
}

  _ruleTitle(idx) {
    const lang = (this.hass?.locale?.language || 'en').toLowerCase();
    const isPl = lang.startsWith('pl');
    return isPl ? `Reguła ${idx + 1}` : `Rule ${idx + 1}`;
  }

  _normalizeRuleConditions(rule) {
    const fallback = {
      entity: rule?.entity || '',
      attr: rule?.attr || '',
      op: rule?.op || '=',
      val: rule?.val ?? '',
      val2: rule?.val2 ?? '',
      val_entity: rule?.val_entity ?? '',
      val_attr: rule?.val_attr ?? '',
      val_offset: rule?.val_offset ?? '',
      val_offset_unit: rule?.val_offset_unit ?? '',
      val2_entity: rule?.val2_entity ?? '',
      val2_attr: rule?.val2_attr ?? '',
      val2_offset: rule?.val2_offset ?? '',
      val2_offset_unit: rule?.val2_offset_unit ?? '',
      src: rule?.src,
    };
    if (!rule || typeof rule !== 'object') return [fallback];
    const conds = Array.isArray(rule.conditions) && rule.conditions.length ? rule.conditions : [fallback];
    return conds.map((c) => ({
      entity: c?.entity || '',
      attr: c?.attr || '',
      op: c?.op || '=',
      val: c?.val ?? '',
      val2: c?.val2 ?? '',
      val_entity: c?.val_entity ?? '',
      val_attr: c?.val_attr ?? '',
      val_offset: c?.val_offset ?? '',
      val_offset_unit: c?.val_offset_unit ?? '',
      val2_entity: c?.val2_entity ?? '',
      val2_attr: c?.val2_attr ?? '',
      val2_offset: c?.val2_offset ?? '',
      val2_offset_unit: c?.val2_offset_unit ?? '',
      src: c?.src,
    }));
  }

  _normalizeRuleMatch(rule) {
    const raw = (rule?.match || rule?.condition_match || '').toLowerCase();
    if (raw === 'any' || raw === 'or') return 'any';
    return 'all';
  }

  // === Dynamic coloring: simple rules ===
  _getCellRules(r,c){
    try {
      const raw = Array.isArray(this.config?.rows?.[r]?.cells?.[c]?.dyn_color) ? [...this.config.rows[r].cells[c].dyn_color] : [];
      return raw.map((rule) => ({
        ...rule,
        conditions: this._normalizeRuleConditions(rule),
        match: this._normalizeRuleMatch(rule),
      }));
    } catch(_) { return []; }
  }
  _setCellRules(r,c,rules){
    const rows = [...(this.config.rows||[])];
    const row = { ...rows[r] };
    const cells = [...(row.cells||[])];
    const cell = { ...cells[c], dyn_color: rules };
    cells[c] = cell; rows[r] = { ...row, cells };
    this.config = { ...this.config, rows };
    // Mirror do bufora _fullCells, żeby zmiany reguł nie ginęły przy zmianie liczby kolumn.
    if (Array.isArray(this._fullCells) && this._fullCells[r]) {
      const full = [...this._fullCells[r]];
      if (c >= full.length) {
        for (let i = full.length; i <= c; i += 1) full[i] = { type: 'string', value: '', align: 'right' };
      }
      full[c] = this._clone(cell);
      this._fullCells[r] = full;
    }
    this._fireConfigChanged();
  }
  _addRule(r,c){
    const rules = this._getCellRules(r,c);
    rules.push({
      conditions: [{ entity:'', attr:'', op:'=', val:'', val2:'' }],
      match: 'all',
      bg:'', fg:'', overwrite:'', overwrite_entity:'', overwrite_attr:''
    });
    this._setCellRules(r,c,rules);
  }
  _removeRule(r,c,idx){
    const rules = this._getCellRules(r,c);
    rules.splice(idx,1);
    this._setCellRules(r,c,rules);
  }
  _addCondition(r,c,ruleIdx){
    const rules = this._getCellRules(r,c);
    if (!rules[ruleIdx]) return;
    const conds = this._normalizeRuleConditions(rules[ruleIdx]);
    conds.push({ entity: rules[ruleIdx].entity || '', attr:'', op:'=', val:'', val2:'' });
    rules[ruleIdx] = { ...(rules[ruleIdx]||{}), conditions: conds };
    this._setCellRules(r,c,rules);
  }
  _removeCondition(r,c,ruleIdx,condIdx){
    const rules = this._getCellRules(r,c);
    if (!rules[ruleIdx]) return;
    const conds = this._normalizeRuleConditions(rules[ruleIdx]);
    if (conds.length <= 1) return;
    conds.splice(condIdx,1);
    rules[ruleIdx] = { ...(rules[ruleIdx]||{}), conditions: conds };
    this._setCellRules(r,c,rules);
  }
  _updateCondition(r,c,ruleIdx,condIdx,patch){
    const rules = this._getCellRules(r,c);
    if (!rules[ruleIdx]) return;
    const conds = this._normalizeRuleConditions(rules[ruleIdx]);
    conds[condIdx] = { ...(conds[condIdx]||{}), ...(patch||{}) };
    rules[ruleIdx] = { ...(rules[ruleIdx]||{}), conditions: conds };
    this._setCellRules(r,c,rules);
  }
  _updateRule(r,c,idx,patch){
    const rules = this._getCellRules(r,c);
    rules[idx] = { ...(rules[idx]||{}), ...(patch||{}) };
    this._setCellRules(r,c,rules);
  }
  _updateRuleEntityDisplay(r,c,idx,e){
    const raw = e?.detail?.value ?? e?.target?.value;
    const value = (typeof raw === 'string' && raw.trim()) ? raw.trim() : 'value';
    this._updateRule(r,c,idx,{ overwrite_entity_display: value });
  }
  _updateRuleScale(r,c,idx,key,e){
    const raw = (e?.target?.value ?? '').trim();
    const val = raw === '' ? undefined : Number(String(raw).replace(',', '.'));
    if (val === undefined || Number.isFinite(val)) {
      this._updateRule(r,c,idx,{ [key]: val });
    }
  }
  _updateRuleChartNumber(r, c, idx, key, e) {
    const raw = String(e?.target?.value ?? '').trim();
    if (!raw) {
      this._updateRule(r, c, idx, { [key]: undefined });
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return;
    this._updateRule(r, c, idx, { [key]: n });
  }
  _updateRuleChartFlag(r, c, idx, key, e) {
    this._updateRule(r, c, idx, { [key]: e?.target?.checked ? true : undefined });
  }
  _updateRuleChartStyle(r, c, idx, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    const style = value === 'line' || value === 'step' || value === 'bar' ? value : undefined;
    this._updateRule(r, c, idx, { chart_style: style });
  }
  _renderConditionReferenceEditor(cond, update, _idBase, prefix = 'val', labelKey = null){
    const isMax = prefix === 'val2';
    const entityKey = isMax ? 'val2_entity' : 'val_entity';
    const attrKey = isMax ? 'val2_attr' : 'val_attr';
    const offsetKey = isMax ? 'val2_offset' : 'val_offset';
    const offsetUnitKey = isMax ? 'val2_offset_unit' : 'val_offset_unit';
    const entity = cond?.[entityKey] || '';
    const attr = cond?.[attrKey] || '';
    const offset = cond?.[offsetKey] ?? '';
    const offsetUnit = cond?.[offsetUnitKey] || 'number';
    const hasReference = !!entity || !!attr || offset !== '';
    const title = labelKey
      ? t(this.hass, labelKey)
      : (isMax ? t(this.hass, 'dynamic.reference_max') : t(this.hass, 'dynamic.reference_value'));
    return html`
      <details class="option group full dyn-ref" ?open=${hasReference}>
        <summary style="cursor:pointer;font-weight:600;">${title}</summary>
        <div class="muted dyn-hint" style="margin-top:6px;">
          ${t(this.hass, 'dynamic.reference_hint')}
        </div>
        <div class="cols1" style="margin-top:8px;">
          <ha-entity-picker
            .hass=${this.hass}
            .value=${entity}
            allow-custom-entity
            @value-changed=${(e)=>update({ [entityKey]: e.detail?.value || e.target.value || '' })}>
          </ha-entity-picker>
        </div>
        <div class="cols1">
          <fcc-combobox
            class="attr-input"
            .label=${t(this.hass,"placeholder.attribute_path")}
            .value=${attr}
            .suggestions=${this._buildAttrSuggestionsForEntity(entity, attr) || []}
            @input=${(e)=> update({ [attrKey]: e.target.value || '' })}>
          </fcc-combobox>
        </div>
        <div class="cols2">
          <fcc-textfield
            type="number"
            step="any"
            .label=${t(this.hass, 'dynamic.reference_offset')}
            .value=${offset}
            @input=${(e)=>update({ [offsetKey]: e.target.value })}>
          </fcc-textfield>
          <ha-select
            .label=${t(this.hass, 'dynamic.reference_offset_unit')}
            .value=${offsetUnit}
            .options=${[
              { value: 'number', label: t(this.hass, 'dynamic.offset_unit_number') },
              { value: 's', label: t(this.hass, 'dynamic.offset_unit_s') },
              { value: 'min', label: t(this.hass, 'dynamic.offset_unit_min') },
              { value: 'h', label: t(this.hass, 'dynamic.offset_unit_h') },
              { value: 'd', label: t(this.hass, 'dynamic.offset_unit_d') },
            ]}
            @selected=${(e)=>update({ [offsetUnitKey]: e.detail?.value ?? e.target?.value ?? 'number' })}
            @closed=${(e)=>e.stopPropagation()}>
          </ha-select>
        </div>
      </details>
    `;
  }
  _getRowRules(r){
    try {
      const raw = Array.isArray(this.config?.rows?.[r]?.dyn_row_rules) ? [...this.config.rows[r].dyn_row_rules] : [];
      return raw.map((rule) => ({
        ...rule,
        conditions: this._normalizeRuleConditions(rule),
        match: this._normalizeRuleMatch(rule),
      }));
    }
    catch(_) { return []; }
  }
  _setRowRules(r, rules){
    const rows = [...(this.config.rows||[])];
    if (!rows[r]) return;
    rows[r] = { ...rows[r], dyn_row_rules: rules };
    this.config = { ...this.config, rows };
    this._fireConfigChanged();
  }
  _addRowRule(r){
    const rules = this._getRowRules(r);
    rules.push({
      conditions: [{ entity:'', attr:'', op:'=', val:'', val2:'' }],
      match: 'all',
      bg:'', fg:''
    });
    this._setRowRules(r, rules);
  }
  _removeRowRule(r, idx){
    const rules = this._getRowRules(r);
    if (idx < 0 || idx >= rules.length) return;
    rules.splice(idx, 1);
    this._setRowRules(r, rules);
  }
  _addRowCondition(r, ruleIdx){
    const rules = this._getRowRules(r);
    if (!rules[ruleIdx]) return;
    const conds = this._normalizeRuleConditions(rules[ruleIdx]);
    conds.push({ entity: rules[ruleIdx].entity || '', attr:'', op:'=', val:'', val2:'' });
    rules[ruleIdx] = { ...(rules[ruleIdx]||{}), conditions: conds };
    this._setRowRules(r, rules);
  }
  _removeRowCondition(r, ruleIdx, condIdx){
    const rules = this._getRowRules(r);
    if (!rules[ruleIdx]) return;
    const conds = this._normalizeRuleConditions(rules[ruleIdx]);
    if (conds.length <= 1) return;
    conds.splice(condIdx,1);
    rules[ruleIdx] = { ...(rules[ruleIdx]||{}), conditions: conds };
    this._setRowRules(r, rules);
  }
  _updateRowCondition(r, ruleIdx, condIdx, patch){
    const rules = this._getRowRules(r);
    if (!rules[ruleIdx]) return;
    const conds = this._normalizeRuleConditions(rules[ruleIdx]);
    conds[condIdx] = { ...(conds[condIdx]||{}), ...(patch||{}) };
    rules[ruleIdx] = { ...(rules[ruleIdx]||{}), conditions: conds };
    this._setRowRules(r, rules);
  }
  _updateRowRule(r, idx, patch){
    const rules = this._getRowRules(r);
    if (idx < 0 || idx >= rules.length) return;
    const merged = { ...(rules[idx]||{}), ...(patch||{}) };
    if (merged.visibility === undefined) delete merged.visibility;
    rules[idx] = merged;
    this._setRowRules(r, rules);
  }


  _setActiveTab(rowIdx,tab){ this._activeTabs={...this._activeTabs,[rowIdx]:tab}; this.requestUpdate(); }

  _resolveActiveCell(rowIdx){
    const row = this.config.rows?.[rowIdx];
    if (!row || (row?.type || '') === 'separator') return null;
    const colCount = this.config.column_count || 1;
    const merge = !!row.merge_columns;
    const index = merge ? 0 : Math.min(this._activeTabs[rowIdx] || 0, colCount - 1);
    const cell = row.cells?.[index];
    return { row, index, cell };
  }

  _extractCellAppearance(cell){
    if (!cell) return null;
    return {
      align: cell.align,
      use_entity_unit: cell.use_entity_unit,
      unit: cell.unit,
      precision: cell.precision,
      custom_css_enabled: cell.custom_css_enabled,
      custom_css: cell.custom_css,
      style: cell.style ? this._clone(cell.style) : undefined,
    };
  }

  _applyCellAppearance(rowIdx, cellIdx, appearance){
    if (!appearance || rowIdx === null || rowIdx === undefined || cellIdx === null || cellIdx === undefined) return;
    const has = (key) => Object.prototype.hasOwnProperty.call(appearance, key);
    const patch = {};
    if (has('align')) patch.align = appearance.align;
    if (has('use_entity_unit')) patch.use_entity_unit = appearance.use_entity_unit;
    if (has('unit')) patch.unit = appearance.unit;
    if (has('precision')) patch.precision = appearance.precision;
    if (has('custom_css_enabled')) patch.custom_css_enabled = appearance.custom_css_enabled;
    if (has('custom_css')) patch.custom_css = appearance.custom_css;
    if (has('style')) patch.style = appearance.style ? this._clone(appearance.style) : appearance.style;
    this._patchCell(rowIdx, cellIdx, patch);
  }

  _extractCellActions(cell){
    if (!cell) return null;
    const clean = (action) => (action && typeof action === 'object' ? this._clone(action) : undefined);
    return {
      tap_action: clean(cell.tap_action),
      hold_action: clean(cell.hold_action),
      double_tap_action: clean(cell.double_tap_action),
    };
  }

  _applyCellActions(rowIdx, cellIdx, actions){
    if (!actions || rowIdx === null || rowIdx === undefined || cellIdx === null || cellIdx === undefined) return;
    const patch = {};
    const set = (key) => {
      if (Object.prototype.hasOwnProperty.call(actions, key)) {
        patch[key] = actions[key] ? this._clone(actions[key]) : undefined;
      }
    };
    set('tap_action');
    set('hold_action');
    set('double_tap_action');
    this._patchCell(rowIdx, cellIdx, patch);
  }

  _clipboardSummary(clip){
    if (!clip) return '';
    const scopes = [];
    if (clip.full) scopes.push('full');
    if (clip.appearance) scopes.push('appearance');
    if (clip.rules) scopes.push('rules');
    if (clip.actions) scopes.push('actions');
    if (!scopes.length) return t(this.hass, 'editor.clipboard_empty');
    const label = (scope) => t(this.hass, `editor.clipboard_scope_${scope}`);
    return scopes.map((scope) => label(scope)).join(', ');
  }

  _copyActiveCell(rowIdx){
    const resolved = this._resolveActiveCell(rowIdx);
    if (!resolved?.cell) return;
    this._clipboardCell.full = this._clone(resolved.cell);
    this.requestUpdate();
  }

  _copyCellAppearance(rowIdx){
    const resolved = this._resolveActiveCell(rowIdx);
    if (!resolved?.cell) return;
    this._clipboardCell.appearance = this._extractCellAppearance(resolved.cell);
    this.requestUpdate();
  }

  _copyCellRules(rowIdx){
    const resolved = this._resolveActiveCell(rowIdx);
    if (!resolved) return;
    const rules = this._getCellRules(rowIdx, resolved.index);
    this._clipboardCell.rules = this._clone(rules);
    this.requestUpdate();
  }

  _copyCellActions(rowIdx){
    const resolved = this._resolveActiveCell(rowIdx);
    if (!resolved?.cell) return;
    this._clipboardCell.actions = this._extractCellActions(resolved.cell);
    this.requestUpdate();
  }

  _assignFullCell(rowIdx, cellIdx, cellData){
    if (!cellData || rowIdx === null || rowIdx === undefined || cellIdx === null || cellIdx === undefined) return;
    const rows = Array.isArray(this.config.rows) ? [...this.config.rows] : [];
    if (!rows[rowIdx] || (rows[rowIdx]?.type || '') === 'separator') return;
    const current = { ...(rows[rowIdx] || {}) };
    const cells = Array.isArray(current.cells) ? [...current.cells] : [];
    const clone = this._clone(cellData);
    cells[cellIdx] = clone;
    current.cells = cells;
    rows[rowIdx] = current;
    this.config = { ...this.config, rows };
    this._fireConfigChanged();
    if (!Array.isArray(this._fullCells)) this._fullCells = [];
    if (!Array.isArray(this._fullCells[rowIdx])) this._fullCells[rowIdx] = [];
    const full = [...this._fullCells[rowIdx]];
    if (cellIdx >= full.length) {
      for (let i = full.length; i <= cellIdx; i += 1) full[i] = { type: 'string', value: '', align: 'right' };
    }
    full[cellIdx] = this._clone(clone);
    this._fullCells[rowIdx] = full;
  }

  _applyClipboardCellScope(rowIdx, cellIdx, scope = 'full'){
    if (rowIdx === null || rowIdx === undefined || cellIdx === null || cellIdx === undefined) return;
    const bucket = scope === 'full' ? 'full' : scope;
    const clip = this._clipboardCell?.[bucket];
    if (!clip) return;

    if (scope === 'appearance') {
      this._applyCellAppearance(rowIdx, cellIdx, clip);
      return;
    }

    if (scope === 'rules') {
      this._setCellRules(rowIdx, cellIdx, this._clone(clip));
      return;
    }

    if (scope === 'actions') {
      this._applyCellActions(rowIdx, cellIdx, clip);
      return;
    }

    this._assignFullCell(rowIdx, cellIdx, clip);
  }

  _pasteToActiveCell(rowIdx, scope = 'full'){
    const resolved = this._resolveActiveCell(rowIdx);
    if (!resolved) return;
    this._applyClipboardCellScope(rowIdx, resolved.index, scope);
  }

  _pasteCellAppearance(rowIdx){
    this._pasteToActiveCell(rowIdx, 'appearance');
  }

  _pasteCellRules(rowIdx){
    this._pasteToActiveCell(rowIdx, 'rules');
  }

  _pasteCellActions(rowIdx){
    this._pasteToActiveCell(rowIdx, 'actions');
  }

  _applyClipboardCellBulk(rowIdx, target, scope = 'full'){
    const bucket = scope === 'full' ? 'full' : scope;
    if (!this._clipboardCell?.[bucket]) return;

    if (target === 'column') {
      const resolved = this._resolveActiveCell(rowIdx);
      if (!resolved) return;
      const columnIdx = resolved.index;
      (this.config.rows || []).forEach((row, idx) => {
        if (!row || (row.type || '') === 'separator') return;
        if (row.merge_columns && columnIdx > 0) return;
        this._applyClipboardCellScope(idx, columnIdx, scope);
      });
      return;
    }

    const row = this.config.rows?.[rowIdx];
    if (!row || (row.type || '') === 'separator') return;
    const baseCount = Array.isArray(row.cells) ? row.cells.length : 0;
    const colCount = row.merge_columns ? 1 : Math.max(this.config.column_count || 1, baseCount || 1);
    for (let col = 0; col < colCount; col += 1) this._applyClipboardCellScope(rowIdx, col, scope);
  }

  _copyRow(rowIdx){
    const row = this.config.rows?.[rowIdx];
    if (!row || (row?.type || '') === 'separator') return;
    this._clipboardRow.full = this._clone(row);
    this.requestUpdate();
  }

  _pasteRow(rowIdx){
    const clip = this._clipboardRow?.full;
    if (!clip) return;
    const rows = [...(this.config.rows || [])];
    if (!rows[rowIdx] || (rows[rowIdx]?.type || '') === 'separator') return;
    const normalized = this._ensureCells(this._clone(clip), this.config.column_count || 1);
    rows[rowIdx] = normalized;
    this.config = { ...this.config, rows };
    if (!Array.isArray(this._fullCells)) this._fullCells = [];
    this._fullCells[rowIdx] = normalized.cells.map((c) => this._clone(c));
    this._fireConfigChanged();
  }

  _copyRowAppearance(rowIdx){
    const row = this.config.rows?.[rowIdx];
    if (!row || (row?.type || '') === 'separator') return;
    this._clipboardRow.appearance = {
      custom_css_enabled: row.custom_css_enabled,
      custom_css: row.custom_css,
    };
    this.requestUpdate();
  }

  _pasteRowAppearance(rowIdx){
    const clip = this._clipboardRow?.appearance;
    if (!clip) return;
    const patch = {};
    const has = (key) => Object.prototype.hasOwnProperty.call(clip, key);
    if (has('custom_css_enabled')) patch.custom_css_enabled = clip.custom_css_enabled;
    if (has('custom_css')) patch.custom_css = clip.custom_css;
    this._patchRow(rowIdx, patch);
  }

  _copyRowRules(rowIdx){
    const row = this.config.rows?.[rowIdx];
    if (!row || (row?.type || '') === 'separator') return;
    const rules = this._getRowRules(rowIdx);
    this._clipboardRow.rules = this._clone(rules);
    this.requestUpdate();
  }

  _pasteRowRules(rowIdx){
    const clip = this._clipboardRow?.rules;
    if (!clip) return;
    this._setRowRules(rowIdx, this._clone(clip));
  }
  _toggleMergeColumns(rowIdx,e){
    const checked=!!e.target.checked;
    this._patchRow(rowIdx, checked ? { merge_columns:true } : { merge_columns:undefined }, ['merge_columns']);
  }

  _toggleCollapse(i){ const a=Array.from(this._collapsed||[]); a[i]=!a[i]; this._collapsed=a; this.requestUpdate(); }
  _moveRow(i,dir){ const target=i+dir; if(target<0 || target>=(this.config.rows||[]).length) return; this.__reorderRows(i,target); }

  /* podgląd wiersza – wersja "po kolei" */
  _rowPreview(row) {
    if ((row?.type || '') === 'separator') return html``;
    const cells = Array.isArray(row?.cells) ? row.cells : [];
    const out = [];
    let textCount = 0; // liczymy tylko elementy tekstowe (string/entity), żeby wstawić " • " pomiędzy nimi

    for (const c of cells) {
      if (!c || !c.value) continue;

      if (c.type === 'icon') {
        out.push(html`<ha-icon
          .icon=${c.value}
          style="--mdc-icon-size:18px; margin-right:6px;"
        ></ha-icon>`);
        continue;
      }

      if (c.type === 'string') {
        const v = String(c.value);
        if (!v) continue;
        if (textCount > 0) out.push(html`<span> • </span>`);
        out.push(html`<span>${v}</span>`);
        textCount++;
        continue;
      }

      if (c.type === 'chart' || c.type === 'entity') {
        const st = this.hass?.states?.[c.value];
        const name = st?.attributes?.friendly_name || c.value;
        if (!name) continue;
        if (textCount > 0) out.push(html`<span> • </span>`);
        out.push(html`<span>${name}</span>`);
        textCount++;
        continue;
      }
    }

    return out.length ? html`${out}` : html`—`;
  }

  _separatorColorValue(color) {
    const value = (color || '').trim();
    return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value) ? value : '#d0d7de';
  }

  _renderSeparatorEditor(row, rIdx) {
    const defaults = this._defaultSeparator();
    const sep = { ...defaults, ...(row?.separator || {}) };

    return html`
      <div class="rowbody">
        <div class="cols2 rule-color-row">
          <div class="inline">
            <fcc-textfield
              .label=${t(this.hass, "editor.separator_color")}
              .value=${sep.color ?? ''}
              .placeholder=${"#d0d7de | var(--divider-color)"}
              @input=${(e)=>this._updateSeparator(rIdx,{ color: (e.target.value || '').trim() || defaults.color })}>
            </fcc-textfield>
            <button type="button" class="toggle" title=${t(this.hass,"editor.separator_color_picker")} @click=${(ev)=>this._onSeparatorPaletteClick(ev, rIdx, 'color')}>
              <ha-icon icon="mdi:palette"></ha-icon>
            </button>
          </div>

          <div class="inline">
            <fcc-textfield
              .label=${t(this.hass, "editor.separator_background")}
              .value=${sep.background ?? ''}
              .placeholder=${"transparent | #f0f0f0 | var(--color)"}
              @input=${(e)=>this._updateSeparator(rIdx,{ background: (e.target.value || '').trim() || undefined })}>
            </fcc-textfield>
            <button type="button" class="toggle" title=${t(this.hass,"editor.separator_color_picker")} @click=${(ev)=>this._onSeparatorPaletteClick(ev, rIdx, 'background')}>
              <ha-icon icon="mdi:palette"></ha-icon>
            </button>
          </div>
        </div>

        <div class="cols2">
          <div>
            <ha-select
              style="width:100%;"
              .label=${t(this.hass, "editor.separator_style")}
              .value=${sep.style || defaults.style}
              naturalMenuWidth
              fixedMenuPosition
              .options=${[
                { value: "solid", label: t(this.hass,"editor.separator_style_solid") },
                { value: "dashed", label: t(this.hass,"editor.separator_style_dashed") },
                { value: "dotted", label: t(this.hass,"editor.separator_style_dotted") },
              ]}
              @selected=${(e)=>this._updateSeparator(rIdx,{ style: e.detail?.value || e.target?.value || defaults.style })}
              @closed=${(e)=>e.stopPropagation()}>
            </ha-select>
          </div>
          <div>
            <fcc-textfield
              style="width:100%;"
              .label=${t(this.hass, "editor.separator_thickness")}
              type="number"
              min="0"
              step="0.1"
              .value=${String(sep.thickness ?? '')}
              @input=${(e)=>this._separatorNumberChanged(rIdx,'thickness',e,{ float:true, min:0 })}>
            </fcc-textfield>
          </div>
        </div>

        <div class="cols2">
          <div>
            <fcc-textfield
              style="width:100%;"
              .label=${t(this.hass, "editor.separator_length")}
              .value=${sep.length ?? ''}
              .placeholder=${"100% | 80% | 240px"}
              @input=${(e)=>this._updateSeparator(rIdx,{ length: (e.target.value || '').trim() || defaults.length })}>
            </fcc-textfield>
          </div>
          <div>
            <ha-select
              style="width:100%;"
              .label=${t(this.hass, "editor.separator_align")}
              .value=${sep.align || defaults.align}
              naturalMenuWidth
              fixedMenuPosition
              .options=${[
                { value: "stretch", label: t(this.hass,"editor.separator_align_full") },
                { value: "center", label: t(this.hass,"editor.separator_align_center") },
                { value: "left", label: t(this.hass,"editor.separator_align_left") },
                { value: "right", label: t(this.hass,"editor.separator_align_right") },
              ]}
              @selected=${(e)=>this._updateSeparator(rIdx,{ align: e.detail?.value || e.target?.value || defaults.align })}
              @closed=${(e)=>e.stopPropagation()}>
            </ha-select>
          </div>
        </div>

        <div class="cols2">
          <div>
            <fcc-textfield
              style="width:100%;"
              .label=${t(this.hass, "editor.separator_margin_top")}
              type="number"
              step="1"
              .value=${String(sep.margin_top ?? '')}
              @input=${(e)=>this._separatorNumberChanged(rIdx,'margin_top',e,{ float:true })}>
            </fcc-textfield>
          </div>
          <div>
            <fcc-textfield
              style="width:100%;"
              .label=${t(this.hass, "editor.separator_margin_bottom")}
              type="number"
              step="1"
              .value=${String(sep.margin_bottom ?? '')}
              @input=${(e)=>this._separatorNumberChanged(rIdx,'margin_bottom',e,{ float:true })}>
            </fcc-textfield>
          </div>
        </div>

        <div class="cell-grid cell-wide">
          <fcc-textfield
            .label=${t(this.hass, "editor.separator_opacity")}
            type="number"
            min="0"
            max="1"
            step="0.05"
            .value=${String(sep.opacity ?? '')}
            @input=${(e)=>this._separatorNumberChanged(rIdx,'opacity',e,{ float:true, min:0, max:1 })}>
          </fcc-textfield>
        </div>
        <div class="muted" style="margin-top:10px;">${t(this.hass, "editor.separator_zero_hint")}</div>
      </div>
    `;
  }

  _onSeparatorPaletteClick(ev, idx, key = 'color') {
    ev?.preventDefault();
    ev?.stopPropagation();
    const defaults = this._defaultSeparator();
    const currentRow = this.config?.rows?.[idx];
    const fallback = (key === 'background'
      ? (defaults.background || defaults.color)
      : (defaults[key] ?? defaults.color)) || defaults.color;
    const currentValue = currentRow?.separator?.[key];
    const current = this._separatorColorValue(currentValue || fallback);

    const btn = ev.currentTarget || ev.target;
    const rect = btn?.getBoundingClientRect?.();
    let x = rect ? rect.right - 8 : 24;
    let y = rect ? rect.bottom + 8 : 24;

    let container = document.body;
    let position = 'fixed';
    const dialog = this.closest?.('ha-dialog');
    if (dialog?.shadowRoot) {
      const surface = dialog.shadowRoot.querySelector('.mdc-dialog__surface') || dialog;
      if (surface) {
        const srect = surface.getBoundingClientRect();
        x -= srect.left; y -= srect.top;
        container = surface; position = 'absolute';
      }
    }

    const input = document.createElement('input');
    input.type = 'color';
    input.value = current;
    Object.assign(input.style, {
      position,
      left: `${Math.round(x)}px`,
      top: `${Math.round(y)}px`,
      transform: 'translate(-10px,-10px)',
      width: '18px',
      height: '18px',
      opacity: '0.001',
      pointerEvents: 'auto',
      border: '0', padding: '0', margin: '0',
      zIndex: '2147483647',
    });

    const textfield = btn?.parentElement?.querySelector('fcc-textfield') || null;

    let pending = null;
    let tid = 0;
    const flush = () => {
      if (pending != null) {
        const value = (pending === defaults.color && key === 'background' && !currentValue)
          ? undefined
          : pending;
        this._updateSeparator(idx, { [key]: value });
        pending = null;
      }
      if (tid) { clearTimeout(tid); tid = 0; }
    };

    const cleanup = () => {
      flush();
      document.removeEventListener('pointerdown', onOutside, true);
      input.remove();
    };

    const onInput = (e) => {
      pending = this._separatorColorValue(e.target.value || defaults.color);
      if (textfield) { textfield.value = pending; textfield.requestUpdate?.(); }
      if (!tid) tid = window.setTimeout(() => { tid = 0; flush(); }, 60);
    };

    const onChange = (e) => {
      pending = this._separatorColorValue(e.target.value || defaults.color);
      flush();
      cleanup();
    };

    const onBlur = () => cleanup();
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); cleanup(); } };
    const onOutside = (e) => { if (e.target !== input) cleanup(); };

    input.addEventListener('input', onInput);
    input.addEventListener('change', onChange, { once: true });
    input.addEventListener('blur', onBlur, { once: true });
    input.addEventListener('keydown', onKey);

    container.appendChild(input);
    document.addEventListener('pointerdown', onOutside, true);
    requestAnimationFrame(() => input.click());
  }

  _updateSeparator(idx, patch) {
    const rows = [...(this.config.rows || [])];
    if (!rows[idx]) return;
    const defaults = this._defaultSeparator();
    const current = { ...defaults, ...(rows[idx].separator || {}) };
    const next = { ...current, ...(patch || {}) };
    Object.keys(next).forEach((k) => { if (next[k] === undefined) delete next[k]; });
    rows[idx] = { ...rows[idx], type: 'separator', separator: next, cells: [] };
    this.config = { ...this.config, rows };
    if (Array.isArray(this._fullCells) && this._fullCells.length) {
      const copy = [...this._fullCells];
      copy[idx] = [];
      this._fullCells = copy;
    }
    this._fireConfigChanged();
  }

  _separatorNumberChanged(idx, key, e, opts = {}) {
    const raw = (e?.target?.value ?? '').trim();
    const defaults = this._defaultSeparator();
    if (raw === '') {
      const fallback = defaults[key];
      this._updateSeparator(idx, { [key]: fallback });
      return;
    }
    const useFloat = !!opts.float;
    const num = useFloat ? parseFloat(raw) : parseInt(raw, 10);
    if (!Number.isFinite(num)) return;
    let value = num;
    if (opts.min !== undefined && value < opts.min) value = opts.min;
    if (opts.max !== undefined && value > opts.max) value = opts.max;
    this._updateSeparator(idx, { [key]: value });
  }

  firstUpdated() {
    this._ensureEntityPickerLoaded();
    this._ensureServicePickerLoaded();
  }
  _onEntityPicked(rIdx, cIdx, e) {
    const value = e?.detail?.value ?? e?.target?.value ?? '';
    const cell = this.config?.rows?.[rIdx]?.cells?.[cIdx] || {};
    const isChart = cell.type === 'chart';
    const isCamera = this._isCameraEntityId(value);
    const patch = isChart ? { value } : { type: 'entity', value };
    if (!isChart && !isCamera && this._isCameraDisplay(cell?.entity_display)) {
      patch.entity_display = 'value';
      patch.camera_snapshot_ttl_ms = undefined;
      patch.camera_height = undefined;
      patch.camera_aspect = undefined;
    }
    this._patchCell(rIdx, cIdx, patch);
  }
  _onTypeSelect(rIdx, cIdx, e) {
    const value = e?.detail?.value ?? e?.target?.value;
    this._cellTypeChanged(rIdx, cIdx, { target: { value } });
  }

  // === Actions (Tap/Hold/Double) ===

  // Dozwolone akcje dla danego typu komórki (dla icon/string usuwamy 'more-info' i 'toggle')
  _allowedUiActionsForCellType(cellType) {
    if (cellType === 'icon' || cellType === 'string') {
      return ['navigate', 'url', 'assist', 'perform-action', 'none'];
    }
    // entity — pełna lista domyślna (nie narzucamy)
    return undefined;
  }

  _isDefaultOnlyAction(actionCfg) {
    if (!actionCfg || actionCfg.action !== 'default') return false;
    return Object.keys(actionCfg).every((key) => key === 'action' || actionCfg[key] === undefined);
  }

  _onActionsChanged(rIdx, cIdx, ev) {
    const v = ev.detail?.value || {};
    const cellType = this.config?.rows?.[rIdx]?.cells?.[cIdx]?.type;
    const currentCell = this.config?.rows?.[rIdx]?.cells?.[cIdx] || {};
    const isIconOrString = cellType === 'icon' || cellType === 'string';

    const clean = (obj) => {
      if (!obj || (!obj.action && !obj.confirmation)) return undefined;
      const out = JSON.parse(JSON.stringify(obj));
      if (!out.action && out.confirmation) out.action = 'default';

      if (out.action === 'none') {
        return { action: 'none' };
      }

      // SANETYZACJA: dla icon/string blokujemy 'more-info' i 'toggle'
      if (isIconOrString && (out.action === 'more-info' || out.action === 'toggle')) {
        return { action: 'none' };
      }

      if (!out.service) delete out.service;
      if (!out.data && !out.service_data) { delete out.data; delete out.service_data; }
      if (out.target && !Object.keys(out.target).length) delete out.target;
      if (!out.entity) delete out.entity;
      if (out.confirmation && typeof out.confirmation === 'object' && !out.confirmation.title) delete out.confirmation.title;
      if (out.confirmation && typeof out.confirmation === 'object' && !out.confirmation.text) delete out.confirmation.text;
      if (isIconOrString && !out.confirmation && this._isDefaultOnlyAction(out)) return undefined;
      return out;
    };

    const pick = (key) => {
      if (Object.prototype.hasOwnProperty.call(v, key)) {
        const next = clean(v[key]);
        const currentConfirmation = currentCell[key]?.confirmation;
        if (next && next.action !== 'none' && currentConfirmation && !next.confirmation) {
          next.confirmation = JSON.parse(JSON.stringify(currentConfirmation));
        }
        return next;
      }
      return clean(currentCell[key]);
    };

    this._patchCell(rIdx, cIdx, {
      tap_action: pick('tap_action'),
      hold_action: pick('hold_action'),
      double_tap_action: pick('double_tap_action'),
    });
  }

  _computeActionLabel = (schema) => {
    switch (schema.name) {
      case 'tap_action': return t(this.hass, 'editor.tap_action');
      case 'hold_action': return t(this.hass, 'editor.hold_action');
      case 'double_tap_action': return t(this.hass, 'editor.double_tap_action');
      default: return '';
    }
  };

  _getActionConfirmationText(actionCfg) {
    const confirmation = actionCfg?.confirmation;
    if (!confirmation) return '';
    if (typeof confirmation === 'string') return confirmation;
    if (confirmation && typeof confirmation === 'object') return confirmation.text || '';
    return '';
  }

  _getActionConfirmationTitle(actionCfg) {
    const confirmation = actionCfg?.confirmation;
    if (!confirmation || typeof confirmation !== 'object') return '';
    return confirmation.title || '';
  }

  _updateActionConfirmation(rIdx, cIdx, actionKey, patch = {}) {
    const current = this.config?.rows?.[rIdx]?.cells?.[cIdx]?.[actionKey] || {};
    const next = JSON.parse(JSON.stringify(current));
    const enabled = Object.prototype.hasOwnProperty.call(patch, 'enabled') ? patch.enabled : !!next.confirmation;
    const title = Object.prototype.hasOwnProperty.call(patch, 'title') ? patch.title : this._getActionConfirmationTitle(next);
    const text = Object.prototype.hasOwnProperty.call(patch, 'text') ? patch.text : this._getActionConfirmationText(next);

    if (enabled) {
      if (!next.action) next.action = 'default';
      next.confirmation = { ...(next.confirmation && typeof next.confirmation === 'object' ? next.confirmation : {}) };
      if (title) next.confirmation.title = title;
      else delete next.confirmation.title;
      if (text) next.confirmation.text = text;
      else delete next.confirmation.text;
    } else {
      delete next.confirmation;
      const cellType = this.config?.rows?.[rIdx]?.cells?.[cIdx]?.type;
      if ((cellType === 'icon' || cellType === 'string') && this._isDefaultOnlyAction(next)) {
        delete next.action;
      }
    }

    this._patchCell(rIdx, cIdx, { [actionKey]: next.action ? next : undefined });
  }

  _renderActionConfirmation(rIdx, cIdx, actionKey, actionCfg) {
    const enabled = !!actionCfg?.confirmation;
    return html`
      <div class="action-confirmation">
        <label class="simple-check">
          <input
            type="checkbox"
            .checked=${enabled}
            @change=${(e) => this._updateActionConfirmation(rIdx, cIdx, actionKey, { enabled: e.target.checked })}
          />
          <span>${t(this.hass, 'editor.action_confirmation')}</span>
        </label>
        ${enabled ? html`
          <fcc-textfield
            .label=${t(this.hass, 'editor.action_confirmation_title')}
            .value=${this._getActionConfirmationTitle(actionCfg)}
            .placeholder=${t(this.hass, 'card.confirmation_default_title')}
            @input=${(e) => this._updateActionConfirmation(rIdx, cIdx, actionKey, { title: e.target.value })}
          ></fcc-textfield>
          <fcc-textfield
            .label=${t(this.hass, 'editor.action_confirmation_text')}
            .value=${this._getActionConfirmationText(actionCfg)}
            .placeholder=${t(this.hass, 'editor.action_confirmation_placeholder')}
            @input=${(e) => this._updateActionConfirmation(rIdx, cIdx, actionKey, { text: e.target.value })}
          ></fcc-textfield>
        ` : nothing}
      </div>
    `;
  }

  _onPaletteClick(ev, rIdx, cIdx, prop = "color") {
    const style = this.config?.rows?.[rIdx]?.cells?.[cIdx]?.style || {};
    const current = style?.[prop] || "#ffffff";

    const toHex = (v) => {
      const s = String(v || "").trim();
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
        return s.length === 4 ? "#" + s.slice(1).split("").map(c => c + c).join("") : s;
      }
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
      return m ? "#" + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2,"0")).join("") : "#ffffff";
    };

    // Pozycja: kursor lub rect klikniętego elementu
    const tgt  = ev?.currentTarget || ev?.target;
    const rect = tgt?.getBoundingClientRect?.();
    let x = (typeof ev?.clientX === "number") ? ev.clientX : (rect ? rect.right - 8 : 24);
    let y = (typeof ev?.clientY === "number") ? ev.clientY : (rect ? rect.bottom + 8 : 24);

    // Kotwiczenie w ha-dialog (jeśli jest)
    const dialog = this.closest?.("ha-dialog");
    let container = document.body;
    let position = "fixed";
    if (dialog?.shadowRoot) {
      const surface =
        dialog.shadowRoot.querySelector(".mdc-dialog__surface") ||
        dialog.shadowRoot.querySelector(".mdc-dialog") ||
        dialog.shadowRoot.querySelector(".mdc-dialog__container");
      if (surface) {
        const srect = surface.getBoundingClientRect();
        x -= srect.left; y -= srect.top;
        container = surface; position = "absolute";
      }
    }

    const input = document.createElement("input");
    input.type = "color";
    input.value = toHex(current);
    input.tabIndex = -1;

    Object.assign(input.style, {
      position,
      left: `${Math.round(x)}px`,
      top: `${Math.round(y)}px`,
      transform: "translate(-10px, -10px)",
      width: "18px",
      height: "18px",
      opacity: "0.001",         // nie 0!
      pointerEvents: "auto",     // pozwól pułapce focusu zaakceptować element
      border: "0",
      padding: "0",
      margin: "0",
      zIndex: "2147483647",
    });

    // (opcjonalnie) live preview
    const scope = dialog || document;
    const previewCard = scope.querySelector?.("flex-cells-card") || null;
    const varName = `--fcc-cell-r${rIdx}-c${cIdx}-${prop}`;

    let raf = 0, lastHex = null;
    const pushThrottled = (hex) => {
      lastHex = hex;
      if (!raf) {
        raf = requestAnimationFrame(() => { raf = 0; this._patchCellStyle(rIdx, cIdx, { [prop]: lastHex }); });
      }
    };
    const setLive = (hex) => { if (previewCard) previewCard.style.setProperty(varName, hex); else pushThrottled(hex); };

    // --- Sprzątanie: bez "blur" / bez "window.focus" ---
    let cleaned = false, armed = false;
    const cleanup = () => {
      if (cleaned) return; cleaned = true;
      input.removeEventListener("input", onInput);
      input.removeEventListener("change", onChange);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onOutsidePointer, true);
      if (previewCard) previewCard.style.removeProperty(varName);
      input.remove();
    };

    const onInput = (e) => setLive(e.target.value);                // podgląd
    const onChange = (e) => { this._patchCellStyle(rIdx, cIdx, { [prop]: e.target.value }); cleanup(); };
    const onKeyDown = (e) => { if (e.key === "Escape") cleanup(); };
    const onOutsidePointer = (e) => { if (!armed) return; if (e.target !== input) cleanup(); };

    input.addEventListener("input", onInput);
    input.addEventListener("change", onChange);
    window.addEventListener("keydown", onKeyDown, true);
    // uzbrój „klik poza” dopiero po chwili, żeby nie wyłapać kliknięcia, które otworzyło picker
    setTimeout(() => { armed = true; window.addEventListener("pointerdown", onOutsidePointer, true); }, 250);

    container.appendChild(input);
    void input.offsetWidth;                     // wymuś layout
    try { input.focus({ preventScroll: true }); } catch {}

    // otwórz picker po klatce
    requestAnimationFrame(() => {
      try { (typeof input.showPicker === "function" ? input.showPicker() : input.click()); }
      catch { input.click(); }
    });

    // awaryjne sprzątanie po 60s (gdyby user anulował gestami systemowymi itd.)
    setTimeout(() => cleanup(), 60000);
  }

  // Picker dla reguł dynamicznego kolorowania (bg/fg/icon_color) – płynny i zakotwiczony przy przycisku
  _onRuleColorPicker(ev, rIdx, cIdx, ruleIdx, key /* 'bg' | 'fg' | 'icon_color' */) {
    ev.stopPropagation();

    const isCellRule = Number.isInteger(cIdx);
    const rules = isCellRule
      ? (this._getCellRules?.(rIdx, cIdx) || (this.config?.rows?.[rIdx]?.cells?.[cIdx]?.dyn_color) || [])
      : (this._getRowRules?.(rIdx) || (this.config?.rows?.[rIdx]?.dyn_row_rules) || []);
    const current = rules?.[ruleIdx]?.[key] || '#ff0000';

    // Pozycjonowanie przy przycisku + wsparcie dla ha-dialog
    const btn  = ev.currentTarget || ev.target;
    const rect = btn?.getBoundingClientRect?.();
    let x = rect ? rect.right - 8 : 24;
    let y = rect ? rect.bottom + 8 : 24;

    let container = document.body;
    let position  = 'fixed';
    const dialog  = this.closest?.('ha-dialog');
    if (dialog?.shadowRoot) {
      const surface = dialog.shadowRoot.querySelector('.mdc-dialog__surface') || dialog;
      if (surface) {
        const srect = surface.getBoundingClientRect();
        x -= srect.left; y -= srect.top;
        container = surface; position = 'absolute';
      }
    }

    const input = document.createElement('input');
    input.type = 'color';
    input.value = current;
    Object.assign(input.style, {
      position,
      left: `${Math.round(x)}px`,
      top: `${Math.round(y)}px`,
      transform: 'translate(-10px,-10px)',
      width: '18px',
      height: '18px',
      opacity: '0.001',       // nie 0 – musi łapać focus
      pointerEvents: 'auto',
      border: '0', padding: '0', margin: '0',
      zIndex: '2147483647',
    });

    // Podgląd w polu obok (bez pełnego re-renderu)
    const textfield = btn.parentElement?.querySelector('fcc-textfield') || null;

    let pending = null;
    let tid = 0;
    const commit = () => {
      tid = 0;
      if (pending != null) {
        if (isCellRule) this._updateRule(rIdx, cIdx, ruleIdx, { [key]: pending });
        else this._updateRowRule(rIdx, ruleIdx, { [key]: pending });
      }
    };

    const onInput  = (e) => {
      pending = e.target.value;
      if (textfield) { textfield.value = pending; textfield.requestUpdate?.(); }
      if (!tid) tid = setTimeout(commit, 50);      // throttle
    };
    const onChange = (e) => { pending = e.target.value; clearTimeout(tid); commit(); cleanup(); };
    const onKey    = (e) => { if (e.key === 'Escape') cleanup(); };

    const cleanup = () => {
      input.removeEventListener('input', onInput);
      input.removeEventListener('change', onChange);
      window.removeEventListener('keydown', onKey, true);
      input.remove();
    };

    input.addEventListener('input', onInput);
    input.addEventListener('change', onChange);
    window.addEventListener('keydown', onKey, true);

    container.appendChild(input);
    void input.offsetWidth;
    try { input.showPicker?.(); } catch { input.click(); }
    setTimeout(cleanup, 60000);
  }

  render(){
    if(!this.config || !Array.isArray(this.config.rows)) return html`<div>—</div>`;
    const colCount=this.config.column_count||1;
    const widthsStr=Array.isArray(this.config.column_widths)?this.config.column_widths.join(', '):'';
    const hideStr=Array.isArray(this.config.hide_on_narrow)?this.config.hide_on_narrow.join(','):'';
    const sortStr=Array.isArray(this.config.sort_columns)?this.config.sort_columns.join(','):'';
    const cp=this.config.cell_padding||{top:4,right:0,bottom:4,left:0};

    const dclone = (o)=> (o ? JSON.parse(JSON.stringify(o)) : undefined);

    return html`
      <div class="row">
        <h3>${t(this.hass,"editor.card_title")}</h3>

        <div class="cols3">
          <fcc-textfield label=${t(this.hass,"editor.columns_count")} type="number" min="1" .value=${colCount}
            @input=${(e)=>this._updateColumnCount(e)}></fcc-textfield>

          <fcc-textfield label=${t(this.hass,"editor.text_size_global")}
            .value=${this.config.text_size || ''} placeholder="14px | 1.1rem | 120%"
            @input=${(e)=>this._updateTextSize(e)}></fcc-textfield>

          <fcc-textfield label=${t(this.hass,"editor.card_padding")} type="number"
            .value=${this.config.card_padding ?? ''} placeholder="16"
            @input=${(e)=>this._updateCardPadding(e)}></fcc-textfield>
        </div>

        <div class="cols4">
          <fcc-textfield label=${t(this.hass,"editor.cell_padding_top")} type="number" .value=${cp.top ?? 4}
            @input=${(e)=>this._updateCellPadding('top',e)}></fcc-textfield>
          <fcc-textfield label=${t(this.hass,"editor.cell_padding_right")} type="number" .value=${cp.right ?? 0}
            @input=${(e)=>this._updateCellPadding('right',e)}></fcc-textfield>
          <fcc-textfield label=${t(this.hass,"editor.cell_padding_bottom")} type="number" .value=${cp.bottom ?? 4}
            @input=${(e)=>this._updateCellPadding('bottom',e)}></fcc-textfield>
          <fcc-textfield label=${t(this.hass,"editor.cell_padding_left")} type="number" .value=${cp.left ?? 0}
            @input=${(e)=>this._updateCellPadding('left',e)}></fcc-textfield>
        </div>

        <fcc-textfield
          label=${t(this.hass,"editor.widths_label")}
          placeholder=${t(this.hass,"editor.widths_placeholder")}
          .value=${widthsStr}
          @input=${(e)=> this._upd('column_widths', this._parseCsvList(e.target.value)) }>
        </fcc-textfield>

        <div class="cols21">
          <fcc-textfield
            label=${t(this.hass,"editor.hide_cols_label")}
            placeholder=${t(this.hass,"editor.hide_cols_placeholder")}
            .value=${hideStr}
            @input=${(e)=> this._upd('hide_on_narrow', this._parseCsvIntList(e.target.value)) }>
          </fcc-textfield>

          <fcc-textfield
            label=${t(this.hass,"editor.breakpoint")} type="number"
            .value=${this.config.narrow_breakpoint ?? ''} placeholder="600"
            @input=${(e)=> this._updateBreakpoint(e)}>
          </fcc-textfield>
        </div>


        <div class="option-group">
          <fcc-textfield
            style="width:100%;"
            label=${t(this.hass,"editor.sort_cols_label")}
            placeholder=${t(this.hass,"editor.sort_cols_placeholder")}
            .value=${sortStr}
            @input=${(e)=> this._upd('sort_columns', this._parseCsvIntList(e.target.value)) }>
          </fcc-textfield>
          <label class="simple-check">
            <input type="checkbox" .checked=${!!this.config.sort_desc} @change=${(e)=>this._toggle('sort_desc',e)} />
            <span>${t(this.hass,"editor.sort_desc_label")}</span>
          </label>
          <label class="simple-check">
            <input type="checkbox"
              .checked=${!!this.config.hide_separators_on_sort}
              @change=${(e)=>this._toggle('hide_separators_on_sort', e)} />
            <span>${t(this.hass,"editor.sort_hide_separators_label")}</span>
          </label>
          <div class="muted" style="margin-top:4px;">
            ${t(this.hass,"editor.sort_hint_grouped")}
          </div>
        </div>

        <div class="options">
          <label class="option"><input type="checkbox" .checked=${!!this.config.overflow_x} @change=${(e)=>this._toggle('overflow_x',e)} /> ${t(this.hass,"editor.overflow_x")}</label>
          <label class="option"><input type="checkbox" .checked=${!!this.config.header_from_first_row} @change=${(e)=>this._toggle('header_from_first_row',e)} /> ${t(this.hass,"editor.header_from_first")}</label>
          <div class="option-group freeze-option">
            <div class="muted">${t(this.hass,"editor.freeze_hint")}</div>
            <label>
              <input type="checkbox" .checked=${!!this.config.freeze_header} @change=${(e)=>this._toggle('freeze_header',e)} />
              ${t(this.hass,"editor.freeze_header")}
            </label>
            ${this.config.freeze_header ? html`
              <fcc-textfield
                label=${t(this.hass,"editor.freeze_max_height")}
                placeholder=${t(this.hass,"editor.freeze_max_height_placeholder")}
                .value=${this.config.max_height ?? ''}
                @input=${(e)=>this._updateMaxHeight(e)}>
              </fcc-textfield>
            ` : ''}
            <label>
              <input type="checkbox" .checked=${!!this.config.freeze_first_column} @change=${(e)=>this._toggle('freeze_first_column',e)} />
              ${t(this.hass,"editor.freeze_first_column")}
            </label>
          </div>
          <div class="option-group zebra-option">
            <label>
              <input type="checkbox" .checked=${!!this.config.zebra} @change=${(e)=>this._toggle('zebra',e)} />
              ${t(this.hass,"editor.zebra")}
            </label>
            ${this.config.zebra ? html`
              <label>
                <input type="checkbox"
                  .checked=${!!this.config.zebra_ignore_separators}
                  @change=${(e)=>this._toggle('zebra_ignore_separators', e)} />
                ${t(this.hass,"editor.zebra_skip_separators")}
              </label>
            ` : ''}
          </div>
        </div>

        ${colCount>=2 ? html`
          <div class="colbar">
            <div class="colstrip">
              ${Array.from({length: colCount}, (_,i)=> html`
                <div class="colchip ${this._colDragOver===i?'is-over':''}"
                     @dragover=${(e)=>this._onColDragOver(i,e)}
                     @dragleave=${(e)=>this._onColDragLeave(i,e)}
                     @drop=${(e)=>this._onColDrop(i,e)}>
                  <div class="chiplabel">${t(this.hass,"editor.column")} ${i+1}</div>
                  <div class="chiptools">
                    <button title=${t(this.hass,"editor.move_left")} ?disabled=${i===0} @click=${()=>this._moveColumn(i,-1)}>◀</button>
                    <button title=${t(this.hass,"editor.move_right")} ?disabled=${i===colCount-1} @click=${()=>this._moveColumn(i, 1)}>▶</button>
                    <button class="danger" title=${t(this.hass,"editor.delete_column")} @click=${()=>this._deleteColumn(i)}>✖</button>
                  </div>
                  <div class="colhandle"
                       role="button"
                       aria-label=${t(this.hass,"editor.drag_to_reorder")}
                       title=${t(this.hass,"editor.drag_to_reorder")}
                       draggable=${!this._isTouchDevice}
                       @contextmenu=${(e)=>e.preventDefault()}
                       @dragstart=${(e)=>this._onColDragStart(i,e)}
                       @dragend=${(e)=>this._onColDragEnd(e)}
                       @pointerdown=${(e)=>this._onColPointerDown(i,e)}>
                    <div class="dots">${Array.from({length:10},()=>html`<span class="dot"></span>`)}</div>
                  </div>
                </div>
              `)}
            </div>
          </div>
        `: ''}
      </div>

      ${(this.config.rows || []).map((row, rIdx) => {
        const colCountNow = this.config.column_count || 1;
        const mergeColumns = !!row?.merge_columns;
        const effectiveColCount = mergeColumns ? 1 : colCountNow;
        const active = mergeColumns ? 0 : Math.min(this._activeTabs[rIdx] || 0, colCountNow - 1);
        const isSeparator = (row?.type || '') === 'separator';
        const isHeaderRow = !isSeparator && this._isHeaderRowIndex(rIdx);
        const rowTitle = isSeparator
          ? t(this.hass, "editor.separator_title")
          : `${t(this.hass, "editor.row")} ${this._displayRowNumber(rIdx)}${isHeaderRow ? t(this.hass,"editor.header_suffix") : ""}`;
        const collapsed = !!this._collapsed?.[rIdx];
        const rowClass = this._dragOverIndex === rIdx ? 'dragover' : '';
        const rowHdrClass = `${collapsed ? 'collapsed' : ''} ${isSeparator ? 'separator' : ''}`.trim();

        return html`
          <div class="row">
            <div class="rowbox ${rowClass}"
                 @dragover=${(e)=>this._onDragOver(rIdx,e)}
                 @dragleave=${(e)=>this._onDragLeave(rIdx,e)}
                 @drop=${(e)=>this._onDrop(rIdx,e)}
                 @contextmenu=${(e)=>e.preventDefault()}>
              <div class="rowhdr ${rowHdrClass}">
                <button class="handle"
                        title=${t(this.hass,"editor.drag_to_reorder")}
                        draggable=${!this._isTouchDevice}
                        @contextmenu=${(e)=>e.preventDefault()}
                        @dragstart=${(e)=>this._onDragStart(rIdx,e)}
                        @dragend=${()=>this._onDragEnd()}
                        @pointerdown=${(e)=>this._onRowPointerDown(rIdx,e)}>
                  ⋮⋮
                </button>

                <button class="toggle" title=${t(this.hass,"editor.toggle")}
                        @click=${()=>this._toggleCollapse(rIdx)}
                        @keydown=${(e)=>{ if(e.key==='Enter'||e.key===' ') { e.preventDefault(); this._toggleCollapse(rIdx);} }}>
                  ${collapsed ? '▶' : '▼'}
                </button>

                <div class="title">${rowTitle}</div>
                <div class="preview">${isSeparator ? '' : this._rowPreview(row)}</div>

                <div class="rowtools">
                  <button title=${t(this.hass,"editor.up")} ?disabled=${rIdx===0} @click=${()=>this._moveRow(rIdx,-1)}>▲</button>
                  <button title=${t(this.hass,"editor.down")} ?disabled=${rIdx===(this.config.rows?.length||0)-1} @click=${()=>this._moveRow(rIdx, 1)}>▼</button>
                  <button class="danger" title="${t(this.hass,"editor.delete_row")}" @click=${() => this._removeRow?.(rIdx)}>❌</button>
                </div>
              </div>

              ${collapsed ? '' : (isSeparator
                ? this._renderSeparatorEditor(row, rIdx)
                : html`
                <div class="rowbody">
                  <div class="tabs">
                    ${Array.from({ length: effectiveColCount }, (_, i) => html`
                      <button class="tab ${i===active?'active':''}" @click=${() => this._setActiveTab(rIdx, i)}>
                        ${i===0 ? t(this.hass,"editor.tab_first") : String(i+1)}
                      </button>
                    `)}
                  </div>
                  <label class="simple-check" style="margin:8px 0 10px;">
                    <input type="checkbox"
                      .checked=${mergeColumns}
                      @change=${(e)=>this._toggleMergeColumns(rIdx,e)} />
                    <span>${t(this.hass,"editor.merge_all_columns")}</span>
                  </label>
                  ${(() => {
                    const cIdx = mergeColumns ? 0 : active;
                    const cell = row.cells?.[cIdx] ?? { type: 'string', value: '', align: 'right' };
                    const isEntity = cell.type === 'entity';
                    const isIcon = cell.type === 'icon';
                    const isChart = cell.type === 'chart';
                    const isNumeric = isEntity && this._isEntityNumeric(cell);
                    const entityDisplay = cell.entity_display || "value";
                    const showEntityIconSize = isEntity && (entityDisplay === "icon" || entityDisplay === "icon_value");
                    const st = cell.style || {};
                    const entityId = isEntity ? (cell.value || '') : '';
                    const entityDomain = entityId && entityId.split ? entityId.split('.')[0] : '';
                    const entityState = entityId ? this._getStateObject(entityId) : undefined;
                    const entityModeRaw = entityState?.attributes?.mode;
                    const entityMode = typeof entityModeRaw === 'string' ? entityModeRaw.trim().toLowerCase() : '';
                    const isNumberEntity = entityDomain === 'input_number' || entityDomain === 'number';
                    const isBooleanEntity = entityDomain === 'input_boolean' || entityDomain === 'switch';
                    const isNumberSlider = isNumberEntity && (!entityMode || entityMode === 'slider' || entityMode === 'auto');
                    const rowRules = Array.isArray(row?.dyn_row_rules) ? row.dyn_row_rules : [];
                    const rowCustomCssEnabled = !!row.custom_css_enabled;
                    const rowCustomCssValue =
                      typeof row.custom_css === 'string' && row.custom_css.trim()
                        ? row.custom_css
                        : this._defaultRowCss();
                    const cellCustomCssEnabled = !!cell.custom_css_enabled;
                    const cellCustomCssValue =
                      typeof cell.custom_css === 'string' && cell.custom_css.trim()
                        ? cell.custom_css
                        : this._defaultCellCss();
                    const cellCustomTemplateEnabled = !!cell.custom_template_enabled;
                    const cellCustomTemplateValue = typeof cell.custom_template_html === 'string'
                      ? cell.custom_template_html
                      : '';
                    const attrEdit = this._getAttrEditConfig(cell);
                    const attrEditEnabled = attrEdit.enabled === true;
                    const attrEditControl = attrEdit.control || 'slider';
                    const attrEditOptionsPath = typeof attrEdit.options === 'string' ? attrEdit.options : '';
                    const serviceOptions = this._listServiceNames();
                    const serviceFieldOptions = this._listServiceFields(attrEdit.service);
                    const serviceFieldQuery = String(attrEdit.field || '').trim().toLowerCase();
                    const serviceFieldSuggestions = serviceFieldQuery
                      ? serviceFieldOptions.filter((opt) => opt.toLowerCase().startsWith(serviceFieldQuery))
                      : serviceFieldOptions;

                    // selektory akcji (dla icon/string z ograniczoną listą)
                    const allowed = this._allowedUiActionsForCellType(cell.type);
                    const mkSelector = () => allowed
                      ? { ui_action: { actions: allowed, allowed_actions: allowed } }
                      : { ui_action: {} };

                    return html`
                      <!-- TYP KOMÓRKI -->
                      <div class="cell-grid cell-wide">
                        <ha-select
                          .label=${t(this.hass,"editor.cell_type")}
                          .value=${cell.type || 'string'}
                          naturalMenuWidth
                          fixedMenuPosition
                          .options=${[
                            { value: "entity", label: t(this.hass,"editor.entity_label") },
                            { value: "chart", label: t(this.hass,"editor.chart_label") },
                            { value: "string", label: t(this.hass,"editor.string_label") },
                            { value: "icon", label: t(this.hass,"editor.icon_label") },
                          ]}
                          @selected=${(e)=>this._onTypeSelect(rIdx, cIdx, e)}
                          @closed=${(e)=>e.stopPropagation()}>
                        </ha-select>
                      </div>

                      <!-- WARTOŚĆ -->
                      ${isEntity ? html`
                        <div class="cell-grid cell-wide">
                          ${customElements.get('ha-entity-picker') ? html`
                            <ha-entity-picker
                              .hass=${this.hass}
                              .value=${cell.value || ''}
                              allow-custom-entity
                              @value-changed=${(e)=>this._onEntityPicked(rIdx,cIdx,e)}>
                            </ha-entity-picker>
                          ` : html`
                            <input list="entities-list" .value=${cell.value || ''} placeholder=${t(this.hass,"placeholder.entity")}
                              @input=${(e) => this._cellValueChanged(rIdx, cIdx, e)} />
                          `}
                        </div>
                        <div class="cell-grid cell-wide">
                          <fcc-combobox
                            .label=${t(this.hass,"placeholder.attribute_path")}
                            .value=${cell.attribute || ''}
                            .suggestions=${this._buildAttrSuggestions(rIdx, cIdx, (this.config?.rows?.[rIdx]?.cells?.[cIdx]?.attribute || '')) || []}
                            @input=${(e)=>{ this._cellAttributeChanged(rIdx,cIdx,e); }}>
                          </fcc-combobox>

                          <div class="cell-wide">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.datetime_format")}
                              .value=${cell.datetime_format || ''}
                              .placeholder=${t(this.hass,"placeholder.datetime_format")}
                              @input=${(e)=> this._patchCell(rIdx,cIdx,{ datetime_format: (e.target.value||'') || undefined })}
                            ></fcc-textfield>
                            ${this._renderDateTimeTokensHelp(true)}
                          </div>

                        </div>

                        <div class="cell-grid cell-wide">
                          <ha-select
                            .label=${t(this.hass,"editor.entity_display_label")}
                            .value=${this._initialEntityDisplay(cell)}
                            naturalMenuWidth
                            fixedMenuPosition
                            .options=${this._entityDisplayOptions(cell?.value)}
                            @selected=${(e)=>this._cellEntityDisplayChanged(rIdx,cIdx,e)}
                            @closed=${(e)=>e.stopPropagation()}>
                          </ha-select>
                        </div>
                        ${this._showMoreInfoPage(cell) ? html`
                          <div class="cell-grid cell-wide">
                            <ha-select
                              .label=${t(this.hass, 'editor.more_info_page')}
                              .value=${this._shownMoreInfoPage(cell)}
                              naturalMenuWidth
                              fixedMenuPosition
                              .options=${this._moreInfoPageOptions(cell)}
                              @selected=${(e)=> this._moreInfoPageChanged(rIdx, cIdx, e)}
                              @closed=${(e)=> e.stopPropagation()}>
                            </ha-select>
                          </div>
                        ` : nothing}
                        ${this._showMoreInfoView(cell) ? html`
                          <div class="cell-grid cell-wide">
                            <ha-select
                              .label=${t(this.hass, 'editor.more_info_view')}
                              .value=${this._shownMoreInfoView(cell)}
                              naturalMenuWidth
                              fixedMenuPosition
                              .options=${this._moreInfoViewOptions(cell)}
                              @selected=${(e)=> this._moreInfoViewChanged(rIdx, cIdx, e)}
                              @closed=${(e)=> e.stopPropagation()}>
                            </ha-select>
                          </div>
                        ` : nothing}
                        ${ this._isCameraDisplay(this._initialEntityDisplay(cell)) ? html`
                          <div class="option group camera-size full">
                            <fcc-textfield class="mini"
                              type="number"
                              min="1"
                              .label=${t(this.hass,"editor.camera_height")}
                              .value=${cell.camera_height ?? ''}
                              .placeholder=${"200"}
                              @input=${(e)=>this._cellCameraHeightChanged(rIdx,cIdx,e)}>
                            </fcc-textfield>
                            <fcc-textfield class="mini"
                              .label=${t(this.hass,"editor.camera_aspect")}
                              .value=${cell.camera_aspect ?? ''}
                              .placeholder=${"16:9 | 16/9"}
                              @input=${(e)=>this._cellCameraSizingChanged(rIdx,cIdx,'camera_aspect',e)}>
                            </fcc-textfield>
                            <div class="muted">${t(this.hass,"editor.camera_size_hint")}</div>
                          </div>
                        ` : nothing }
                        ${ this._initialEntityDisplay(cell) === 'camera_snapshot' ? html`
                          <div class="cell-grid cell-wide">
                            <fcc-textfield
                              label=${t(this.hass,"editor.camera_snapshot_ttl")}
                              type="number"
                              min="5000"
                              .value=${cell.camera_snapshot_ttl_ms ?? this.config.camera_snapshot_ttl_ms ?? 5000}
                              @input=${(e)=> this._cellSnapshotTtlChanged(rIdx,cIdx,e)}>
                            </fcc-textfield>
                            <div class="muted">${t(this.hass,"editor.camera_snapshot_ttl_hint")}</div>
                          </div>
                        ` : nothing }

                        ${ this._isSimpleControlEntity(cell) ? html`
                          <div class="cell-grid cell-wide">
                            <div class="option full option-stack">
                              <label>
                                <input type="checkbox"
                                      .checked=${!!cell.show_control}
                                      @change=${(e)=> this._cellShowControlChanged(rIdx, cIdx, e)} />
                                <span>${t(this.hass,"editor.show_control")}</span>
                              </label>
                              ${(cell.show_control && isNumberEntity) ? this._renderShowControlNumberOptions(rIdx, cIdx, cell, isNumberSlider) : nothing}
                              ${(cell.show_control && isBooleanEntity) ? this._renderShowControlBooleanOptions(rIdx, cIdx, cell) : nothing}
                            </div>
                          </div>
                        ` : html`` }

                        <details style="margin-top:12px;">
                          <summary style="cursor:pointer;font-weight:600;">
                            ${t(this.hass, 'editor.attr_edit_title')}
                          </summary>

                          <div class="option-group attr-edit-toggle">
                            <label class=${attrEditEnabled ? '' : 'disabled'}>
                              <input type="checkbox"
                                .checked=${attrEditEnabled}
                                @change=${(e)=> this._toggleAttrEditEnabled(rIdx,cIdx,e)} />
                              ${t(this.hass, 'editor.attr_edit_enable')}
                            </label>
                            <div class="muted">${t(this.hass, 'editor.attr_edit_hint')}</div>
                          </div>

                          <div class=${`cols1 attr-edit-fields ${attrEditEnabled ? '' : 'disabled'}`}>
                            <div class="cols1">
                              ${customElements.get('ha-service-picker') ? html`
                                <ha-service-picker
                                  .hass=${this.hass}
                                  .value=${attrEdit.service || ''}
                                  ?disabled=${!attrEditEnabled}
                                  @value-changed=${(e)=> this._updateAttrEditText(rIdx,cIdx,'service',{ target:{ value: e.detail?.value || e.target?.value || '' }})}>
                                </ha-service-picker>
                                ${attrEdit.service ? html`
                                  <div class="service-id-preview" style="margin: 0;">${attrEdit.service}</div>
                                ` : html`
                                  <div class="service-id-preview" style="margin: 0; opacity:0.4;">domain.service</div>
                                `}
                              ` : html`
                                <input
                                  class="text-input"
                                  list=${`attr-service-list-${rIdx}-${cIdx}`}
                                  .value=${attrEdit.service || ''}
                                  placeholder=${t(this.hass,"editor.attr_edit_service")}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'service',e)} />
                                <datalist id=${`attr-service-list-${rIdx}-${cIdx}`}>
                                  ${serviceOptions.map(opt => html`<option value="${opt}"></option>`)}
                                </datalist>
                                ${attrEdit.service ? html`
                                  <div class="service-id-preview" style="margin: 0;">${attrEdit.service}</div>
                                ` : html`
                                  <div class="service-id-preview" style="margin: 0; opacity:0.4;">domain.service</div>
                                `}
                              `}
                            </div>

                            <div class="cols1">
                              <fcc-combobox
                                .label=${t(this.hass,"editor.attr_edit_service_field")}
                                .value=${attrEdit.field || ''}
                                .suggestions=${serviceFieldSuggestions}
                                ?disabled=${!attrEditEnabled}
                                @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'field',e)}>
                              </fcc-combobox>
                            </div>

                            <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                            <ha-select
                              .label=${t(this.hass,"editor.attr_edit_control_type")}
                              .value=${attrEditControl}
                              ?disabled=${!attrEditEnabled}
                              naturalMenuWidth
                              fixedMenuPosition
                              .options=${[
                                { value: "slider", label: t(this.hass,"editor.attr_edit_control_slider") },
                                { value: "number", label: t(this.hass,"editor.attr_edit_control_number") },
                                { value: "text", label: t(this.hass,"editor.attr_edit_control_text") },
                                { value: "stepper", label: t(this.hass,"editor.attr_edit_control_stepper") },
                                { value: "color", label: t(this.hass,"editor.attr_edit_control_color") },
                                { value: "color_sat", label: t(this.hass,"editor.attr_edit_control_color_sat") },
                                { value: "switch", label: t(this.hass,"editor.attr_edit_control_switch") },
                                { value: "select", label: t(this.hass,"editor.attr_edit_control_select") },
                                { value: "buttons", label: t(this.hass,"editor.attr_edit_control_buttons") },
                              ]}
                              @selected=${(e)=> this._updateAttrEditText(rIdx,cIdx,'control',e)}
                              @closed=${(e)=>e.stopPropagation()}>
                            </ha-select>
                          </div>

                            ${attrEditControl === 'slider' ? html`
                              <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                                <ha-select
                                  .label=${t(this.hass,"editor.attr_edit_step_buttons_position")}
                                  .value=${this._shownAttrSliderStepLayout(attrEdit)}
                                  ?disabled=${!attrEditEnabled}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${[
                                    { value: "none", label: t(this.hass,"editor.attr_edit_step_buttons_position_none") },
                                    { value: "sides", label: t(this.hass,"editor.attr_edit_step_buttons_position_slider_sides") },
                                    { value: "left", label: t(this.hass,"editor.attr_edit_step_buttons_position_slider_left") },
                                    { value: "right", label: t(this.hass,"editor.attr_edit_step_buttons_position_slider_right") },
                                  ]}
                                  @selected=${(e)=> this._attrSliderStepLayoutChanged(rIdx,cIdx,e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                              <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                                <ha-select
                                  .label=${t(this.hass,"editor.attr_edit_value_position")}
                                  .value=${this._shownAttrSliderValuePosition(cell, attrEdit)}
                                  ?disabled=${!attrEditEnabled}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${this._attrSliderValuePositionOptions(attrEdit)}
                                  @selected=${(e)=> this._attrSliderValuePositionChanged(rIdx, cIdx, e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                            ` : (attrEditControl === 'number' || attrEditControl === 'switch' || attrEditControl === 'color' || attrEditControl === 'color_sat' ? html`
                              <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                                <ha-select
                                  .label=${t(this.hass,"editor.attr_edit_value_position")}
                                  .value=${this._shownAttrSimpleValuePosition(cell, attrEdit)}
                                  ?disabled=${!attrEditEnabled}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${this._attrSimpleValuePositionOptions(attrEditControl)}
                                  @selected=${(e)=> this._attrSimpleValuePositionChanged(rIdx, cIdx, e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                            ` : nothing)}

                            ${(attrEditControl === 'select' || attrEditControl === 'buttons') ? html`
                              <div class="cell-grid cell-wide muted" style="margin: 0;">${t(this.hass,"editor.attr_edit_select_hint")}</div>
                              <div class="cols1">
                                <fcc-combobox
                                  .label=${t(this.hass,"editor.attr_edit_select_options")}
                                  .value=${attrEditOptionsPath}
                                  .suggestions=${this._buildAttrSuggestions(rIdx, cIdx, attrEditOptionsPath) || []}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'options',e)}>
                                </fcc-combobox>
                              </div>
                            ` : nothing}

                            ${attrEditControl === 'stepper' ? html`
                              <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                                <ha-select
                                  .label=${t(this.hass,"editor.attr_edit_step_buttons_position")}
                                  .value=${attrEdit.step_buttons_position || 'sides'}
                                  ?disabled=${!attrEditEnabled}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${[
                                    { value: "sides", label: t(this.hass,"editor.attr_edit_step_buttons_position_sides") },
                                    { value: "left", label: t(this.hass,"editor.attr_edit_step_buttons_position_left") },
                                    { value: "right", label: t(this.hass,"editor.attr_edit_step_buttons_position_right") },
                                  ]}
                                  @selected=${(e)=> this._updateAttrEditText(rIdx,cIdx,'step_buttons_position',e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                              <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                                <ha-select
                                  .label=${t(this.hass,"editor.attr_edit_value_position")}
                                  .value=${attrEdit.value_position === 'hidden' ? 'hidden' : 'shown'}
                                  ?disabled=${!attrEditEnabled}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${[
                                    { value: "shown", label: t(this.hass,"editor.attr_edit_value_position_visible") },
                                    { value: "hidden", label: t(this.hass,"editor.attr_edit_value_position_hidden") },
                                  ]}
                                  @selected=${(e)=> this._attrStepperValueChanged(rIdx,cIdx,e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                            ` : nothing}

                            ${(attrEditControl === 'color' || attrEditControl === 'color_sat') ? html`
                              <div class="cell-grid cell-wide" style="margin-bottom: 0;">
                                <ha-select
                                  .label=${t(this.hass, 'editor.attr_edit_swatch_view')}
                                  .value=${attrEdit.swatch_view || 'color'}
                                  ?disabled=${!attrEditEnabled}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${[
                                    { value: 'brightness', label: t(this.hass, 'editor.attr_edit_swatch_view_brightness') },
                                    { value: 'color', label: t(this.hass, 'editor.attr_edit_swatch_view_color') },
                                    { value: 'color_temp', label: t(this.hass, 'editor.attr_edit_swatch_view_color_temp') },
                                  ]}
                                  @selected=${(e)=> this._attrSwatchViewChanged(rIdx, cIdx, e)}
                                  @closed=${(e)=> e.stopPropagation()}>
                                </ha-select>
                              </div>
                            ` : nothing}

                            ${attrEditControl === 'color' ? html`
                              <div class="cell-grid cell-wide muted" style="margin: 0;">${t(this.hass,"editor.attr_edit_color_hint")}</div>
                              <div class="cols1">
                                <fcc-textfield
                                  .label=${t(this.hass,"editor.attr_edit_color_hue_path")}
                                  .value=${attrEdit.hue_path || ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'hue_path',e)}>
                                </fcc-textfield>
                              </div>
                              <div class="cols1">
                                <fcc-textfield
                                  .label=${t(this.hass,"editor.attr_edit_color_sat_path")}
                                  .value=${attrEdit.sat_path || ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'sat_path',e)}>
                                </fcc-textfield>
                              </div>
                              <div class="cols1">
                                <fcc-textfield
                                  type="number"
                                  .label=${t(this.hass,"editor.attr_edit_color_sat_fallback")}
                                  .value=${attrEdit.sat_fallback ?? ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditNumber(rIdx,cIdx,'sat_fallback',e)}>
                                </fcc-textfield>
                              </div>
                            ` : (attrEditControl === 'color_sat' ? html`
                              <div class="cell-grid cell-wide muted" style="margin: 0;">${t(this.hass,"editor.attr_edit_color_sat_hint")}</div>
                              <div class="cols1">
                                <fcc-textfield
                                  .label=${t(this.hass,"editor.attr_edit_color_hue_path")}
                                  .value=${attrEdit.hue_path || ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'hue_path',e)}>
                                </fcc-textfield>
                              </div>
                              <div class="cols1">
                                <fcc-textfield
                                  .label=${t(this.hass,"editor.attr_edit_color_sat_path")}
                                  .value=${attrEdit.sat_path || ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditText(rIdx,cIdx,'sat_path',e)}>
                                </fcc-textfield>
                              </div>
                            ` : nothing)}

                            ${attrEditControl === 'switch' ? html`
                              <div class="cols2">
                                <fcc-textfield
                                  .label=${t(this.hass,"editor.attr_edit_checked")}
                                  .value=${attrEdit.checked ?? true}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditLiteral(rIdx,cIdx,'checked',e)}>
                                </fcc-textfield>
                                <fcc-textfield
                                  .label=${t(this.hass,"editor.attr_edit_unchecked")}
                                  .value=${attrEdit.unchecked ?? false}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditLiteral(rIdx,cIdx,'unchecked',e)}>
                                </fcc-textfield>
                              </div>
                            ` : (attrEditControl === 'slider' || attrEditControl === 'number' || attrEditControl === 'stepper' || attrEditControl === 'color_sat' ? html`
                              <div class="cols3">
                                <fcc-textfield
                                  type="number"
                                  .label=${t(this.hass,"editor.attr_edit_min")}
                                  placeholder=${t(this.hass,"editor.attr_edit_slider_number_hint")}
                                  .value=${attrEdit.min ?? ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditNumber(rIdx,cIdx,'min',e)}>
                                </fcc-textfield>
                                <fcc-textfield
                                  type="number"
                                  .label=${t(this.hass,"editor.attr_edit_max")}
                                  placeholder=${t(this.hass,"editor.attr_edit_slider_number_hint")}
                                  .value=${attrEdit.max ?? ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditNumber(rIdx,cIdx,'max',e)}>
                                </fcc-textfield>
                                <fcc-textfield
                                  type="number"
                                  .label=${t(this.hass,"editor.attr_edit_step")}
                                  placeholder=${t(this.hass,"editor.attr_edit_slider_number_hint")}
                                  .value=${attrEdit.step ?? ''}
                                  ?disabled=${!attrEditEnabled}
                                  @input=${(e)=> this._updateAttrEditNumber(rIdx,cIdx,'step',e)}>
                                </fcc-textfield>
                              </div>
                            ` : html``)}
                          </div>
                        </details>
                          
                        <!-- PRZESKALOWANIE -->
                        <details style="margin-top:12px;">
                          <summary style="cursor:pointer;font-weight:600;">
                            ${t(this.hass, 'editor.scale_title')}
                          </summary>
                          <div class="muted dyn-hint">${t(this.hass, 'editor.scale_hint')}</div>
                          <div class="option group scale full">
                                  <fcc-textfield class="mini"
                                    type="number"
                                    .label=${t(this.hass,"editor.scale_in_min")}
                                    .value=${cell.scale_in_min ?? ''}
                                    @input=${(e)=>this._cellScaleChanged(rIdx,cIdx,'scale_in_min',e)}>
                                  </fcc-textfield>
                                  <fcc-textfield class="mini"
                                    type="number"
                                    .label=${t(this.hass,"editor.scale_in_max")}
                                    .value=${cell.scale_in_max ?? ''}
                                    @input=${(e)=>this._cellScaleChanged(rIdx,cIdx,'scale_in_max',e)}>
                                  </fcc-textfield>
                                  <fcc-textfield class="mini"
                                    type="number"
                                    .label=${t(this.hass,"editor.scale_out_min")}
                                    .value=${cell.scale_out_min ?? ''}
                                    @input=${(e)=>this._cellScaleChanged(rIdx,cIdx,'scale_out_min',e)}>
                                  </fcc-textfield>
                                  <fcc-textfield class="mini"
                                    type="number"
                                    .label=${t(this.hass,"editor.scale_out_max")}
                                    .value=${cell.scale_out_max ?? ''}
                                    @input=${(e)=>this._cellScaleChanged(rIdx,cIdx,'scale_out_max',e)}>
                                  </fcc-textfield>
                          </div>
                        </details>
                      ` : isChart ? html`
                        <div class="cell-grid cell-wide">
                          ${customElements.get('ha-entity-picker') ? html`
                            <ha-entity-picker
                              .hass=${this.hass}
                              .value=${cell.value || ''}
                              allow-custom-entity
                              @value-changed=${(e)=>this._onEntityPicked(rIdx,cIdx,e)}>
                            </ha-entity-picker>
                          ` : html`
                            <input list="entities-list" .value=${cell.value || ''} placeholder=${t(this.hass,"placeholder.entity")}
                              @input=${(e) => this._cellValueChanged(rIdx, cIdx, e)} />
                          `}
                        </div>
                        <div class="cell-grid cell-wide">
                          <fcc-combobox
                            .label=${t(this.hass,"placeholder.chart_attribute_path")}
                            .value=${cell.attribute || ''}
                            .suggestions=${this._buildChartAttrSuggestions(cell.value, (this.config?.rows?.[rIdx]?.cells?.[cIdx]?.attribute || '')) || []}
                            @input=${(e)=>{ this._cellAttributeChanged(rIdx,cIdx,e); }}>
                          </fcc-combobox>
                        </div>
                        <div class="cell-grid cell-wide">
                          <fcc-textfield
                            type="number"
                            step="any"
                            .label=${t(this.hass,"editor.chart_hours")}
                            .placeholder=${"24"}
                            .value=${cell.chart_hours ?? ''}
                            @input=${(e)=>this._cellChartNumberChanged(rIdx, cIdx, 'chart_hours', e)}>
                          </fcc-textfield>
                        </div>
                        <div class="cell-grid cell-wide">
                          <fcc-textfield
                            type="number"
                            step="any"
                            .label=${t(this.hass,"editor.chart_height")}
                            .placeholder=${"28"}
                            .value=${cell.chart_height ?? ''}
                            @input=${(e)=>this._cellChartNumberChanged(rIdx, cIdx, 'chart_height', e)}>
                          </fcc-textfield>
                        </div>
                        <div class="cell-grid cell-wide">
                          <ha-select
                            .label=${t(this.hass,"editor.chart_style")}
                            .value=${cell.chart_style || 'area'}
                            naturalMenuWidth
                            fixedMenuPosition
                            .options=${[
                              { value: "area", label: t(this.hass,"editor.chart_style_area") },
                              { value: "line", label: t(this.hass,"editor.chart_style_line") },
                              { value: "step", label: t(this.hass,"editor.chart_style_step") },
                              { value: "bar", label: t(this.hass,"editor.chart_style_bar") },
                            ]}
                            @selected=${(e)=>this._cellChartStyleChanged(rIdx, cIdx, e)}
                            @closed=${(e)=>e.stopPropagation()}>
                          </ha-select>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_gaps === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_gaps', e)} />
                            ${t(this.hass,"editor.chart_gaps")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_tooltip === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_tooltip', e)} />
                            ${t(this.hass,"editor.chart_tooltip")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_axis_y === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_axis_y', e)} />
                            ${t(this.hass,"editor.chart_axis_y")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_axis_x === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_axis_x', e)} />
                            ${t(this.hass,"editor.chart_axis_x")}
                          </label>
                        </div>
                      ` : isIcon ? html`
                        <div class="cell-grid cell-wide">
                          ${customElements.get('ha-icon-picker') ? html`
                            <ha-icon-picker
                              .hass=${this.hass}
                              .label=${t(this.hass,"editor.icon_label")}
                              .value=${cell.value || ''}
                              @value-changed=${(e)=> this._cellValueChanged(rIdx,cIdx,{target:{value: e.detail?.value || ''}})}>
                            </ha-icon-picker>
                          ` : html`
                            <fcc-textfield
                              .label=${t(this.hass,"editor.icon_label")}
                              .value=${cell.value || ''}
                              .placeholder=${t(this.hass,"placeholder.icon")}
                              @input=${(e)=>this._cellValueChanged(rIdx,cIdx,e)}>
                            </fcc-textfield>
                          `}
                        </div>
                      ` : html`
                        <div class="cell-grid cell-wide">
                          <fcc-textfield
                            .label=${t(this.hass,"editor.string_label")}
                            .value=${cell.value || ''}
                            .placeholder=${t(this.hass,"placeholder.string")}
                            @input=${(e)=>this._cellValueChanged(rIdx,cIdx,e)}>
                          </fcc-textfield>
                        </div>
                      `}

                      ${isChart ? html`
                        <details style="margin-top:12px;">
                          <summary style="cursor:pointer;font-weight:600;">
                            ${t(this.hass, 'editor.chart_lines_title')}
                          </summary>
                          <div style="margin-top:10px;">
                            ${this._renderChartLinesEditor(cell.chart_lines, (chart_lines) => this._patchCell(rIdx, cIdx, { chart_lines }))}
                          </div>
                        </details>
                      ` : nothing}

                      <!-- APPEARANCE SECTION -->
<details style="margin-top:12px;">
  <summary style="cursor:pointer;font-weight:600;">
    ${t(this.hass, 'editor.appearance')}
  </summary>
                      ${isChart ? nothing : html`
                      <!-- WYRÓWNANIE -->
                      <div class="cell-grid cell-wide" style="margin-top: 10px;">
                        <ha-select
                          .label=${t(this.hass, "editor.align")}
                          .value=${cell.align || 'right'}
                          .options=${[
                            { value: "left", label: t(this.hass,"align.left") },
                            { value: "center", label: t(this.hass,"align.center") },
                            { value: "right", label: t(this.hass,"align.right") },
                          ]}
                          @selected=${(e) => this._cellAlignChanged(rIdx, cIdx, e)}
                          @closed=${(e)=>e.stopPropagation()}>
                        </ha-select>
                      </div>
                      `}

                      <!-- TRANSFORMACJA -->
                      ${(cell.type === 'string' || cell.type === 'entity') ? html`
                        <div class="cell-grid cell-wide">
                          <ha-select
                            .label=${t(this.hass,"editor.text_transform")}
                            .value=${st.text_transform || ''}
                            .options=${[
                              { value: "" , label: "" },
                              { value: "uppercase", label: "uppercase" },
                              { value: "lowercase", label: "lowercase" },
                              { value: "capitalize", label: "capitalize" },
                            ]}
                            @selected=${(e)=>this._styleValue(rIdx,cIdx,'text_transform',e)}
                            @closed=${(e)=>e.stopPropagation()}>
                          </ha-select>
                        </div>
                      ` : ''}

                      ${isEntity ? html`
                        <!-- JEDNOSTKA Z ENCJI -->
                        <div class="cell-grid cell-wide">
                          <div class="option unit option-stack">
                            <label>
                              <input type="checkbox"
                                   .checked=${cell.use_entity_unit !== false}
                                   @change=${(e) => this._cellUseEntityUnitChanged(rIdx, cIdx, e)} />
                              <span class="label">${t(this.hass,"editor.unit_from_entity")}</span>
                            </label>
                            ${cell.use_entity_unit === false ? html`
                              <fcc-textfield
                                .label=${""}
                                .placeholder=${"°C"}
                                .value=${cell.unit || ''}
                                @input=${(e) => this._cellUnitChanged(rIdx, cIdx, e)}>
                              </fcc-textfield>
                            ` : nothing}
                          </div>
                        </div>

                        ${isNumeric ? html`
                          <div class="cell-grid cell-wide" style="margin-bottom: 8px;">
                            <ha-select
                              .label=${t(this.hass,"editor.precision")}
                              .value=${(cell.precision ?? '').toString()}
                              .options=${[
                                { value: "", label: "" },
                                { value: "2", label: t(this.hass,"precision.two") },
                                { value: "1", label: t(this.hass,"precision.one") },
                                { value: "0", label: t(this.hass,"precision.int") },
                              ]}
                              @selected=${(e)=>this._cellPrecisionChanged(rIdx,cIdx,e)}
                              @closed=${(e)=>e.stopPropagation()}>
                            </ha-select>
                          </div>
                        ` : ''}
                      ` : ''}

                      ${(cell.type === 'string' || cell.type === 'entity') ? html`
                        <!-- TLO -->
                        <div class="cell-grid cell-wide" style="margin-bottom:0;">
                          <div class="inline">
                            <fcc-textfield
                            .label=${t(this.hass,"editor.background_color")}
                            .placeholder=${"#ff5722 | red | var(--color)"}
                            .value=${st.background || ''}
                            @input=${(e)=>this._styleValue(rIdx,cIdx,'background',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'background')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>
                          </div>
                        </div>

                        <!-- KOLOR -->
                        <div class="cell-grid cell-wide" style="margin-bottom:0;">
                          <div class="inline">
                            <fcc-textfield
                            .label=${t(this.hass,"editor.content_color")}
                            .placeholder=${"#ff5722 | red | var(--color)"}
                            .value=${st.color || ''}
                            @input=${(e)=>this._styleValue(rIdx,cIdx,'color',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'color')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>

                          </div>
                        </div>
                        ${ showEntityIconSize ? html`
                          <div class="cell-grid cell-wide">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.icon_size")}
                              .placeholder=${"24px | 1.4rem"}
                              .value=${st.icon_size || ''}
                              @input=${(e)=>this._styleValue(rIdx,cIdx,'icon_size',e)}>
                            </fcc-textfield>
                          </div>
                        ` : ''}
                        <!-- ROZMIAR -->
                        <div class="cell-grid cell-wide">
                          <fcc-textfield
                            .label=${t(this.hass,"editor.text_size")}
                            .placeholder=${"14px | 1.1rem | 120%"}
                            .value=${st.font_size || ''}
                            @input=${(e)=>this._styleValue(rIdx,cIdx,'font_size',e)}>
                          </fcc-textfield>
                        </div>

                        <!-- ODSTĘPY MIĘDZY LITERAMI -->
                        <div class="cell-grid cell-wide">
                          <fcc-textfield
                            .label=${t(this.hass,"editor.letter_spacing")}
                            .placeholder=${"0.08em | -0.3px"}
                            .value=${st.letter_spacing || ''}
                            @input=${(e)=>this._styleValue(rIdx,cIdx,'letter_spacing',e)}>
                          </fcc-textfield>
                        </div>

                        <!-- POJEDYNCZE CHECKBOXY -->
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${!!st.bold} @change=${(e)=>this._styleToggle(rIdx,cIdx,'bold',e)} />
                            ${t(this.hass,"style.bold")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${!!st.italic} @change=${(e)=>this._styleToggle(rIdx,cIdx,'italic',e)} />
                            ${t(this.hass,"style.italic")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${st.underline ?? false} @change=${(e)=>this._styleToggle(rIdx,cIdx,'underline',e)} />
                            ${t(this.hass,"style.underline")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${!!st.strike} @change=${(e)=>this._styleToggle(rIdx,cIdx,'strike',e)} />
                            ${t(this.hass,"style.strike")}
                          </label>
                        </div>
                      ` : ''}

                      ${isChart ? html`
                        <div class="cell-grid cell-wide" style="margin-top:10px;margin-bottom:0;">
                          <div class="inline">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.background_color")}
                              .placeholder=${"#ff5722 | red | var(--primary-color)"}
                              .value=${st.background || ''}
                              @input=${(e)=>this._styleValue(rIdx,cIdx,'background',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'background')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>
                          </div>
                        </div>
                        <div class="cell-grid cell-wide" style="margin-bottom:0;">
                          <div class="inline">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.chart_fill")}
                              .placeholder=${"#ff5722 | red | var(--primary-color)"}
                              .value=${st.chart_fill || ''}
                              @input=${(e)=>this._styleValue(rIdx,cIdx,'chart_fill',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'chart_fill')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>
                          </div>
                        </div>
                        <div class="cell-grid cell-wide" style="margin-bottom:0;">
                          <div class="inline">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.chart_color")}
                              .placeholder=${"#ff5722 | red | var(--primary-color)"}
                              .value=${st.color || ''}
                              @input=${(e)=>this._styleValue(rIdx,cIdx,'color',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'color')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>
                          </div>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_nice === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_nice', e)} />
                            ${t(this.hass,"editor.chart_nice")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_avg === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_avg', e)} />
                            ${t(this.hass,"editor.chart_show_avg")}
                          </label>
                        </div>
                        <div class="cell-grid cell-wide">
                          <label class="option full">
                            <input type="checkbox" .checked=${cell.chart_value === true} @change=${(e)=>this._cellChartFlagChanged(rIdx, cIdx, 'chart_value', e)} />
                            ${t(this.hass,"editor.chart_value")}
                          </label>
                        </div>
                      ` : ''}

                      ${isIcon ? html`
                        <div class="cols2 rule-color-row">
                          <div class="inline">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.background_color")}
                              .placeholder=${"#ff5722 | red | var(--primary-color)"}
                              .value=${st.background || ''}
                              @input=${(e)=>this._styleValue(rIdx,cIdx,'background',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'background')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>
                          </div>

                          <div class="inline">
                            <fcc-textfield
                              .label=${t(this.hass,"editor.icon_color")}
                              .placeholder=${"#ff5722 | red | var(--primary-color)"}
                              .value=${st.color || ''}
                              @input=${(e)=>this._styleValue(rIdx,cIdx,'color',e)}>
                            </fcc-textfield>
                            <button class="toggle" title="Palette" @click=${(ev) => this._onPaletteClick(ev, rIdx, cIdx, 'color')}>
                              <ha-icon icon="mdi:palette"></ha-icon>
                            </button>
                          </div>
                        </div>

                        <div class="cell-grid cell-wide">
                          <fcc-textfield
                            .label=${t(this.hass,"editor.icon_size")}
                            .placeholder=${"24px | 1.4rem"}
                            .value=${st.icon_size || ''}
                            @input=${(e)=>this._styleValue(rIdx,cIdx,'icon_size',e)}>
                          </fcc-textfield>
                        </div>
                      ` : ''}

                        <div class="cell-grid cell-wide" style="margin-top:8px;">
                          <div class="option full option-stack">
                            <label>
                              <input type="checkbox"
                                     .checked=${cellCustomTemplateEnabled}
                                     @change=${(e)=>this._toggleCellCustomTemplate(rIdx, cIdx, e)} />
                              <span class="label">${t(this.hass,'editor.cell_custom_template')}</span>
                            </label>
                            ${cellCustomTemplateEnabled ? html`
                              ${this._renderCodeEditor('cell', cellCustomTemplateValue, (value) => this._updateCellCustomTemplate(rIdx, cIdx, { target: { value } }))}
                              <div class="muted">
                                ${t(this.hass,'editor.cell_custom_template_hint')}
                                <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#templates">${t(this.hass, 'editor.template_reference')}</a>
                              </div>
                            ` : nothing}
                          </div>
                        </div>

                        <div class="cell-grid cell-wide" style="margin-top:8px;">
                          <div class="option full option-stack">
                            <label>
                              <input type="checkbox"
                                     .checked=${cellCustomCssEnabled}
                                     @change=${(e)=>this._toggleCellCustomCss(rIdx, cIdx, e)} />
                              <span class="label">${t(this.hass,'editor.custom_css')}</span>
                            </label>
                            ${cellCustomCssEnabled ? html`
                              ${this._renderCodeEditor('cell', cellCustomCssValue, (value) => this._updateCellCustomCss(rIdx, cIdx, { target: { value } }))}
                            ` : nothing}
                          </div>
                        </div>

                      </details>

                      <!-- Tap & Hold Actions -->
                      <details style="margin-top:12px;">
                        <summary style="cursor:pointer;font-weight:600;">
                          ${t(this.hass, 'editor.advanced')}
                        </summary>

                        <div class="muted dyn-hint">${t(this.hass, 'editor.actions_hint')}</div>


                        <div class="action-sections" style="margin-top:8px;">
                          <div class="action-block" style="background: linear-gradient(90deg,rgba(255, 0, 0, 1) 4px, rgba(255, 0, 0, 0) 0%);">
                            <ha-form
                              .hass=${this.hass}
                              .data=${{ tap_action: dclone(cell.tap_action) }}
                              .schema=${[{ name: 'tap_action', selector: mkSelector() }]}
                              .computeLabel=${this._computeActionLabel}
                              @value-changed=${(ev) => this._onActionsChanged(rIdx, cIdx, ev)}
                            ></ha-form>
                            ${this._renderActionConfirmation(rIdx, cIdx, 'tap_action', cell.tap_action)}
                          </div>
                          <div class="action-block" style="background: linear-gradient(90deg,rgba(0, 255, 0, 1) 4px, rgba(0, 255, 0, 0) 0%);">
                            <ha-form
                              .hass=${this.hass}
                              .data=${{ hold_action: dclone(cell.hold_action) }}
                              .schema=${[{ name: 'hold_action', selector: mkSelector() }]}
                              .computeLabel=${this._computeActionLabel}
                              @value-changed=${(ev) => this._onActionsChanged(rIdx, cIdx, ev)}
                            ></ha-form>
                            ${this._renderActionConfirmation(rIdx, cIdx, 'hold_action', cell.hold_action)}
                          </div>
                          <div class="action-block" style="background: linear-gradient(90deg,rgba(0, 0, 255, 1) 4px, rgba(0, 0, 255, 0) 0%);">
                            <ha-form
                              .hass=${this.hass}
                              .data=${{ double_tap_action: dclone(cell.double_tap_action) }}
                              .schema=${[{ name: 'double_tap_action', selector: mkSelector() }]}
                              .computeLabel=${this._computeActionLabel}
                              @value-changed=${(ev) => this._onActionsChanged(rIdx, cIdx, ev)}
                            ></ha-form>
                            ${this._renderActionConfirmation(rIdx, cIdx, 'double_tap_action', cell.double_tap_action)}
                          </div>
                        </div>

                        
                      </details>
                      <!-- DYNAMIC COLORING -->
                      <details style="margin-top:12px;">
                        <summary style="cursor:pointer;font-weight:600;">
                          ${t(this.hass, 'editor.dynamic_title')}
                        </summary>

                        <div class="muted dyn-hint">
                          ${t(this.hass, 'editor.dynamic_hint')}
                          <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#dynamic-rules">${t(this.hass, 'editor.dynamic_docs')}</a>.
                        </div>

                        ${ (Array.isArray(cell?.dyn_color) ? cell.dyn_color : []).map((rule, ridx) => {
                          const conditions = this._normalizeRuleConditions(rule);
                          const match = this._normalizeRuleMatch(rule);
                          return html`
                          <div class="option group full">
                            <div class="cols1">
                              <div class="rulehdr">${this._ruleTitle(ridx)}</div>
                            </div>

                            <div class="cols1">
                              <ha-select
                                .label=${t(this.hass, 'dynamic.match')}
                                .value=${match}
                                .options=${[
                                  { value: "all", label: t(this.hass,'dynamic.match_all') },
                                  { value: "any", label: t(this.hass,'dynamic.match_any') },
                                ]}
                              @selected=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ match: e.detail?.value ?? e.target?.value })}
                              @closed=${(e)=>e.stopPropagation()}>
                            </ha-select>
                          </div>

                            ${conditions.map((cond, condIdx) => html`
                              <div class="option group full" style="margin:6px 0; padding:10px; border:1px dashed var(--divider-color,#ddd);">
                                <div class="cols1">
                                  <ha-entity-picker
                                    .hass=${this.hass}
                                    .value=${cond.entity || ''}
                                    allow-custom-entity
                                    @value-changed=${(e)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,{ entity: e.detail?.value || e.target.value })}>
                                  </ha-entity-picker>
                                </div>

                                <div class="cols1">
                                  <fcc-combobox
                                    class="attr-input"
                                    .label=${t(this.hass,"placeholder.attribute_path")}
                                    .value=${cond.attr || ''}
                                    .suggestions=${this._buildAttrSuggestionsForEntity(cond.entity, cond.attr || '') || []}
                                    @input=${(e)=> this._updateCondition(rIdx,cIdx,ridx,condIdx,{ attr: (e.target.value||'') })}>
                                  </fcc-combobox>
                                </div>

                                <div class="cols2">
                                  <ha-select
                                    .label=${t(this.hass, 'dynamic.operator')}
                                    .value=${cond.op || '='}
                                    .options=${[
                                      { value: ">", label: ">" },
                                      { value: ">=", label: "≥" },
                                      { value: "<", label: "<" },
                                      { value: "<=", label: "≤" },
                                      { value: "=", label: "=" },
                                      { value: "!=", label: "≠" },
                                      { value: "between", label: t(this.hass,'dynamic.op_between') },
                                      { value: "contains", label: t(this.hass,'dynamic.op_contains') },
                                      { value: "not_contains", label: t(this.hass,'dynamic.op_not_contains') },
                                    ]}
                                    @selected=${(e)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,{ op: e.detail?.value ?? e.target?.value })}
                                    @closed=${(e)=>e.stopPropagation()}>
                                  </ha-select>

                                  ${ cond && cond.op === 'between' ? html`
                                    <div class="cols2">
                                      <fcc-textfield
                                        .label=${t(this.hass, 'dynamic.min')}
                                        .value=${cond.val || ''}
                                        ?disabled=${!!cond.val_entity}
                                        @input=${(e)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,{ val: e.target.value })}>
                                      </fcc-textfield>
                                      <fcc-textfield
                                        .label=${t(this.hass, 'dynamic.max')}
                                        .value=${cond.val2 || ''}
                                        ?disabled=${!!cond.val2_entity}
                                        @input=${(e)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,{ val2: e.target.value })}>
                                      </fcc-textfield>
                                    </div>
                                  ` : html`
                                    <fcc-textfield
                                      .label=${t(this.hass, 'editor.value')}
                                      .value=${cond.val || ''}
                                      ?disabled=${!!cond.val_entity}
                                      @input=${(e)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,{ val: e.target.value })}>
                                    </fcc-textfield>
                                  ` }
                                </div>

                                ${ cond && cond.op === 'between' ? html`
                                  ${this._renderConditionReferenceEditor(
                                    cond,
                                    (patch)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,patch),
                                    `dynref-${rIdx}-${cIdx}-${ridx}-${condIdx}-min`,
                                    'val',
                                    'dynamic.reference_min'
                                  )}
                                  ${this._renderConditionReferenceEditor(
                                    cond,
                                    (patch)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,patch),
                                    `dynref-${rIdx}-${cIdx}-${ridx}-${condIdx}-max`,
                                    'val2'
                                  )}
                                ` : this._renderConditionReferenceEditor(
                                  cond,
                                  (patch)=>this._updateCondition(rIdx,cIdx,ridx,condIdx,patch),
                                  `dynref-${rIdx}-${cIdx}-${ridx}-${condIdx}`,
                                  'val'
                                ) }

                                ${ conditions.length > 1 ? html`
                                  <div class="cols1 right">
                                    <button class="danger mini" @click=${()=>this._removeCondition(rIdx,cIdx,ridx,condIdx)}>
                                      ${t(this.hass,'dynamic.delete_condition')}
                                    </button>
                                  </div>
                                ` : nothing }
                              </div>
                            `)}

                            <div class="flex" style="margin:4px 0 10px;">
                              <button class="mini" @click=${()=>this._addCondition(rIdx,cIdx,ridx)}>➕ ${t(this.hass,'dynamic.add_condition')}</button>
                            </div>

                            <!-- Colors row: Background + Content 50/50 with pickers -->
                            <div class="cols2 rule-color-row">
                              <div class="inline">
                                <fcc-textfield
                                  .label=${t(this.hass, 'dynamic.bg')}
                                  .value=${rule.bg || ''}
                                  .placeholder=${"transparent | #ff5722 | red | var(--color)"}
                                  @input=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ bg: e.target.value })}>
                                </fcc-textfield>
                                <button class="toggle" title="Palette"
                                  @click=${(ev)=> this._onRuleColorPicker(ev, rIdx, cIdx, ridx, 'bg')}>
                                  <ha-icon icon="mdi:palette"></ha-icon>
                                </button>
                              </div>

                              <div class="inline">
                                <fcc-textfield
                                  .label=${t(this.hass, 'dynamic.fg')}
                                  .value=${rule.fg || ''}
                                  .placeholder=${"transparent | #ff5722 | red | var(--color)"}
                                  @input=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ fg: e.target.value })}>
                                </fcc-textfield>
                                <button class="toggle" title="Palette"
                                  @click=${(ev)=> this._onRuleColorPicker(ev, rIdx, cIdx, ridx, 'fg')}>
                                  <ha-icon icon="mdi:palette"></ha-icon>
                                </button>
                              </div>
                            </div>

                            <!-- Overwrite select -->
                            <div class="cols1" style="margin-bottom:8px;">
                              <ha-select
                                .label=${t(this.hass, 'dynamic.overwrite_label')}
                                .value=${rule.overwrite || ''}
                                .options=${[
                                  { value: "", label: "" },
                                  { value: "hide", label: t(this.hass, 'dynamic.overwrite_hide') },
                                  { value: "entity", label: t(this.hass, 'dynamic.overwrite_entity_metadata') },
                                  { value: "text", label: t(this.hass, 'dynamic.overwrite_text') },
                                  { value: "icon", label: t(this.hass, 'dynamic.overwrite_icon') },
                                  { value: "chart", label: t(this.hass, 'dynamic.overwrite_chart') },
                                ]}
                                @selected=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ overwrite: e.detail?.value ?? e.target?.value })}
                                @closed=${(e)=>e.stopPropagation()}>
                              </ha-select>
                            </div>

                            ${ (rule.overwrite || '') === 'entity' ? html`
                              <div class="cols1">
                                <ha-entity-picker
                                  .hass=${this.hass}
                                  .value=${rule.overwrite_entity || (conditions?.[0]?.entity) || ''}
                                  allow-custom-entity
                                  @value-changed=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ overwrite_entity: e.detail?.value || e.target.value })}>
                                </ha-entity-picker>
                              </div>
                              <div class="cols1">
                                <fcc-combobox
                                  class="attr-input"
                                  .label=${t(this.hass,"placeholder.attribute_path")}
                                  .value=${rule.overwrite_attr || ''}
                                  .suggestions=${this._buildAttrSuggestionsForEntity(rule.overwrite_entity || conditions?.[0]?.entity, rule.overwrite_attr || '') || []}
                                  @input=${(e)=> this._updateRule(rIdx,cIdx,ridx,{ overwrite_attr: (e.target.value||'') })}>
                                </fcc-combobox>
                              </div>
                              <div class="cols1">
                                <fcc-textfield class="mask-input"
                                  .label=${t(this.hass,"editor.datetime_format")}
                                  .value=${rule.overwrite_datetime_format || ''}
                                  .placeholder=${t(this.hass,"placeholder.datetime_format")}
                                  @input=${(e)=> this._updateRule(rIdx,cIdx,ridx,{
                                    overwrite_datetime_format: (e.target?.value || '').trim()
                                      ? e.target.value
                                      : undefined
                                  })}>
                                </fcc-textfield>
                                ${this._renderDateTimeTokensHelp()}
                              </div>
                              <div class="cols1">
                                <ha-select
                                  .label=${t(this.hass, 'editor.entity_display_label')}
                                  .value=${rule.overwrite_entity_display || 'value'}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${this._entityDisplayOptions(rule.overwrite_entity || cell?.value)}
                                  @selected=${(e)=>this._updateRuleEntityDisplay(rIdx,cIdx,ridx,e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                              <div class="cols1">
                                <details style="margin-top:12px;">
                                  <summary style="cursor:pointer;font-weight:600;">
                                    ${t(this.hass, 'editor.scale_title')}
                                  </summary>

                                  <div class="muted dyn-hint">${t(this.hass, 'editor.scale_hint')}</div>
                                  <div class="option group scale full">
                                          <fcc-textfield class="mini"
                                            type="number"
                                            .label=${t(this.hass,"editor.scale_in_min")}
                                            .value=${rule.overwrite_scale_in_min ?? ''}
                                            @input=${(e)=>this._updateRuleScale(rIdx,cIdx,ridx,'overwrite_scale_in_min',e)}>
                                          </fcc-textfield>
                                          <fcc-textfield class="mini"
                                            type="number"
                                            .label=${t(this.hass,"editor.scale_in_max")}
                                            .value=${rule.overwrite_scale_in_max ?? ''}
                                            @input=${(e)=>this._updateRuleScale(rIdx,cIdx,ridx,'overwrite_scale_in_max',e)}>
                                          </fcc-textfield>
                                          <fcc-textfield class="mini"
                                            type="number"
                                            .label=${t(this.hass,"editor.scale_out_min")}
                                            .value=${rule.overwrite_scale_out_min ?? ''}
                                            @input=${(e)=>this._updateRuleScale(rIdx,cIdx,ridx,'overwrite_scale_out_min',e)}>
                                          </fcc-textfield>
                                          <fcc-textfield class="mini"
                                            type="number"
                                            .label=${t(this.hass,"editor.scale_out_max")}
                                            .value=${rule.overwrite_scale_out_max ?? ''}
                                            @input=${(e)=>this._updateRuleScale(rIdx,cIdx,ridx,'overwrite_scale_out_max',e)}>
                                          </fcc-textfield>
                                  </div>                                  
                                </details>
                              </div>
                            ` : html`` }

                            ${ (rule.overwrite || '') === 'text' ? html`
                              <div class="cols1">
                                <fcc-textfield class="mask-input" style="margin-top: 0;"
                                  .label=${t(this.hass, 'dynamic.text')}
                                  .value=${rule.text || ''}
                                  @input=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ text: e.target.value })}>
                                </fcc-textfield>
                              </div>
                            ` : html`` }

                            ${ (rule.overwrite || '') === 'icon' ? html`
                              <div class="cols1">
                                ${customElements.get('ha-icon-picker') ? html`
                                  <ha-icon-picker
                                    .hass=${this.hass}
                                    .label=${t(this.hass,"editor.icon_label")}
                                    .value=${rule.icon || ''}
                                    @value-changed=${(e)=> this._updateRule(rIdx,cIdx,ridx,{ icon: e.detail?.value || '' })}>
                                  </ha-icon-picker>
                                ` : html`
                                  <fcc-textfield
                                    .label=${t(this.hass,"editor.icon_label")}
                                    .value=${rule.icon || ''}
                                    .placeholder=${t(this.hass,"placeholder.icon")}
                                    @input=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ icon: e.target.value })}>
                                  </fcc-textfield>
                                `}
                              </div>
                              <div class="cols1" style="margin-bottom: 8px;">
                                <fcc-textfield class="mask-input"
                                  .label=${t(this.hass, 'dynamic.icon_optional_text')}
                                  .value=${rule.icon_text || ''}
                                  @input=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ icon_text: e.target.value })}>
                                </fcc-textfield>
                              </div>
                              <div class="cols1">
                                <div class="inline">
                                  <fcc-textfield
                                    .label=${t(this.hass, 'dynamic.icon_color')}
                                    .value=${rule.icon_color || ''}
                                    .placeholder=${"#ff5722 | red | var(--color)"}
                                    @input=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ icon_color: e.target.value })}>
                                  </fcc-textfield>
                                  <button class="toggle" title="Palette"
                                    @click=${(ev)=> this._onRuleColorPicker(ev, rIdx, cIdx, ridx, 'icon_color')}>
                                    <ha-icon icon="mdi:palette"></ha-icon>
                                  </button>
                                </div>
                              </div>
                            ` : html`` }

                            ${ (rule.overwrite || '') === 'chart' ? html`
                              <div class="chart-overwrite">
                              <div class="cols1">
                                <ha-entity-picker
                                  .hass=${this.hass}
                                  .value=${rule.overwrite_entity || (conditions?.[0]?.entity) || ''}
                                  allow-custom-entity
                                  @value-changed=${(e)=>this._updateRule(rIdx,cIdx,ridx,{ overwrite_entity: e.detail?.value || e.target.value })}>
                                </ha-entity-picker>
                              </div>
                              <div class="cols1">
                                <fcc-combobox
                                  class="attr-input"
                                  .label=${t(this.hass,"placeholder.chart_attribute_path")}
                                  .value=${rule.overwrite_attr || ''}
                                  .suggestions=${this._buildChartAttrSuggestions(rule.overwrite_entity || conditions?.[0]?.entity || cell?.value, rule.overwrite_attr || '') || []}
                                  @input=${(e)=> this._updateRule(rIdx,cIdx,ridx,{ overwrite_attr: (e.target?.value || '').trim() || undefined })}>
                                </fcc-combobox>
                              </div>
                              <div class="cols1">
                                <fcc-textfield
                                  type="number"
                                  step="any"
                                  .label=${t(this.hass,"editor.chart_hours")}
                                  .placeholder=${"24"}
                                  .value=${rule.overwrite_chart_hours ?? ''}
                                  @input=${(e)=>this._updateRuleChartNumber(rIdx, cIdx, ridx, 'overwrite_chart_hours', e)}>
                                </fcc-textfield>
                              </div>
                              <div class="cols1">
                                <fcc-textfield
                                  type="number"
                                  step="any"
                                  .label=${t(this.hass,"editor.chart_height")}
                                  .placeholder=${"28"}
                                  .value=${rule.overwrite_chart_height ?? ''}
                                  @input=${(e)=>this._updateRuleChartNumber(rIdx, cIdx, ridx, 'overwrite_chart_height', e)}>
                                </fcc-textfield>
                              </div>
                              <div class="cols1">
                                <ha-select
                                  .label=${t(this.hass,"editor.chart_style")}
                                  .value=${rule.chart_style || 'area'}
                                  naturalMenuWidth
                                  fixedMenuPosition
                                  .options=${[
                                    { value: "area", label: t(this.hass,"editor.chart_style_area") },
                                    { value: "line", label: t(this.hass,"editor.chart_style_line") },
                                    { value: "step", label: t(this.hass,"editor.chart_style_step") },
                                    { value: "bar", label: t(this.hass,"editor.chart_style_bar") },
                                  ]}
                                  @selected=${(e)=>this._updateRuleChartStyle(rIdx, cIdx, ridx, e)}
                                  @closed=${(e)=>e.stopPropagation()}>
                                </ha-select>
                              </div>
                              ${['chart_gaps','chart_nice','chart_avg','chart_value','chart_tooltip','chart_axis_y','chart_axis_x'].map((key) => html`
                                <div class="cols1">
                                  <label class="option full">
                                    <input type="checkbox" .checked=${rule[key] === true} @change=${(e)=>this._updateRuleChartFlag(rIdx, cIdx, ridx, key, e)} />
                                    ${t(this.hass, key === 'chart_avg' ? 'editor.chart_show_avg' : `editor.${key}`)}
                                  </label>
                                </div>
                              `)}
                              ${this._renderChartLinesEditor(rule.chart_lines, (chart_lines) => this._updateRule(rIdx, cIdx, ridx, { chart_lines }))}
                              </div>
                            ` : html`` }

                            <div class="cols1 right">
                              <button class="danger mini" @click=${()=>this._removeRule(rIdx,cIdx,ridx)}>
                                ${t(this.hass, 'dynamic.delete_rule', { n: ridx + 1 })}
                              </button>
                            </div>
                          </div>
                        `;
                        })}

                        <div class="flex" style="margin-top:6px;">
                          <button class="mini" @click=${()=>this._addRule(rIdx,cIdx)}>➕ ${t(this.hass,'dynamic.add_rule')}</button>
                        </div>
                      </details>

                      <div style="border-top:1px solid var(--divider-color, #e0e0e0); margin:16px 0 12px;"></div>

                      <details style="margin-top:0;">
                        <summary style="cursor:pointer;font-weight:600;">
                          ${t(this.hass, isHeaderRow ? 'editor.dynamic_row_title_header' : 'editor.dynamic_row_title')}
                        </summary>

                        <div class="muted dyn-hint">
                          ${t(this.hass, 'editor.dynamic_hint')}
                          <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#dynamic-rules">${t(this.hass, 'editor.dynamic_docs')}</a>.
                        </div>

                        ${rowRules.map((rule, ridx) => {
                          const conditions = this._normalizeRuleConditions(rule);
                          const match = this._normalizeRuleMatch(rule);
                          return html`
                          <div class="option group full">
                            <div class="cols1">
                              <div class="rulehdr">${this._ruleTitle(ridx)}</div>
                            </div>

                            <div class="cols1">
                              <ha-select
                                .label=${t(this.hass, 'dynamic.match')}
                                .value=${match}
                                .options=${[
                                  { value: "all", label: t(this.hass,'dynamic.match_all') },
                                  { value: "any", label: t(this.hass,'dynamic.match_any') },
                                ]}
                                @selected=${(e)=>this._updateRowRule(rIdx,ridx,{ match: e.detail?.value ?? e.target?.value })}
                                @closed=${(e)=>e.stopPropagation()}>
                              </ha-select>
                            </div>

                            ${conditions.map((cond, condIdx) => html`
                              <div class="option group full" style="margin:6px 0; padding:10px; border:1px dashed var(--divider-color,#ddd);">
                                <div class="cols1">
                                  <ha-entity-picker
                                    .hass=${this.hass}
                                    .value=${cond?.entity || ''}
                                    allow-custom-entity
                                    @value-changed=${(e)=>this._updateRowCondition(rIdx,ridx,condIdx,{ entity: e.detail?.value || e.target.value })}>
                                  </ha-entity-picker>
                                </div>

                                <div class="cols1">
                                  <fcc-combobox
                                    class="attr-input"
                                    .label=${t(this.hass,"placeholder.attribute_path")}
                                    .value=${cond?.attr || ''}
                                    .suggestions=${this._buildAttrSuggestionsForEntity(cond?.entity, cond?.attr || '') || []}
                                    @input=${(e)=> this._updateRowCondition(rIdx,ridx,condIdx,{ attr: (e.target.value||'') })}>
                                  </fcc-combobox>
                                </div>

                                <div class="cols2">
                                  <ha-select
                                    .label=${t(this.hass, 'dynamic.operator')}
                                    .value=${cond?.op || '='}
                                    .options=${[
                                      { value: ">", label: ">" },
                                      { value: ">=", label: "≥" },
                                      { value: "<", label: "<" },
                                      { value: "<=", label: "≤" },
                                      { value: "=", label: "=" },
                                      { value: "!=", label: "≠" },
                                      { value: "between", label: t(this.hass,'dynamic.op_between') },
                                      { value: "contains", label: t(this.hass,'dynamic.op_contains') },
                                      { value: "not_contains", label: t(this.hass,'dynamic.op_not_contains') },
                                    ]}
                                    @selected=${(e)=>this._updateRowCondition(rIdx,ridx,condIdx,{ op: e.detail?.value ?? e.target?.value })}
                                    @closed=${(e)=>e.stopPropagation()}>
                                  </ha-select>

                                  ${ cond && cond.op === 'between' ? html`
                                    <div class="cols2">
                                      <fcc-textfield
                                        .label=${t(this.hass, 'dynamic.min')}
                                        .value=${cond?.val || ''}
                                        ?disabled=${!!cond?.val_entity}
                                        @input=${(e)=>this._updateRowCondition(rIdx,ridx,condIdx,{ val: e.target.value })}>
                                      </fcc-textfield>
                                      <fcc-textfield
                                        .label=${t(this.hass, 'dynamic.max')}
                                        .value=${cond?.val2 || ''}
                                        ?disabled=${!!cond?.val2_entity}
                                        @input=${(e)=>this._updateRowCondition(rIdx,ridx,condIdx,{ val2: e.target.value })}>
                                      </fcc-textfield>
                                    </div>
                                  ` : html`
                                    <fcc-textfield
                                      .label=${t(this.hass, 'editor.value')}
                                      .value=${cond?.val || ''}
                                      ?disabled=${!!cond?.val_entity}
                                      @input=${(e)=>this._updateRowCondition(rIdx,ridx,condIdx,{ val: e.target.value })}>
                                    </fcc-textfield>
                                  ` }
                                </div>

                                ${ cond && cond.op === 'between' ? html`
                                  ${this._renderConditionReferenceEditor(
                                    cond,
                                    (patch)=>this._updateRowCondition(rIdx,ridx,condIdx,patch),
                                    `rowdynref-${rIdx}-${ridx}-${condIdx}-min`,
                                    'val',
                                    'dynamic.reference_min'
                                  )}
                                  ${this._renderConditionReferenceEditor(
                                    cond,
                                    (patch)=>this._updateRowCondition(rIdx,ridx,condIdx,patch),
                                    `rowdynref-${rIdx}-${ridx}-${condIdx}-max`,
                                    'val2'
                                  )}
                                ` : this._renderConditionReferenceEditor(
                                  cond,
                                  (patch)=>this._updateRowCondition(rIdx,ridx,condIdx,patch),
                                  `rowdynref-${rIdx}-${ridx}-${condIdx}`,
                                  'val'
                                ) }

                                ${ conditions.length > 1 ? html`
                                  <div class="cols1 right">
                                    <button class="danger mini" @click=${()=>this._removeRowCondition(rIdx, ridx, condIdx)}>
                                      ${t(this.hass,'dynamic.delete_condition')}
                                    </button>
                                  </div>
                                ` : nothing }
                              </div>
                            `)}

                            <div class="flex" style="margin:4px 0 10px;">
                              <button class="mini" @click=${()=>this._addRowCondition(rIdx,ridx)}>➕ ${t(this.hass,'dynamic.add_condition')}</button>
                            </div>

                            <div class="cols2 rule-color-row">
                              <div class="inline">
                                <fcc-textfield
                                  .label=${t(this.hass, 'dynamic.bg')}
                                  .value=${rule?.bg || ''}
                                  .placeholder=${"transparent | #ff5722 | red | var(--color)"}
                                  @input=${(e)=>this._updateRowRule(rIdx,ridx,{ bg: e.target.value })}>
                                </fcc-textfield>
                                <button class="toggle" title="Palette"
                                  @click=${(ev)=> this._onRuleColorPicker(ev, rIdx, null, ridx, 'bg')}>
                                  <ha-icon icon="mdi:palette"></ha-icon>
                                </button>
                              </div>

                              <div class="inline">
                                <fcc-textfield
                                  .label=${t(this.hass, 'dynamic.fg')}
                                  .value=${rule?.fg || ''}
                                  .placeholder=${"transparent | #ff5722 | red | var(--color)"}
                                  @input=${(e)=>this._updateRowRule(rIdx,ridx,{ fg: e.target.value })}>
                                </fcc-textfield>
                                <button class="toggle" title="Palette"
                                  @click=${(ev)=> this._onRuleColorPicker(ev, rIdx, null, ridx, 'fg')}>
                                  <ha-icon icon="mdi:palette"></ha-icon>
                                </button>
                              </div>
                            </div>

                            ${isHeaderRow ? nothing : html`
                            <div class="cols1">
                              <ha-select
                                .label=${t(this.hass, 'dynamic.visibility_label')}
                                .value=${rule?.visibility || ''}
                                .options=${[
                                  { value: "", label: "" },
                                  { value: "visible", label: t(this.hass, 'dynamic.visibility_visible') },
                                  { value: "hidden", label: t(this.hass, 'dynamic.visibility_hidden') },
                                ]}
                                @selected=${(e)=>this._updateRowRule(rIdx,ridx,{ visibility: (e.detail?.value ?? e.target?.value) || undefined })}
                                @closed=${(e)=>e.stopPropagation()}>
                              </ha-select>
                            </div>
                            `}

                            <div class="cols1 right">
                              <button class="danger mini" @click=${()=>this._removeRowRule(rIdx,ridx)}>
                                ${t(this.hass, 'dynamic.delete_rule', { n: ridx + 1 })}
                              </button>
                            </div>
                          </div>
                        `;
                        })}

                      <div class="flex" style="margin-top:6px;">
                        <button class="mini" @click=${()=>this._addRowRule(rIdx)}>➕ ${t(this.hass,'dynamic.add_rule')}</button>
                      </div>
                    </details>

                      <details style="margin-top:12px;">
                        <summary style="cursor:pointer;font-weight:600;">
                          ${t(this.hass, 'editor.appearance_row')}
                        </summary>

                        <div class="cell-grid cell-wide" style="margin-top:10px;">
                          <div class="option full option-stack">
                            <label>
                              <input type="checkbox"
                                     .checked=${rowCustomCssEnabled}
                                     @change=${(e)=>this._toggleRowCustomCss(rIdx, e)} />
                              <span class="label">${t(this.hass,'editor.custom_css')}</span>
                            </label>
                            ${rowCustomCssEnabled ? html`
                              ${this._renderCodeEditor('cell', rowCustomCssValue, (value) => this._updateRowCustomCss(rIdx, { target: { value } }))}
                            ` : nothing}
                          </div>
                        </div>
                      </details>

                      <div style="border-top:1px solid var(--divider-color, #e0e0e0); margin:16px 0 12px;"></div>

                      <details style="margin-top:0;">
                        <summary style="cursor:pointer;font-weight:600;">
                          ${t(this.hass, 'editor.copy_paste_section')}
                        </summary>

                        <div class="copy-section">
                          <div class="copy-group">
                            <div class="copy-group-title">${t(this.hass, 'editor.copy_row_group')}</div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyRow(rIdx)}>${t(this.hass,'editor.copy_row')}</button>
                              <button class="mini" ?disabled=${!this._clipboardRow?.full} @click=${() => this._pasteRow(rIdx)}>${t(this.hass,'editor.paste_row')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyRowAppearance(rIdx)}>${t(this.hass,'editor.copy_row_appearance')}</button>
                              <button class="mini" ?disabled=${!this._clipboardRow?.appearance} @click=${() => this._pasteRowAppearance(rIdx)}>${t(this.hass,'editor.paste_row_appearance')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyRowRules(rIdx)}>${t(this.hass,'editor.copy_row_rules')}</button>
                              <button class="mini" ?disabled=${!this._clipboardRow?.rules} @click=${() => this._pasteRowRules(rIdx)}>${t(this.hass,'editor.paste_row_rules')}</button>
                            </div>
                            <div class="muted copy-summary">
                              ${t(this.hass,'editor.clipboard_row_label')}: ${this._clipboardSummary(this._clipboardRow)}
                            </div>
                          </div>

                          <div class="copy-group">
                            <div class="copy-group-title">${t(this.hass, 'editor.copy_cell_group')}</div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyActiveCell(rIdx)}>${t(this.hass,'editor.copy_cell')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.full} @click=${() => this._pasteToActiveCell(rIdx)}>${t(this.hass,'editor.paste_cell')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyCellAppearance(rIdx)}>${t(this.hass,'editor.copy_cell_appearance')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.appearance} @click=${() => this._pasteCellAppearance(rIdx)}>${t(this.hass,'editor.paste_cell_appearance')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyCellRules(rIdx)}>${t(this.hass,'editor.copy_cell_rules')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.rules} @click=${() => this._pasteCellRules(rIdx)}>${t(this.hass,'editor.paste_cell_rules')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" @click=${() => this._copyCellActions(rIdx)}>${t(this.hass,'editor.copy_cell_actions')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.actions} @click=${() => this._pasteCellActions(rIdx)}>${t(this.hass,'editor.paste_cell_actions')}</button>
                            </div>
                            <div class="muted copy-summary">
                              ${t(this.hass,'editor.clipboard_cell_label')}: ${this._clipboardSummary(this._clipboardCell)}
                            </div>
                          </div>

                          <div class="copy-group">
                            <div class="copy-group-title">${t(this.hass, 'editor.copy_multi_cell_group')}</div>
                            <div class="copy-group-buttons">
                              <button class="mini" ?disabled=${!this._clipboardCell?.full} @click=${() => this._applyClipboardCellBulk(rIdx, 'column', 'full')}>${t(this.hass,'editor.paste_cell_column')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.full} @click=${() => this._applyClipboardCellBulk(rIdx, 'row', 'full')}>${t(this.hass,'editor.paste_cell_row')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" ?disabled=${!this._clipboardCell?.appearance} @click=${() => this._applyClipboardCellBulk(rIdx, 'column', 'appearance')}>${t(this.hass,'editor.paste_cell_appearance_column')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.appearance} @click=${() => this._applyClipboardCellBulk(rIdx, 'row', 'appearance')}>${t(this.hass,'editor.paste_cell_appearance_row')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" ?disabled=${!this._clipboardCell?.rules} @click=${() => this._applyClipboardCellBulk(rIdx, 'column', 'rules')}>${t(this.hass,'editor.paste_cell_rules_column')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.rules} @click=${() => this._applyClipboardCellBulk(rIdx, 'row', 'rules')}>${t(this.hass,'editor.paste_cell_rules_row')}</button>
                            </div>
                            <div class="copy-group-buttons">
                              <button class="mini" ?disabled=${!this._clipboardCell?.actions} @click=${() => this._applyClipboardCellBulk(rIdx, 'column', 'actions')}>${t(this.hass,'editor.paste_cell_actions_column')}</button>
                              <button class="mini" ?disabled=${!this._clipboardCell?.actions} @click=${() => this._applyClipboardCellBulk(rIdx, 'row', 'actions')}>${t(this.hass,'editor.paste_cell_actions_row')}</button>
                            </div>
                          </div>
                        </div>
                      </details>
                    `;
                  })()}
                </div>
              `)}
            </div>
          </div>
        `;
      })}

      <div class="addrow">
        <button type="button" @click=${() => this._addRow?.()}>
          <span class="btn-icon">&#x2795;</span>
          ${t(this.hass,"editor.add_row")}
        </button>
        <button type="button" class="secondary" @click=${() => this._addSeparator?.()}>
          <span class="btn-icon">&#x2795;</span>
          ${t(this.hass,"editor.add_separator")}
        </button>
      </div>

      <div class="option group">
        <label class="simple-check">
          <input
            type="checkbox"
            .checked=${!!this.config.custom_template_enabled}
            @change=${(e)=>this._toggleCustomTemplate(e)} />
          <span>${t(this.hass,"editor.custom_template")}</span>
        </label>
        ${this.config.custom_template_enabled ? html`
          ${this._renderCodeEditor('card', this.config.custom_template_html || '', (value) => this._updateCustomTemplateHtml({ target: { value } }))}
          <div class="muted after-box">
            ${t(this.hass,"editor.custom_template_hint")}
            <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#card-level-global-template">${t(this.hass, 'editor.template_reference')}</a>
          </div>
        ` : ''}
      </div>

      <div style="font-size: 10px; margin-bottom: 10px;">
        FCC v0.36.0-beta.3
        <span> • </span>
        <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/">Documentation</a>
        <span> • </span>
        <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#examples">Examples</a>
        <span> • </span>
        <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#templates">Templates</a>
      </div>

      <datalist id="entities-list">
        ${Object.keys(this.hass?.states || {}).map((id) => html`<option value=${id}></option>`)}
      </datalist>
    `;
  }

  _renderDateTimeTokensHelp(noBottom = false) {
    return html`
      <div class=${`muted datetime-token-help${noBottom ? ' no-bottom' : ''}`}>
        ${t(this.hass, 'editor.available_tokens')}
        <a target="_blank" rel="noopener" href="https://michalowskil.github.io/flex-cells-card/#date-and-time-format-tokens">${t(this.hass, 'editor.token_reference')}</a>
      </div>
    `;
  }

  // --- dodawanie/usuwanie wierszy ---
  _addRow() {
    const count = this.config.column_count || 1;
    const newCells = Array.from({ length: count }, (_, i) => ({ type: 'string', value: '', align: i === 0 ? 'left' : 'right' }));
    const rows = [...(this.config.rows || []), { cells: newCells }];
    this.config = { ...this.config, rows };
    this._fullCells = [...(this._fullCells || []), newCells.map(c => this._clone(c))];
    this._collapsed = [...(this._collapsed || []), true];
    this._activeTabs = { ...(this._activeTabs || {}), [rows.length - 1]: 0 };
    this._fireConfigChanged();
  }
  _addSeparator() {
    const separator = this._defaultSeparator();
    const rows = [...(this.config.rows || []), { type: 'separator', separator, cells: [] }];
    this.config = { ...this.config, rows };
    this._fullCells = [...(this._fullCells || []), []];
    this._collapsed = [...(this._collapsed || []), true];
    this._activeTabs = { ...(this._activeTabs || {}), [rows.length - 1]: 0 };
    this._fireConfigChanged();
  }
  _removeRow(idx) {
    const rows = [...(this.config.rows || [])];
    if (idx < 0 || idx >= rows.length) return;
    const beforeRows = rows.slice();
    rows.splice(idx, 1);
    const rowMap = this.__buildRowOrderMap(beforeRows, rows);
    const updated = this.__updateFccTemplatesAfterMove({ rows, fullCells: this._fullCells, rowMap, colMap: null });
    this._fullCells = updated.fullCells;
    this.config = { ...this.config, rows: updated.rows, custom_template_html: updated.customTemplateHtml };
    if (Array.isArray(this._fullCells) && this._fullCells.length) {
      const a = [...this._fullCells]; a.splice(idx, 1); this._fullCells = a;
    }
    if (Array.isArray(this._collapsed) && this._collapsed.length) {
      const c = [...this._collapsed]; c.splice(idx, 1); this._collapsed = c;
    }
    const newTabs = {};
    Object.keys(this._activeTabs || {}).forEach(k => {
      const i = parseInt(k, 10);
      if (i < idx) newTabs[i] = this._activeTabs[i];
      else if (i > idx) newTabs[i - 1] = this._activeTabs[i];
    });
    this._activeTabs = newTabs;
    this._fireConfigChanged();
  }
}

if (!customElements.get('flex-cells-card-editor')) {
  customElements.define('flex-cells-card-editor', FlexCellsCardEditor);
}