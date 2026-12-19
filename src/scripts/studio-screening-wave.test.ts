import { it, expect } from 'vitest';
import { screeningWave } from './studio-screening-wave';

it('declares the actual RIFF and PCM sizes and preserves every sample', () => {
    const pcm = Buffer.from([0, 1, 255, 128, 20, 0]);
    const wav = screeningWave(pcm);
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
    expect(wav.readUInt32LE(40)).toBe(pcm.length);
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.subarray(44)).toEqual(pcm);
    expect(() => screeningWave(Buffer.alloc(1))).toThrow();
    expect(() => screeningWave(Buffer.alloc(0))).toThrow();
});
