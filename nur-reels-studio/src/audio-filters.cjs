function buildEchoFilter(echo) {
  const amount = Math.max(0, Math.min(.85, Number(echo) || 0));
  if (amount <= 0) return 'anull';
  return `aecho=0.82:${amount.toFixed(2)}:75|145:0.15|${(amount * .45).toFixed(2)}`;
}
function buildAudioFilterGraph({
  voiceInput = 3, musicInput = 4, duration, head = 1, echo = .42, musicVolume = .22,
} = {}) {
  const length = Math.max(.1, Number(duration) || .1);
  const lead = Math.max(0, Number(head) || 0);
  const volume = Math.max(0, Math.min(1, Number(musicVolume) || 0));
  const delay = Math.round(lead * 1000);
  const musicFadeStart = Math.max(0, length - 2);
  return `[${voiceInput}:a]atrim=duration=${length.toFixed(3)},asetpts=PTS-STARTPTS${delay ? `,adelay=${delay}|${delay}` : ''},asplit=2[voiceDry][voiceSide];[voiceDry]${buildEchoFilter(echo)}[voice];[${musicInput}:a]atrim=duration=${length.toFixed(3)},asetpts=PTS-STARTPTS,volume=${volume.toFixed(2)},afade=t=out:st=${musicFadeStart.toFixed(3)}:d=${Math.min(2, length).toFixed(3)}[music];[music][voiceSide]sidechaincompress=threshold=0.01:ratio=8:attack=30:release=700[duck];[voice][duck]amix=inputs=2:duration=longest:dropout_transition=0,atrim=0:${(length + lead).toFixed(3)},asetpts=N/SR/TB[a]`;
}
module.exports = { buildEchoFilter, buildAudioFilterGraph };
