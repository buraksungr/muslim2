const DEFAULT_INTRO_SECONDS = .25;
const MAX_INTRO_SECONDS = .5;
function clampIntroSeconds(value = DEFAULT_INTRO_SECONDS) {
  const seconds = Number(value);
  return Math.min(MAX_INTRO_SECONDS, Math.max(0, Number.isFinite(seconds) ? seconds : DEFAULT_INTRO_SECONDS));
}
function buildEchoFilter(echo) {
  const amount = Math.max(0, Math.min(.85, Number(echo) || 0));
  if (amount <= 0) return 'anull';
  return `aecho=0.82:${amount.toFixed(2)}:75|145:0.15|${(amount * .45).toFixed(2)}`;
}
function buildAudioFilterGraph({
  voiceInput = 1, musicInput = 2, voiceDuration, duration, head = 0, echo = .42, musicVolume = .22, fadeSeconds = .04, sampleRate = 44100,
} = {}) {
  const total = Math.max(.05, Number(duration) || Number(voiceDuration) || .05);
  const voice = Math.max(.05, Math.min(total, Number(voiceDuration) || total));
  const lead = clampIntroSeconds(head);
  const volume = Math.max(0, Math.min(1, Number(musicVolume) || 0));
  const fade = Math.min(Math.max(.01, Number(fadeSeconds) || .04), voice / 2);
  const delay = Math.round(lead * 1000);
  const musicFade = Math.min(1, total);
  const musicFadeStart = Math.max(0, total - musicFade);
  const sidechainPad = Math.max(0, total - lead - voice);
  const sidechainPadSamples = Math.max(0, Math.round(sidechainPad * (Number(sampleRate) || 44100)));
  const sidechainNode = sidechainPadSamples > 0 ? `[voiceSide]apad=pad_len=${sidechainPadSamples},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[sidechain]` : '[voiceSide]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[sidechain]';
  const voiceChain = `atrim=duration=${voice.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${fade.toFixed(3)},afade=t=out:st=${Math.max(0, voice - fade).toFixed(3)}:d=${fade.toFixed(3)}${delay ? `,adelay=${delay}|${delay}` : ''}`;
  return `[${voiceInput}:a]${voiceChain},asplit=2[voiceDry][voiceSide];[voiceDry]${buildEchoFilter(echo)}[voice];${sidechainNode};[${musicInput}:a]atrim=duration=${total.toFixed(3)},asetpts=PTS-STARTPTS,volume=${volume.toFixed(2)},afade=t=in:st=0:d=${Math.min(.5,musicFade).toFixed(3)},afade=t=out:st=${musicFadeStart.toFixed(3)}:d=${musicFade.toFixed(3)},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[music];[music][sidechain]sidechaincompress=threshold=0.01:ratio=8:attack=30:release=700[duck];[voice][duck]amix=inputs=2:duration=longest:dropout_transition=0,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,apad=whole_len=${Math.round(total * 44100)},asetpts=N/SR/TB[a]`;
}
module.exports = { DEFAULT_INTRO_SECONDS, MAX_INTRO_SECONDS, clampIntroSeconds, buildEchoFilter, buildAudioFilterGraph };
