Component({
  properties: {
    src: {type: String, value: ''}, fallback: {type: String, value: ''},
    candidates: {type: Array, value: []}, mode: {type: String, value: 'aspectFill'},
    hint: {type: String, value: '暂无图片'}, lazy: {type: Boolean, value: true},
    roundAvatar: {type: Boolean, value: false},
    showFallback: {type: Boolean, value: false}, showPending: {type: Boolean, value: false}
  },
  data: {current: '', usingFallback: false, waiting: false, frame: []},
  observers: {
    'src, fallback, candidates': function(src, fallback, candidates) {
      const all = [src].concat(Array.isArray(candidates) ? candidates : [], fallback)
        .filter((url, i, arr) => typeof url === 'string' && url && arr.indexOf(url) === i);
      if (this._all && this._all.length === all.length && this._all.every((v, i) => v === all[i])) return;
      this._all = all;
      this._index = 0;
      this.showCandidate();
    }
  },
  methods: {
    showCandidate() {
      const src = this._all[this._index] || '';
      this.setData({current: src, waiting:!!src, usingFallback: !!src && this._index > 0, frame: src ? [{src}] : []});
    },
    onLoaded(e) {
      if (this.data.current && e.currentTarget.dataset.src === this.data.current && this.data.waiting) this.setData({waiting:false});
    },
    onError(e) {
      if (!this.data.current || !this._all || e.currentTarget.dataset.src !== this.data.current) return;
      this._index += 1;
      this.showCandidate();
    },
    onTap() {
      if (this.data.current) this.triggerEvent('phototap', {src:this.data.current, fallback:this.data.usingFallback});
    }
  }
});
