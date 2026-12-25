export const MAX_PHOTOS = 18;

export class AppStore {
  constructor(initialState = {}) {
    this.state = {
      photos: [],
      hasUserPhotos: false,
      themeId: 'classicEmerald',
      quality: 'standard',
      mode: 'tree', // 'tree' | 'nebula'
      autoRotate: true,
      greeting: 'Merry Christmas',
      subtitle: '愿你岁岁常欢愉',
      aspect: '9:16',
      activeLightboxId: null,
      lastExport: null,
      openDrawerId: null,
      ...initialState
    };
    this._listeners = new Map();
  }

  get(key) {
    return this.state[key];
  }

  set(patch) {
    const changed = [];
    for (const [k, v] of Object.entries(patch)) {
      if (this.state[k] !== v) {
        this.state[k] = v;
        changed.push(k);
      }
    }
    if (changed.length > 0) {
      this._emit(changed);
    }
  }

  emit(eventName, payload) {
    const set = this._listeners.get(eventName);
    if (!set) return;
    for (const fn of set) {
      fn(payload, this.state);
    }
  }

  on(eventName, handler) {
    if (!this._listeners.has(eventName)) {
      this._listeners.set(eventName, new Set());
    }
    this._listeners.get(eventName).add(handler);
    return () => this._listeners.get(eventName)?.delete(handler);
  }

  _emit(changedKeys) {
    for (const key of changedKeys) {
      this.emit(`change:${key}`, this.state[key]);
    }
    this.emit('change', changedKeys);
  }
}
