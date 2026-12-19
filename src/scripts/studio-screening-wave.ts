/** FFmpeg pipes cannot seek back to fill RIFF sizes. Wrap the completed 16 kHz mono sample instead. */
export function screeningWave(pcm: Buffer) {
    if (!pcm.length || pcm.length % 2) throw Error('Expected complete 16-bit samples');
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(16000, 24);
    header.writeUInt32LE(32000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
}

export const screeningAudioPath = (stem: string) => stem + '-pcm-v2.wav';
