import { PALETTE, SHAPE_TYPES, type ShapeType } from '../core/roomDoc';
import {
  GIZMO_MODES,
  THICKNESS_NAMES,
  TOOLS,
  type ThicknessName,
  type ToolAction,
  type ToolState,
} from '../core/tools';
import { h } from './dom';

export type ToolbarOptions = {
  readonly dispatch: (a: ToolAction) => void;
  readonly onDelete: () => void;
  readonly onExport: () => void;
  readonly onImport: (file: File) => void;
};

const TOOL_LABELS = { select: 'Select', shape: 'Shape', line: 'Line', arrow: 'Arrow' } as const;
const GIZMO_LABELS = { move: 'Move', rotate: 'Rotate', scale: 'Scale' } as const;

/** Desktop toolbar. Returns a render function for the current tool state. */
export const createToolbar = ({ dispatch, onDelete, onExport, onImport }: ToolbarOptions) => {
  const toolButtons = TOOLS.map((tool) =>
    h(
      'button',
      {
        type: 'button',
        'data-testid': `tool-${tool}`,
        onclick: () => dispatch({ type: 'tool', tool }),
      },
      TOOL_LABELS[tool],
    ),
  );
  const shapeSelect = h(
    'select',
    { 'data-testid': 'shape-type' },
    ...SHAPE_TYPES.map((t) => h('option', { value: t }, t)),
  ) as HTMLSelectElement;
  shapeSelect.addEventListener('change', () =>
    dispatch({ type: 'shapeType', shapeType: shapeSelect.value as ShapeType }),
  );

  const swatches = PALETTE.map((c) =>
    h('button', {
      type: 'button',
      class: 'swatch',
      style: `background:${c}`,
      title: c,
      'data-color': c,
      onclick: () => dispatch({ type: 'color', color: c }),
    }),
  );
  const custom = h('input', { type: 'color', 'data-testid': 'draw-color' }) as HTMLInputElement;
  custom.addEventListener('input', () => dispatch({ type: 'color', color: custom.value }));

  const thick = THICKNESS_NAMES.map((t: ThicknessName) =>
    h(
      'button',
      {
        type: 'button',
        'data-thickness': t,
        onclick: () => dispatch({ type: 'thickness', thickness: t }),
      },
      t,
    ),
  );
  const gizmo = GIZMO_MODES.map((g) =>
    h(
      'button',
      { type: 'button', 'data-gizmo': g, onclick: () => dispatch({ type: 'gizmo', gizmo: g }) },
      GIZMO_LABELS[g],
    ),
  );
  const gizmoGroup = h('div', { class: 'group' }, ...gizmo);
  const depth = h('span', { class: 'depth', 'data-testid': 'draw-depth' });

  const file = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: '',
  }) as HTMLInputElement;
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (f) onImport(f);
    file.value = '';
  });

  const el = h(
    'div',
    { class: 'toolbar', 'data-testid': 'toolbar' },
    h('div', { class: 'group' }, ...toolButtons),
    h('div', { class: 'group' }, shapeSelect),
    h('div', { class: 'group' }, ...swatches, custom),
    h('div', { class: 'group' }, ...thick),
    gizmoGroup,
    depth,
    h('button', { type: 'button', 'data-testid': 'delete', onclick: onDelete }, 'Delete'),
    h('button', { type: 'button', 'data-testid': 'export', onclick: onExport }, 'Export'),
    h('button', { type: 'button', 'data-testid': 'import', onclick: () => file.click() }, 'Import'),
    file,
  );

  const render = (s: ToolState) => {
    toolButtons.forEach((b, i) => b.classList.toggle('active', TOOLS[i] === s.tool));
    shapeSelect.value = s.shapeType;
    shapeSelect.parentElement!.hidden = s.tool !== 'shape';
    swatches.forEach((b) => b.classList.toggle('active', b.dataset.color === s.color));
    custom.value = s.color;
    thick.forEach((b) => b.classList.toggle('active', b.dataset.thickness === s.thickness));
    gizmo.forEach((b) => b.classList.toggle('active', b.dataset.gizmo === s.gizmo));
    gizmoGroup.hidden = s.tool !== 'select';
    depth.hidden = s.tool !== 'line';
    depth.textContent = `Depth ${s.depth.toFixed(2)} m (wheel)`;
  };

  return { el, render, fileInput: file };
};
