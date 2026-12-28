/** Short synthesised sounds (Web Audio), so there are no audio files to load. */
const SOUNDS = {
  //         [frequency, start, length]
  correct: [[660, 0, 0.12], [880, 0.1, 0.18]],
  incorrect: [[260, 0, 0.16], [196, 0.14, 0.24]],
  button: [[520, 0, 0.04]],
  achievement: [[523, 0, 0.12], [659, 0.11, 0.12], [784, 0.22, 0.12], [1047, 0.33, 0.3]],
  finish: [[392, 0, 0.14], [523, 0.13, 0.14], [659, 0.26, 0.32]],
};
const VOLUME = 0.12;

export class SoundPlayer {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.context = null;
  }

  /** Always called from a user action first, as browsers require. Never throws. */
  play(name) {
    const settings = this.getSettings();
    if (!(name === 'button' ? settings.buttonSounds : settings.gameSounds)) return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      for (const [frequency, start, length] of SOUNDS[name]) this.tone(frequency, start, length);
    } catch {
      // No audio on this device: the game carries on silently.
    }
  }

  tone(frequency, start, length) {
    const at = this.context.currentTime + start;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(VOLUME, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
  }
}
