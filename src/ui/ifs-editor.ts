import type { AffineMap } from '../core/ifs';

const FIELDS = ['a', 'b', 'c', 'd', 'e', 'f', 'p'] as const;

export interface IfsEditorOptions {
  maxMaps: number;
  onChange(maps: AffineMap[]): void;
}

/**
 * A small table editor for affine maps. Edits are reported via `onChange`;
 * call `setMaps` to show maps chosen elsewhere (e.g. a preset).
 */
export class IfsEditor {
  private maps: AffineMap[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly options: IfsEditorOptions,
  ) {}

  setMaps(maps: readonly AffineMap[]): void {
    this.maps = maps.map((m) => ({ ...m }));
    this.render();
  }

  private emit(): void {
    this.options.onChange(this.maps.map((m) => ({ ...m })));
  }

  private render(): void {
    const table = document.createElement('table');
    table.className = 'ifs-table';

    const head = table.createTHead().insertRow();
    for (const f of FIELDS) {
      const th = document.createElement('th');
      th.textContent = f;
      head.appendChild(th);
    }
    head.appendChild(document.createElement('th'));

    const body = table.createTBody();
    this.maps.forEach((map, row) => {
      const tr = body.insertRow();
      for (const field of FIELDS) {
        const input = document.createElement('input');
        input.type = 'number';
        input.step = '0.01';
        input.value = String(Number(map[field].toPrecision(6)));
        input.setAttribute('aria-label', `Map ${row + 1}, ${field}`);
        input.addEventListener('change', () => {
          const v = Number(input.value);
          if (input.value.trim() === '' || !Number.isFinite(v)) {
            input.value = String(map[field]);
            return;
          }
          map[field] = v;
          this.emit();
        });
        tr.insertCell().appendChild(input);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon';
      remove.textContent = '×';
      remove.title = 'Remove map';
      remove.disabled = this.maps.length <= 1;
      remove.addEventListener('click', () => {
        this.maps.splice(row, 1);
        this.render();
        this.emit();
      });
      tr.insertCell().appendChild(remove);
    });

    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = '+ Add map';
    add.disabled = this.maps.length >= this.options.maxMaps;
    add.addEventListener('click', () => {
      this.maps.push({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0.5, f: 0.5, p: 1 });
      this.render();
      this.emit();
    });

    const note = document.createElement('p');
    note.className = 'note';
    note.textContent = "x' = a·x + b·y + e,  y' = c·x + d·y + f,  chosen with weight p";

    this.root.replaceChildren(note, table, add);
  }
}
