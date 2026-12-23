export const STYLES = `
.tv { height: 100%; overflow: auto; }
.tv * { box-sizing: border-box; }
.tv__page { max-width: 760px; margin: 0 auto; padding: 56px 32px 40px; }
.tv button { font: inherit; color: inherit; }
.tv :focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.tv__top { display: flex; justify-content: space-between; align-items: flex-end; gap: 32px; flex-wrap: wrap; margin-bottom: 36px; }
.tv__number { font-size: 76px; font-weight: 650; letter-spacing: -0.045em; line-height: 0.95; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.tv__what { margin-top: 12px; font-size: 15px; color: var(--text-default); }
.tv__split { margin-top: 4px; font-size: 13px; color: var(--text-muted); }
.tv__week { display: flex; gap: 10px; height: 112px; }
.tv__day { width: 22px; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 8px; font-size: 11px; color: var(--text-muted); }
.tv__bar { width: 100%; min-height: 4px; border-radius: 6px; background: var(--border-default); transition: height 400ms var(--motion-ease, ease); }
.tv__bar--some { background: var(--accent-primary); }
.tv__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
.tv__card { border: 1px solid var(--border-subtle); border-radius: 20px; background: var(--bg-surface-raised); padding: 24px 20px 18px; min-width: 0; }
.tv__art { display: block; width: 100%; height: 150px; color: var(--text-subtle); }
.tv__screen, .tv__glow, .tv__play, .tv__light { transition: opacity 400ms var(--motion-ease, ease); }
.tv__glow, .tv__play, .tv__light { opacity: 0; }
.tv__card--on .tv__glow { opacity: 0.32; }
.tv__card--on .tv__play, .tv__card--on .tv__light { opacity: 1; }
.tv__card--on .tv__art { color: var(--text-muted); }
.tv__foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 18px; }
.tv__words { min-width: 0; }
.tv__name { display: block; max-width: 100%; padding: 0; border: 0; background: none; font-size: 17px !important; font-weight: 600 !important; color: var(--text-strong) !important; text-align: left; cursor: text; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tv__status { margin-top: 3px; font-size: 13px; color: var(--text-muted); }
.tv__switch { flex: none; position: relative; width: 46px; height: 28px; padding: 0; border: 0; border-radius: 14px; background: var(--border-strong); cursor: pointer; transition: background 200ms; }
.tv__switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 11px; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.3); transition: transform 200ms var(--motion-ease, ease); }
.tv__switch[aria-checked='true'] { background: var(--tone-good); }
.tv__switch[aria-checked='true']::after { transform: translateX(18px); }
.tv__switch:disabled { opacity: 0.6; cursor: default; }
.tv__add { width: 100%; margin-top: 16px; padding: 16px; border: 1px dashed var(--border-default); border-radius: 16px; background: none; color: var(--text-muted) !important; font-size: 14px; cursor: pointer; }
.tv__add:hover { background: var(--bg-hover); color: var(--text-default) !important; }
.tv__form { display: flex; flex-direction: column; gap: 12px; }
.tv__form--link { margin-top: 16px; padding: 22px; border: 1px solid var(--border-subtle); border-radius: 20px; background: var(--bg-surface-raised); }
.tv__form p { margin: 0; font-size: 14px; line-height: 1.5; }
.tv__row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.tv__row .se-input { flex: 1 1 180px; min-width: 0; }
.tv__chip { padding: 5px 12px; border: 1px solid var(--border-default); border-radius: 999px; background: none; font-size: 13px; cursor: pointer; }
.tv__chip:hover { background: var(--bg-hover); }
.tv__quiet { border: 0; background: none; padding: 6px 8px; font-size: 13px; color: var(--text-muted) !important; cursor: pointer; }
.tv__quiet--danger { margin-left: auto; color: var(--tone-error) !important; }
.tv__error { margin: 16px 0 0; font-size: 14px; color: var(--tone-error); }
.tv__error:empty { display: none; }
[hidden] { display: none !important; }
@media (prefers-reduced-motion: reduce) { .tv * { transition: none !important; } }
`
