/**
 * Shows one screen at a time and keeps the browser's back button working.
 * `guard` may veto leaving the current screen on browser back; it returns true to block.
 */
export class Navigator {
  constructor({ screens, onShow, guard }) {
    this.screens = screens;
    this.onShow = onShow;
    this.guard = guard;
    this.current = null;
    window.addEventListener('popstate', (event) => {
      if (this.guard()) {
        history.pushState({ screen: this.current }, '');
        return;
      }
      this.show(event.state?.screen ?? 'menu');
    });
  }

  go(screen, { replace = false } = {}) {
    history[replace ? 'replaceState' : 'pushState']({ screen }, '');
    this.show(screen);
  }

  back() {
    if (history.state?.screen && history.state.screen !== 'menu') history.back();
    else this.go('menu', { replace: true });
  }

  show(requested) {
    const screen = this.onShow(requested) ?? requested;
    if (screen !== requested) history.replaceState({ screen }, '');
    this.current = screen;
    for (const [name, element] of Object.entries(this.screens)) element.hidden = name !== screen;
    window.scrollTo(0, 0);
    this.screens[screen].querySelector('h1')?.focus({ preventScroll: true });
  }
}
