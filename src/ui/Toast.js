export class Toast {
  constructor(container) {
    this.container = container;
  }

  show(message, durationMs = 2800) {
    if (!this.container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.container.appendChild(el);
    window.setTimeout(() => {
      el.style.transition = 'opacity 0.28s ease, transform 0.28s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      window.setTimeout(() => el.remove(), 300);
    }, durationMs);
  }
}
