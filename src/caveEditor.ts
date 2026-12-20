import { createRandomBlueprint, createStarterBlueprint } from './caveGen';
import { decodeCaveCode, encodeCaveCode } from './platform';
import { CustomCaveBlueprint, EditorTool, GridCell, SaveData } from './types';

export interface CaveEditorCallbacks {
  onTestFly: (blueprint: CustomCaveBlueprint) => void;
  onSaveCave: (blueprint: CustomCaveBlueprint) => void;
  onDeleteCave: (caveId: string) => void;
  onBack: () => void;
  getSave: () => SaveData;
}

const TOOL_LIST: Array<{ id: EditorTool; label: string; color: string }> = [
  { id: 'wall', label: 'WALL', color: '#4ea8b8' },
  { id: 'stalactite', label: 'SPIKE', color: '#7afcff' },
  { id: 'moth', label: 'MOTH', color: '#ffd166' },
  { id: 'crystal', label: 'CRYSTAL', color: '#f466ff' },
  { id: 'owl', label: 'OWL', color: '#ff5a7a' },
  { id: 'start', label: 'START', color: '#00f5d4' },
  { id: 'exit', label: 'EXIT', color: '#5bffb0' },
  { id: 'erase', label: 'ERASE', color: '#9bb5be' },
];

export class CaveEditorController {
  private overlay: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private nameInput: HTMLInputElement;
  private pulseValEl: HTMLElement;
  private sizeSelect: HTMLSelectElement;
  private statusEl: HTMLElement;
  private statsEl: HTMLElement;
  private savedListEl: HTMLElement;
  private savedDrawer: HTMLElement;
  private shareDrawer: HTMLElement;
  private shareInput: HTMLTextAreaElement;
  private toolButtons = new Map<EditorTool, HTMLButtonElement>();

  private callbacks: CaveEditorCallbacks;
  private blueprint: CustomCaveBlueprint;
  private activeTool: EditorTool = 'stalactite';
  private isPainting = false;
  private paintErase = false;
  private hoverCell: GridCell | null = null;
  private statusTimer = 0;

  // Grid viewport transform
  private padX = 18;
  private padY = 18;
  private cellPx = 24;

  constructor(callbacks: CaveEditorCallbacks) {
    this.callbacks = callbacks;
    this.blueprint = createStarterBlueprint(28, 14);

    const req = <T extends HTMLElement>(id: string): T => {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Missing editor element #${id}`);
      return el as T;
    };

    this.overlay = req('editor-overlay');
    this.canvas = req('editor-canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get 2D context for #editor-canvas');
    this.ctx = ctx;

    this.nameInput = req('editor-name');
    this.pulseValEl = req('editor-pulse-val');
    this.sizeSelect = req('editor-size');
    this.statusEl = req('editor-status');
    this.statsEl = req('editor-stats');
    this.savedListEl = req('editor-saved-list');
    this.savedDrawer = req('editor-saved-drawer');
    this.shareDrawer = req('editor-share-drawer');
    this.shareInput = req('editor-share-text');

    this.buildToolPalette(req('editor-tools'));
    this.bindUI(req);
    this.bindCanvasEvents();
    this.syncControlsFromBlueprint();
  }

  private buildToolPalette(container: HTMLElement): void {
    container.innerHTML = '';
    for (const tool of TOOL_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ed-tool-btn';
      btn.dataset.tool = tool.id;
      btn.innerHTML = `<span class="ed-tool-dot" style="background:${tool.color};box-shadow:0 0 8px ${tool.color}"></span><span>${tool.label}</span>`;
      btn.addEventListener('click', () => this.setTool(tool.id));
      container.appendChild(btn);
      this.toolButtons.set(tool.id, btn);
    }
    this.setTool('stalactite');
  }

  private bindUI(req: <T extends HTMLElement>(id: string) => T): void {
    this.nameInput.addEventListener('input', () => {
      this.blueprint.name = this.nameInput.value.toUpperCase().slice(0, 28) || 'CUSTOM CAVERN';
    });

    req('editor-pulse-dec').addEventListener('click', () => {
      this.blueprint.pulseBudget = Math.max(4, this.blueprint.pulseBudget - 1);
      this.pulseValEl.textContent = String(this.blueprint.pulseBudget);
    });
    req('editor-pulse-inc').addEventListener('click', () => {
      this.blueprint.pulseBudget = Math.min(30, this.blueprint.pulseBudget + 1);
      this.pulseValEl.textContent = String(this.blueprint.pulseBudget);
    });

    this.sizeSelect.addEventListener('change', () => {
      const cols = parseInt(this.sizeSelect.value, 10) || 28;
      this.resizeBlueprintGrid(cols, 14);
      this.draw();
    });

    req('btn-ed-new').addEventListener('click', () => {
      const cols = this.blueprint.cols;
      this.blueprint = createStarterBlueprint(cols, this.blueprint.rows);
      this.blueprint.id = `cave_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
      this.syncControlsFromBlueprint();
      this.draw();
      this.flashStatus('NEW CAVERN BLUEPRINT');
    });

    req('btn-ed-random').addEventListener('click', () => {
      const cols = this.blueprint.cols;
      this.blueprint = createRandomBlueprint(cols, this.blueprint.rows);
      this.syncControlsFromBlueprint();
      this.draw();
      this.flashStatus('GENERATED RANDOM CAVE');
    });

    req('btn-ed-clear').addEventListener('click', () => {
      this.blueprint.walls = [];
      this.blueprint.stalactites = [];
      this.blueprint.moths = [];
      this.blueprint.crystals = [];
      this.blueprint.owls = [];
      this.draw();
      this.flashStatus('CLEARED CAVERN');
    });

    req('btn-ed-save').addEventListener('click', () => {
      this.blueprint.name = this.nameInput.value.trim().toUpperCase().slice(0, 28) || 'CUSTOM CAVERN';
      this.callbacks.onSaveCave(this.cloneBlueprint());
      this.renderSavedList();
      this.flashStatus(`SAVED "${this.blueprint.name}"`);
    });

    req('btn-ed-load').addEventListener('click', () => {
      this.shareDrawer.classList.add('hidden');
      const willOpen = this.savedDrawer.classList.contains('hidden');
      this.savedDrawer.classList.toggle('hidden', !willOpen);
      if (willOpen) this.renderSavedList();
    });

    req('btn-ed-close-saved').addEventListener('click', () => {
      this.savedDrawer.classList.add('hidden');
    });

    req('btn-ed-share').addEventListener('click', () => {
      this.savedDrawer.classList.add('hidden');
      const willOpen = this.shareDrawer.classList.contains('hidden');
      this.shareDrawer.classList.toggle('hidden', !willOpen);
      if (willOpen) {
        this.shareInput.value = encodeCaveCode(this.blueprint);
      }
    });

    req('btn-ed-close-share').addEventListener('click', () => {
      this.shareDrawer.classList.add('hidden');
    });

    req('btn-ed-copy-code').addEventListener('click', () => {
      const code = encodeCaveCode(this.blueprint);
      this.shareInput.value = code;
      this.shareInput.select();
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      this.flashStatus('CAVE CODE COPIED');
    });

    req('btn-ed-import-code').addEventListener('click', () => {
      const parsed = decodeCaveCode(this.shareInput.value);
      if (!parsed) {
        this.flashStatus('INVALID CAVE CODE');
        return;
      }
      this.blueprint = parsed;
      this.syncControlsFromBlueprint();
      this.shareDrawer.classList.add('hidden');
      this.draw();
      this.flashStatus(`IMPORTED "${parsed.name}"`);
    });

    req('btn-ed-test').addEventListener('click', () => {
      this.blueprint.name = this.nameInput.value.trim().toUpperCase().slice(0, 28) || 'CUSTOM CAVERN';
      this.callbacks.onSaveCave(this.cloneBlueprint());
      this.callbacks.onTestFly(this.cloneBlueprint());
    });

    req('btn-ed-back').addEventListener('click', () => {
      this.callbacks.onBack();
    });

    window.addEventListener('resize', () => {
      if (!this.overlay.classList.contains('hidden')) {
        this.resizeCanvas();
        this.draw();
      }
    });
  }

  private bindCanvasEvents(): void {
    const getCell = (e: PointerEvent): GridCell | null => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const col = Math.floor((x - this.padX) / this.cellPx);
      const row = Math.floor((y - this.padY) / this.cellPx);
      if (col < 0 || col >= this.blueprint.cols || row < 0 || row >= this.blueprint.rows) {
        return null;
      }
      return { col, row };
    };

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      const cell = getCell(e);
      if (!cell) return;
      this.isPainting = true;
      this.paintErase = e.button === 2 || this.activeTool === 'erase';
      this.applyAtCell(cell, this.paintErase, true);
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const cell = getCell(e);
      this.hoverCell = cell;
      if (this.isPainting && cell) {
        if (this.paintErase || this.activeTool === 'wall' || this.activeTool === 'stalactite') {
          this.applyAtCell(cell, this.paintErase, false);
        }
      }
      this.draw();
    });

    const stopPaint = () => {
      this.isPainting = false;
      this.paintErase = false;
    };
    this.canvas.addEventListener('pointerup', stopPaint);
    this.canvas.addEventListener('pointercancel', stopPaint);
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverCell = null;
      this.draw();
    });
  }

  public setTool(tool: EditorTool): void {
    this.activeTool = tool;
    this.toolButtons.forEach((btn, id) => {
      btn.classList.toggle('active', id === tool);
    });
  }

  public getBlueprint(): CustomCaveBlueprint {
    return this.cloneBlueprint();
  }

  public setBlueprint(bp: CustomCaveBlueprint): void {
    this.blueprint = JSON.parse(JSON.stringify(bp)) as CustomCaveBlueprint;
    this.syncControlsFromBlueprint();
    this.resizeCanvas();
    this.draw();
  }

  public open(bp?: CustomCaveBlueprint): void {
    if (bp) {
      this.blueprint = JSON.parse(JSON.stringify(bp)) as CustomCaveBlueprint;
    }
    this.savedDrawer.classList.add('hidden');
    this.shareDrawer.classList.add('hidden');
    this.syncControlsFromBlueprint();
    this.resizeCanvas();
    this.draw();
  }

  private cloneBlueprint(): CustomCaveBlueprint {
    return JSON.parse(JSON.stringify(this.blueprint)) as CustomCaveBlueprint;
  }

  private syncControlsFromBlueprint(): void {
    this.nameInput.value = this.blueprint.name;
    this.pulseValEl.textContent = String(this.blueprint.pulseBudget);
    this.sizeSelect.value = String(this.blueprint.cols);
  }

  private resizeBlueprintGrid(newCols: number, newRows: number): void {
    const bp = this.blueprint;
    bp.cols = newCols;
    bp.rows = newRows;
    const inBounds = (c: GridCell) => c.col >= 0 && c.col < newCols && c.row >= 0 && c.row < newRows;
    bp.walls = bp.walls.filter(inBounds);
    bp.stalactites = bp.stalactites.filter(inBounds);
    bp.moths = bp.moths.filter(inBounds);
    bp.crystals = bp.crystals.filter(inBounds);
    bp.owls = bp.owls.filter(inBounds);
    bp.start = {
      col: Math.max(0, Math.min(newCols - 2, bp.start.col)),
      row: Math.max(0, Math.min(newRows - 1, bp.start.row)),
    };
    bp.exit = {
      col: Math.max(1, Math.min(newCols - 1, bp.exit.col)),
      row: Math.max(0, Math.min(newRows - 1, bp.exit.row)),
    };
    if (bp.start.col === bp.exit.col && bp.start.row === bp.exit.row) {
      bp.exit.col = newCols - 2;
    }
    this.resizeCanvas();
  }

  private sameCell(a: GridCell, b: GridCell): boolean {
    return a.col === b.col && a.row === b.row;
  }

  private removeAllAtCell(cell: GridCell): void {
    const bp = this.blueprint;
    bp.walls = bp.walls.filter((c) => !this.sameCell(c, cell));
    bp.stalactites = bp.stalactites.filter((c) => !this.sameCell(c, cell));
    bp.moths = bp.moths.filter((c) => !this.sameCell(c, cell));
    bp.crystals = bp.crystals.filter((c) => !this.sameCell(c, cell));
    bp.owls = bp.owls.filter((c) => !this.sameCell(c, cell));
  }

  private applyAtCell(cell: GridCell, erase: boolean, isClick: boolean): void {
    const bp = this.blueprint;
    const isStart = this.sameCell(bp.start, cell);
    const isExit = this.sameCell(bp.exit, cell);

    if (erase) {
      if (!isStart && !isExit) {
        this.removeAllAtCell(cell);
        this.draw();
      }
      return;
    }

    if (this.activeTool === 'start') {
      if (isExit) return;
      this.removeAllAtCell(cell);
      bp.start = { ...cell };
      this.draw();
      return;
    }
    if (this.activeTool === 'exit') {
      if (isStart) return;
      this.removeAllAtCell(cell);
      bp.exit = { ...cell };
      this.draw();
      return;
    }

    if (isStart || isExit) return;

    const listMap: Record<string, GridCell[]> = {
      wall: bp.walls,
      stalactite: bp.stalactites,
      moth: bp.moths,
      crystal: bp.crystals,
      owl: bp.owls,
    };
    const targetList = listMap[this.activeTool];
    if (!targetList) return;

    const alreadyThere = targetList.some((c) => this.sameCell(c, cell));
    if (alreadyThere) {
      if (isClick) {
        // Clicking an already placed item of the same type toggles it off
        this.removeAllAtCell(cell);
        this.draw();
      }
      return;
    }

    this.removeAllAtCell(cell);
    targetList.push({ ...cell });
    this.draw();
  }

  private renderSavedList(): void {
    const save = this.callbacks.getSave();
    this.savedListEl.innerHTML = '';

    if (save.customCaves.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ed-saved-empty';
      empty.textContent = 'NO SAVED CAVES YET — DESIGN ONE & HIT SAVE!';
      this.savedListEl.appendChild(empty);
      return;
    }

    for (const cave of save.customCaves) {
      const board = save.customBoards[cave.id] || [];
      const bestText = board.length > 0 ? `BEST: ${board[0].pulses} PULSES` : 'UNBEATEN';
      const row = document.createElement('div');
      row.className = 'ed-saved-row';

      const info = document.createElement('div');
      info.className = 'ed-saved-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'ed-saved-name';
      nameEl.textContent = cave.name;
      const metaEl = document.createElement('div');
      metaEl.className = 'ed-saved-meta';
      metaEl.textContent = `${cave.cols}x${cave.rows} • ✦ ${cave.moths.length} MOTHS • ${bestText}`;
      info.append(nameEl, metaEl);

      const actions = document.createElement('div');
      actions.className = 'ed-saved-actions';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'ed-mini-btn';
      loadBtn.textContent = 'EDIT';
      loadBtn.addEventListener('click', () => {
        this.setBlueprint(cave);
        this.savedDrawer.classList.add('hidden');
        this.flashStatus(`LOADED "${cave.name}"`);
      });

      const flyBtn = document.createElement('button');
      flyBtn.type = 'button';
      flyBtn.className = 'ed-mini-btn primary';
      flyBtn.textContent = 'FLY';
      flyBtn.addEventListener('click', () => {
        this.setBlueprint(cave);
        this.savedDrawer.classList.add('hidden');
        this.callbacks.onTestFly(this.cloneBlueprint());
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ed-mini-btn danger';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', () => {
        this.callbacks.onDeleteCave(cave.id);
        this.renderSavedList();
      });

      actions.append(loadBtn, flyBtn, delBtn);
      row.append(info, actions);
      this.savedListEl.appendChild(row);
    }
  }

  private flashStatus(msg: string): void {
    this.statusEl.textContent = msg;
    this.statusEl.classList.add('show');
    window.clearTimeout(this.statusTimer);
    this.statusTimer = window.setTimeout(() => {
      this.statusEl.classList.remove('show');
    }, 2200);
  }

  private hasValidPath(): boolean {
    const bp = this.blueprint;
    const blocked = new Set<string>();
    for (const w of bp.walls) blocked.add(`${w.col},${w.row}`);
    const startKey = `${bp.start.col},${bp.start.row}`;
    const exitKey = `${bp.exit.col},${bp.exit.row}`;
    if (blocked.has(startKey) || blocked.has(exitKey)) return false;

    const visited = new Set<string>([startKey]);
    const queue: GridCell[] = [bp.start];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.col === bp.exit.col && cur.row === bp.exit.row) return true;
      for (const [dc, dr] of dirs) {
        const nc = cur.col + dc;
        const nr = cur.row + dr;
        if (nc < 0 || nc >= bp.cols || nr < 0 || nr >= bp.rows) continue;
        const key = `${nc},${nr}`;
        if (visited.has(key) || blocked.has(key)) continue;
        visited.add(key);
        queue.push({ col: nc, row: nr });
      }
    }
    return false;
  }

  public resizeCanvas(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const availW = Math.max(80, w - 20);
    const availH = Math.max(60, h - 20);
    this.cellPx = Math.max(8, Math.floor(Math.min(availW / this.blueprint.cols, availH / this.blueprint.rows)));
    const gridW = this.cellPx * this.blueprint.cols;
    const gridH = this.cellPx * this.blueprint.rows;
    this.padX = Math.floor((w - gridW) * 0.5);
    this.padY = Math.floor((h - gridH) * 0.5);
  }

  public draw(): void {
    const ctx = this.ctx;
    const bp = this.blueprint;
    const pathOk = this.hasValidPath();
    this.statsEl.textContent = `WALLS ${bp.walls.length} • SPIKES ${bp.stalactites.length} • MOTHS ${bp.moths.length} • CRYSTALS ${bp.crystals.length} • OWLS ${bp.owls.length}${pathOk ? '' : ' • ⚠ PATH BLOCKED'}`;
    this.statsEl.style.color = pathOk ? '#7afcff' : '#ff6b81';
    const w = this.canvas.clientWidth || 640;
    const h = this.canvas.clientHeight || 360;
    const cs = this.cellPx;
    const ox = this.padX;
    const oy = this.padY;
    const gw = bp.cols * cs;
    const gh = bp.rows * cs;

    ctx.clearRect(0, 0, w, h);

    // Deep pitch-black sonar blueprint background
    ctx.fillStyle = '#03080e';
    ctx.fillRect(ox - 6, oy - 6, gw + 12, gh + 12);

    // Outer cave boundary glow
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, gw, gh);

    // Subtle sonar grid
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < bp.cols; c++) {
      const x = ox + c * cs + 0.5;
      ctx.moveTo(x, oy);
      ctx.lineTo(x, oy + gh);
    }
    for (let r = 1; r < bp.rows; r++) {
      const y = oy + r * cs + 0.5;
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + gw, y);
    }
    ctx.stroke();

    // Draw Walls
    for (const c of bp.walls) {
      const x = ox + c.col * cs;
      const y = oy + c.row * cs;
      ctx.fillStyle = '#1d3948';
      ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
      ctx.strokeStyle = '#4ea8b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
    }

    // Draw Stalactites (faceted diamond/spike)
    for (const c of bp.stalactites) {
      const cx = ox + (c.col + 0.5) * cs;
      const cy = oy + (c.row + 0.5) * cs;
      const r = cs * 0.38;
      ctx.fillStyle = 'rgba(0, 245, 212, 0.22)';
      ctx.strokeStyle = '#7afcff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 - Math.PI * 0.5;
        const rad = i % 2 === 0 ? r : r * 0.72;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Draw Moths (golden glow)
    for (const c of bp.moths) {
      const cx = ox + (c.col + 0.5) * cs;
      const cy = oy + (c.row + 0.5) * cs;
      const r = cs * 0.28;
      ctx.fillStyle = '#ffd166';
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Draw Crystals (cyan/magenta diamond)
    bp.crystals.forEach((c, idx) => {
      const cx = ox + (c.col + 0.5) * cs;
      const cy = oy + (c.row + 0.5) * cs;
      const r = cs * 0.34;
      const col = idx % 2 === 0 ? '#24fff0' : '#f466ff';
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.65, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r * 0.65, cy);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // Draw Owls (crimson eyes + ring)
    for (const c of bp.owls) {
      const cx = ox + (c.col + 0.5) * cs;
      const cy = oy + (c.row + 0.5) * cs;
      const r = cs * 0.34;
      ctx.fillStyle = 'rgba(255, 59, 92, 0.28)';
      ctx.strokeStyle = '#ff5a7a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff8099';
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.1, Math.max(1.5, r * 0.18), 0, Math.PI * 2);
      ctx.arc(cx + r * 0.32, cy - r * 0.1, Math.max(1.5, r * 0.18), 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Start marker (cyan bat chevron)
    {
      const cx = ox + (bp.start.col + 0.5) * cs;
      const cy = oy + (bp.start.row + 0.5) * cs;
      const r = cs * 0.38;
      ctx.fillStyle = '#00f5d4';
      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(cx + r, cy);
      ctx.lineTo(cx - r * 0.7, cy - r * 0.72);
      ctx.lineTo(cx - r * 0.25, cy);
      ctx.lineTo(cx - r * 0.7, cy + r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Draw Exit Portal marker (green double ring)
    {
      const cx = ox + (bp.exit.col + 0.5) * cs;
      const cy = oy + (bp.exit.row + 0.5) * cs;
      const r = cs * 0.4;
      ctx.strokeStyle = '#5bffb0';
      ctx.shadowColor = '#5bffb0';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Hover highlight
    if (this.hoverCell) {
      const hx = ox + this.hoverCell.col * cs;
      const hy = oy + this.hoverCell.row * cs;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hx + 1, hy + 1, cs - 2, cs - 2);
    }
  }
}
