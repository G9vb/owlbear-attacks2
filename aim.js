import OBR, { buildCurve } from "./sdk.js";
import { allowsSelf, clamp, direction, onAxis } from "./combat.js";
import { targetAt } from "./scene.js";
import { TEMPORARY } from "./renderer.js";

const TOOL = "com.vadim.fx/tool";
const MODE = "com.vadim.fx/aim-mode";
const MOVE = "rodeo.owlbear.tool/move";
const icon = new URL("./icon.svg", import.meta.url).pathname;

export class Aim {
  current = null;

  constructor(fire, notify) {
    this.fire = fire;
    this.notify = notify;
  }

  async register() {
    await OBR.tool.create({ id: TOOL, icons: [{ icon, label: "Атака" }], defaultMode: MODE });
    await OBR.tool.createMode({
      id: MODE,
      icons: [{ icon, label: "Выбор цели", filter: { activeTools: [TOOL] } }],
      onToolMove: (_, event) => this.point(event.pointerPosition),
      onToolDragStart: (_, event) => this.point(event.pointerPosition),
      onToolDragMove: (_, event) => this.point(event.pointerPosition),
      onToolDragEnd: (_, event) => { void this.pick(event); },
      onToolClick: (_, event) => { void this.pick(event); },
      onDeactivate: () => { void this.cancel(false); },
      onToolDragCancel: () => { void this.cancel(true); },
      onKeyDown: (_, event) => { if (event.key === "Escape") void this.cancel(true); },
    });
  }

  async arm(command, attack, source, gm, dpi, epoch) {
    await this.cancel(true);
    const previous = await OBR.tool.getActiveTool();
    const state = { command, attack, source, gm, dpi, previous, epoch, chosen: [], line: null };
    this.current = state;
    try {
      if (previous !== TOOL) await OBR.tool.activateTool(TOOL);
      if (this.current !== state) return;
      await OBR.player.deselect();
      this.notify(attack.mode === "multi" ? "Выберите до трёх целей. Повторный клик подтверждает." :
        "Кликните по цели или протяните к ней стрелку. Esc отменяет.");
    } catch (error) {
      await this.cancel(true);
      throw error;
    }
  }

  point(position) {
    const state = this.current;
    if (!state || !position) return;
    state.point = { x: position.x, y: position.y };
    if (state.paintTimer || state.paint) return;
    state.paintTimer = setTimeout(() => {
      state.paintTimer = null;
      const point = state.point;
      state.point = null;
      if (this.current !== state || !point) return;
      state.paint = this.draw(state, point).catch(error => console.warn("Атаки: указатель цели", error)).finally(() => {
        state.paint = null;
        if (this.current === state && state.point) this.point(state.point);
      });
    }, 28);
  }

  async draw(state, to) {
    const from = state.source.bounds.center;
    const axis = direction(from, to);
    const length = clamp(state.dpi * .16, 9, 42);
    const points = [from, to, onAxis(to, axis, -length, length * .55), to, onAxis(to, axis, -length, -length * .55)];
    if (!state.line) {
      const item = buildCurve().points(points).tension(0).closed(false).strokeColor("#dfb875")
        .strokeWidth(clamp(state.dpi * .018, 2, 6)).strokeOpacity(.90).fillOpacity(0)
        .layer("POINTER").locked(true).disableHit(true).build();
      item.metadata = { [TEMPORARY]: true };
      state.line = item.id;
      try { await OBR.scene.local.addItems([item]); }
      catch (error) {
        await OBR.scene.local.deleteItems([item.id]).catch(() => {});
        state.line = null;
        throw error;
      }
    } else {
      await OBR.scene.local.updateItems([state.line], items => {
        if (items[0]) items[0].points = points;
      });
    }
  }

  async cancel(restore) {
    const state = this.current;
    if (!state) return;
    this.current = null;
    clearTimeout(state.paintTimer);
    await state.paint;
    if (state.line) await OBR.scene.local.deleteItems([state.line]).catch(error => console.warn("Атаки: очистка прицела", error));
    if (restore && !this.current) {
      try {
        if (await OBR.tool.getActiveTool() === TOOL && !this.current) {
          await OBR.tool.activateTool(state.previous && state.previous !== TOOL ? state.previous : MOVE);
        }
      } catch (error) { console.warn("Атаки: возврат к инструменту сцены", error); }
    }
  }

  async pick(event) {
    const state = this.current;
    if (!state || state.choosing) return;
    state.choosing = true;
    try {
      const exclude = allowsSelf(state.attack) ? undefined : state.command.from;
      const target = await targetAt(event, state.gm, exclude);
      if (this.current !== state) return;
      if (!target) {
        this.notify("На этой точке нет доступной цели.");
        return;
      }
      if (state.attack.mode === "multi" && !state.chosen.includes(target.id)) {
        state.chosen.push(target.id);
        if (state.chosen.length < 3) {
          this.notify("Целей выбрано " + state.chosen.length + " из 3. Повторный клик подтверждает.");
          return;
        }
      }
      const command = { ...state.command, to: target.id };
      await this.cancel(true);
      await this.fire(command, state.chosen, state.epoch);
    } catch (error) {
      console.warn("Атаки: выбор цели", error);
      this.notify("Цель сейчас недоступна. Выберите токен ещё раз.");
    } finally {
      state.choosing = false;
    }
  }
}
