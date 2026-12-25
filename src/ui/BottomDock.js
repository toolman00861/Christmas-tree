export class BottomDock {
  constructor({ store, onOpenRecord }) {
    this.store = store;
    this.drawerBackdrop = document.getElementById('drawer-backdrop');
    this.dockRecord = document.getElementById('dock-record');
    this.photoCountBadge = document.getElementById('photo-count-badge');

    document.querySelectorAll('.dock-btn[data-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.drawer;
        if (this.store.get('openDrawerId') === target) {
          this.closeAllDrawers();
        } else {
          this.openDrawer(target);
        }
      });
    });

    document.querySelectorAll('[data-close-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeAllDrawers());
    });

    this.drawerBackdrop?.addEventListener('click', () => this.closeAllDrawers());
    this.dockRecord?.addEventListener('click', () => {
      this.closeAllDrawers();
      onOpenRecord?.();
    });

    this.store.on('change:photos', () => this.updatePhotoBadge());
    this.updatePhotoBadge();
  }

  openDrawer(drawerId) {
    this.closeAllDrawers();
    const el = document.getElementById(drawerId);
    if (!el) return;
    el.hidden = false;
    if (this.drawerBackdrop) this.drawerBackdrop.hidden = false;
    this.store.set({ openDrawerId: drawerId });
  }

  closeAllDrawers() {
    document.querySelectorAll('.glass-drawer').forEach((d) => {
      d.hidden = true;
    });
    if (this.drawerBackdrop) this.drawerBackdrop.hidden = true;
    this.store.set({ openDrawerId: null });
  }

  updatePhotoBadge() {
    const count = (this.store.get('photos') || []).length;
    if (this.photoCountBadge) {
      this.photoCountBadge.textContent = String(count);
      this.photoCountBadge.hidden = count === 0;
    }
  }
}
