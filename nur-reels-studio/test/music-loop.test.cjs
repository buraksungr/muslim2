const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {makeLoopingMusic,probeDuration,getMediaToolStatus}=require('../src/media.cjs');

test('kısa müzik dosyası fade-crossfade döngüleriyle hedef mix süresine uzatılır', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nur-music-loop-'));
  const source=path.join(dir,'short-music.wav'),output=path.join(dir,'looped.wav');
  try {
    const status=getMediaToolStatus();
    if (!status.ffmpeg.exists) { t.skip('FFmpeg ikilisi bu ortamda kurulu değil; CI paket testinde ikili mevcut olur.'); return; }
    const ffmpeg=status.ffmpeg.path;
    const generated=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=220:duration=2:sample_rate=44100','-c:a','pcm_s16le',source],{encoding:'utf8'});
    assert.equal(generated.status,0,generated.stderr);
    const loop=await makeLoopingMusic(source,.4,10.25,output);
    const duration=await probeDuration(output);
    assert.ok(loop.segments>2);
    assert.ok(loop.crossfade>0);
    assert.ok(Math.abs(duration-10.25)<.02,`looped audio ${duration}s`);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
