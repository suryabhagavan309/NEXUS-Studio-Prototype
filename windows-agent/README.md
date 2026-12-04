# NEXUS Windows Agent — Mouse Pointer Translation Service

Native Python Win32 `SendInput` service layer translating relative Android WebSocket touchpad events into Windows mouse movements, left/right clicks, and two-finger scrolls using sensitivity settings synchronized live from Desktop Zustand.

## Features
- **Dead-Zone Filtering**: Per-touch displacement threshold (`deadZonePx`) with smooth boundary exit.
- **Sub-Pixel Remainder Accumulator**: Preserves fractional deltas across frames so low `dragSpeed` settings remain silky-smooth.
- **Optional Velocity-Based Pointer Acceleration**: Smoothly scales from `1.0x` precision micro-movements up to `2.2x` on fast flicks.
- **Safety Guardrails**: `±180` mickey per-packet clamp, `120 pkt/s` sliding-window rate limiter, Desktop Pause toggle, and Emergency Kill-Switch (`Ctrl+Alt+Shift+P`).

## Running on Windows
```bash
pip install websockets
python ws_bridge.py --url wss://<your-nexus-host>/ws --room <roomId> --token <pairingToken>
```

## Running Unit Tests (Cross-Platform)
```bash
python3 -m unittest discover -s windows-agent -p "test_*.py" -v
```
