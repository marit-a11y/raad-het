class TiltDetector {
  constructor() {
    this.onCorrect = null;
    this.onSkip    = null;
    this.isActive  = false;
    this.lastTrigger = 0;
    this.debounceMs   = 1500;
    this.neutralForward = 0;
    this.smoothed     = 0;
    this.threshold    = 45;
    this.neutralZone  = 15;
    this.dwellMs      = 300;  // moet 300ms boven drempel blijven
    this._dwellSince  = 0;
    this._dwellDir    = 0;
    this.waitingForNeutral = false;
    this._handler = this._handle.bind(this);
  }

  _forwardTilt(e) {
    const gamma = e.gamma ?? 0;
    const beta  = e.beta  ?? 0;
    // Als de telefoon plat ligt in landscape: gamma ≈ ±90°
    // Dan is beta de juiste kantelas (0° = plat, +180° = naar beneden, negatief = naar boven)
    if (this._flatLandscape) return beta;
    const angle = screen.orientation?.angle ?? 0;
    if (Math.abs(angle - 90)  < 45) return -gamma;
    if (Math.abs(angle - 270) < 45) return  gamma;
    return beta;
  }

  needsPermissionDialog() { return false; }
  async requestPermission() { return 'granted'; }

  start() {
    return new Promise((resolve) => {
      this.isActive = false;
      this.waitingForNeutral = false;
      let samples = [];

      const calibrate = (e) => {
        samples.push({ fwd: this._forwardTilt(e), gamma: e.gamma ?? 0 });
        if (samples.length >= 15) {
          const avgGamma = samples.reduce((a, b) => a + b.gamma, 0) / samples.length;
          this._flatLandscape = Math.abs(avgGamma) > 60;
          this.neutralForward = samples.reduce((a, b) => a + b.fwd, 0) / samples.length;
          this.smoothed = this.neutralForward;

          window.removeEventListener('deviceorientation', calibrate);
          window.removeEventListener('deviceorientationabsolute', calibrate);
          this.isActive = true;
          window.addEventListener('deviceorientation', this._handler, true);
          window.addEventListener('deviceorientationabsolute', this._handler, true);
          resolve();
        }
      };

      window.addEventListener('deviceorientation', calibrate);
      window.addEventListener('deviceorientationabsolute', calibrate);

      setTimeout(() => {
        if (!this.isActive) {
          this.neutralForward = this.smoothed = 0;
          window.removeEventListener('deviceorientation', calibrate);
          window.removeEventListener('deviceorientationabsolute', calibrate);
          this.isActive = true;
          window.addEventListener('deviceorientation', this._handler, true);
          window.addEventListener('deviceorientationabsolute', this._handler, true);
          resolve();
        }
      }, 1200);
    });
  }

  stop() {
    this.isActive = false;
    window.removeEventListener('deviceorientation', this._handler, true);
    window.removeEventListener('deviceorientationabsolute', this._handler, true);
  }

  _handle(e) {
    if (!this.isActive) return;
    const raw = this._forwardTilt(e);
    this.smoothed = this.smoothed * 0.65 + raw * 0.35;
    const delta = this.smoothed - this.neutralForward;

    const dbg = document.getElementById('debug');
    if (dbg) {
      dbg.textContent = `${this._flatLandscape ? 'β-as' : 'γ-as'} β:${(e.beta??0).toFixed(0)} γ:${(e.gamma??0).toFixed(0)} Δ:${delta.toFixed(0)}`;
    }

    if (this.waitingForNeutral) {
      if (Math.abs(delta) < this.neutralZone) this.waitingForNeutral = false;
      return;
    }

    const now = Date.now();
    if (now - this.lastTrigger < this.debounceMs) return;

    if (Math.abs(delta) > this.threshold) {
      const dir = delta > 0 ? 1 : -1;
      if (dir !== this._dwellDir) { this._dwellSince = now; this._dwellDir = dir; }
      if (now - this._dwellSince >= this.dwellMs) {
        this.lastTrigger = now;
        this.waitingForNeutral = true;
        this._dwellDir = 0;
        if (dir > 0) this.onCorrect?.();
        else         this.onSkip?.();
      }
    } else {
      this._dwellDir = 0;
    }
  }
}

const tiltDetector = new TiltDetector();
