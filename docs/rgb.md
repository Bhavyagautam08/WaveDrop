# WaveDrop RGB v2

WaveDrop uses a custom, SSTV-inspired analog format. Use WaveDrop on both ends. Conventional Robot 36 receivers expect different timing and color encoding.

The transmitter fits the entire image inside a 96 × 72 canvas. It reads left to right, top to bottom. Every pixel takes 16.5 ms. Red comes first, green second and blue third. Each component occupies its own 5.5 ms sine tone. Phase stays continuous across tone boundaries. Both devices must use v2 because v1 has different reference tones and row timing.

```text
frequency in Hz = 1500 + channel × 800 / 255
channel         = clamp(round((frequency − 1500) × 255 / 800), 0, 255)

RGB(255, 165, 0) → 2300 Hz → 2017.65 Hz → 1500 Hz
```

| Segment | Signal | Duration |
| --- | --- | --- |
| Warm-up | 1900 Hz | 100 ms |
| Calibration | 1500 Hz, 2300 Hz | 100 + 100 ms |
| Sync and final reference | 1100 Hz, 1900 Hz | 150 + 150 ms |
| Row marker | 1100 Hz, 2600 Hz | 12 + 8 ms |
| Row payload | 96 consecutive R, G, B triples | 1584 ms |
| Tail | Silence for decoder lookahead | 120 ms |

Repeat the row marker and payload 72 times. The image ends at 116.088 s. WAV playback including the tail takes 116.208 s. All dimensions and times are fixed for this version. There is no network handshake, hidden picture, file name or alpha channel in the signal.

## Receiving

1. Detect the leader and first row using normalized tone power (Goertzel).
2. Locate the transition between the two row tones by correlating with a local reference at several offsets. Repeat on each row to correct for drift.
3. Estimate the playback speed from the 1500, 2300 and final 1900 Hz references. Measure their phase over a 40 ms interval and divide the observed frequencies by their expected values. Accept estimates within 0.3% of nominal speed and require at least two to agree within 0.03%. Use their mean to correct the initial row period and measured frequencies. Start listening before the warm-up so the receiver can collect the entire sequence.
4. For each component, measure phase in two overlapping windows centered as a pair 4.1 ms into the tone. This leaves time for short reflections of the previous tone to fade. Subtract the expected phase change for 1900 Hz and convert the remaining rotation to a frequency offset.
5. Divide the frequency by the calibrated speed and map it back to a byte. Assemble the three bytes into an opaque pixel and emit one completed row at a time.

The receiver searches up to 64 ms either side of the expected row boundary to recover after audio gaps. It uses predicted timing if a marker is missing and stops after four consecutive missed markers. A completed scan does not guarantee an error-free photo. Echo, movement, automatic mic processing and other sounds can distort colors. The signal is audible and anyone within earshot can record or decode it.
