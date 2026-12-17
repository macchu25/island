import { useSoundSettings } from '../sound/useSoundSettings';

/** A short, non-looping gust. Filtered air only, enveloped to peak as the gate turns white. */
export function flightWind(returning: boolean) {
  const { muted, master, sfx } = useSoundSettings.getState();
  if (muted || !master || !sfx || typeof AudioContext === 'undefined') return;
  let context: AudioContext | undefined;
  try {
    const audio = new AudioContext();
    context = audio;
    const duration = returning ? 1.4 : 2.25;
    const noise = audio.createBuffer(1, Math.ceil(duration * audio.sampleRate), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
    const source = audio.createBufferSource();
    source.buffer = noise;
    const air = audio.createBiquadFilter();
    air.type = 'bandpass';
    const now = audio.currentTime;
    air.Q.value = 0.61;
    air.frequency.setValueAtTime(185, now);
    air.frequency.exponentialRampToValueAtTime(960, now + duration * 0.53);
    air.frequency.exponentialRampToValueAtTime(245, now + duration);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.32 * master * sfx, now + duration * 0.52);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(air).connect(gain).connect(audio.destination);
    source.onended = () => { if (audio.state !== 'closed') void audio.close(); };
    source.start();
    return () => { if (audio.state !== 'closed') void audio.close(); };
  } catch {
    if (context && context.state !== 'closed') void context.close();
  }
}
