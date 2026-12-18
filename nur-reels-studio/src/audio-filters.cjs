const DEFAULT_INTRO_SECONDS = .25;
const MAX_INTRO_SECONDS = .5;
const DEFAULT_MUSIC_TAIL_SECONDS = 3;
const DEFAULT_MUSIC_FADEOUT_SECONDS = 2;
function clamp(value, min, max, fallback = 0) { const number = Number(value); return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback)); }
function clampIntroSeconds(value = DEFAULT_INTRO_SECONDS) { return clamp(value, 0, MAX_INTRO_SECONDS, DEFAULT_INTRO_SECONDS); }
function clampMusicIntroSeconds(value = 0) { return clamp(value, 0, 4, 0); }
function clampMusicTailSeconds(value = DEFAULT_MUSIC_TAIL_SECONDS) { return clamp(value, 0, 15, DEFAULT_MUSIC_TAIL_SECONDS); }
function clampMusicFadeOutSeconds(value = DEFAULT_MUSIC_FADEOUT_SECONDS) { return clamp(value, 0, 6, DEFAULT_MUSIC_FADEOUT_SECONDS); }
function calculateRenderDuration({ voiceDuration, head = DEFAULT_INTRO_SECONDS, musicIntroSeconds = 0, musicTailSeconds = DEFAULT_MUSIC_TAIL_SECONDS } = {}) {
  const voice = Math.max(.05, Number(voiceDuration) || .05);
  return clampMusicIntroSeconds(musicIntroSeconds) + clampIntroSeconds(head) + voice + clampMusicTailSeconds(musicTailSeconds);
}
function buildEchoFilter(echo) {
  const amount = Math.max(0, Math.min(.85, Number(echo) || 0));
  if (amount <= 0) return 'anull';
  return `aecho=0.82:${amount.toFixed(2)}:75|145:0.15|${(amount * .45).toFixed(2)}`;
}
function buildCrossfadeLoopFilter({ sourceDuration, startAt = 0, targetDuration, input = 0 } = {}) {
  const source = Math.max(.05, Number(sourceDuration) || .05);
  const start = ((Number(startAt) || 0) % source + source) % source;
  const target = Math.max(.05, Number(targetDuration) || .05);
  const crossfade = source >= 1 ? Math.min(.45, Math.max(.12, source * .06), (source - start) * .4) : 0;
  if (!crossfade) return { filter: `[${input}:a]atrim=start=${start.toFixed(3)}:duration=${(source - start).toFixed(3)},asetpts=PTS-STARTPTS,aloop=loop=-1:size=2147483647,atrim=duration=${target.toFixed(3)},asetpts=PTS-STARTPTS[musicLoop]`, segments: 1, crossfade: 0 };
  const firstSpan = source - start;
  const cycles = Math.max(2, Math.ceil(target / Math.max(.05, source - crossfade)) + 2);
  const splitLabels = Array.from({ length: cycles }, (_, index) => `[musicSource${index}]`).join('');
  const parts = [`[${input}:a]asplit=${cycles}${splitLabels}`];
  for (let index = 0; index < cycles; index++) {
    const startAtSegment = index === 0 ? start : 0;
    const endAtSegment = index === 0 ? source : source;
    parts.push(`[musicSource${index}]atrim=start=${startAtSegment.toFixed(3)}:end=${endAtSegment.toFixed(3)},asetpts=PTS-STARTPTS[musicSegment${index}]`);
  }
  let joined = 'musicSegment0';
  for (let index = 1; index < cycles; index++) {
    const output = index === cycles - 1 ? 'musicJoined' : `musicJoined${index}`;
    parts.push(`[${joined}][musicSegment${index}]acrossfade=d=${crossfade.toFixed(3)}:c1=tri:c2=tri[${output}]`);
    joined = output;
  }
  parts.push(`[${joined}]atrim=duration=${target.toFixed(3)},asetpts=PTS-STARTPTS[musicLoop]`);
  return { filter: parts.join(';'), segments: cycles, crossfade };
}
function buildAudioFilterGraph({
  voiceInput = 1, musicInput = 2, voiceDuration, duration, head = 0, musicIntroSeconds = 0,
  echo = .42, musicVolume = .22, fadeSeconds = .04, musicFadeOutSeconds = DEFAULT_MUSIC_FADEOUT_SECONDS,
  sampleRate = 44100,
} = {}) {
  const total = Math.max(.05, Number(duration) || Number(voiceDuration) || .05);
  const voice = Math.max(.05, Math.min(total, Number(voiceDuration) || total));
  const voiceDelaySeconds = clampMusicIntroSeconds(musicIntroSeconds) + clampIntroSeconds(head);
  const volume = Math.max(0, Math.min(1, Number(musicVolume) || 0));
  const fade = Math.min(Math.max(.01, Number(fadeSeconds) || .04), voice / 2);
  const delay = Math.round(voiceDelaySeconds * 1000);
  const musicFade = Math.min(clampMusicFadeOutSeconds(musicFadeOutSeconds), total);
  const musicFadeStart = Math.max(0, total - musicFade);
  const voiceChain = `atrim=duration=${voice.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${fade.toFixed(3)},afade=t=out:st=${Math.max(0, voice - fade).toFixed(3)}:d=${fade.toFixed(3)}${delay ? `,adelay=${delay}|${delay}` : ''}`;
  const sidechainNode = `[voiceSide]apad=whole_dur=${total.toFixed(3)},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[sidechain]`;
  const musicFadeFilters = musicFade > 0 ? `,afade=t=out:st=${musicFadeStart.toFixed(3)}:d=${musicFade.toFixed(3)}` : '';
  return `[${voiceInput}:a]${voiceChain},asplit=2[voiceDry][voiceSide];[voiceDry]${buildEchoFilter(echo)}[voice];${sidechainNode};[${musicInput}:a]atrim=duration=${total.toFixed(3)},asetpts=PTS-STARTPTS,volume=${volume.toFixed(2)}${musicFadeFilters},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[music];[music][sidechain]sidechaincompress=threshold=0.01:ratio=8:attack=30:release=800[duck];[voice][duck]amix=inputs=2:duration=longest:dropout_transition=0,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,apad=whole_dur=${total.toFixed(3)},atrim=duration=${total.toFixed(3)},asetpts=N/SR/TB[a]`;
}
module.exports = {
  DEFAULT_INTRO_SECONDS, MAX_INTRO_SECONDS, DEFAULT_MUSIC_TAIL_SECONDS, DEFAULT_MUSIC_FADEOUT_SECONDS,
  clampIntroSeconds, clampMusicIntroSeconds, clampMusicTailSeconds, clampMusicFadeOutSeconds,
  calculateRenderDuration, buildEchoFilter, buildCrossfadeLoopFilter, buildAudioFilterGraph,
};
