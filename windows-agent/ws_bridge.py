"""
NEXUS Windows Agent — Async WebSocket Bridge for Native Win32 Mouse Injection.

Connects to the NEXUS WebSocket gateway, synchronizes Zustand sensitivity settings
in real time, and translates verified Android touchpad packets into Win32 SendInput
mouse movements, clicks, and scrolls.

Usage:
    pip install websockets
    python ws_bridge.py --url wss://<host>/ws --room <roomId> --token <pairingToken>
"""

from __future__ import annotations

import argparse
import asyncio
import json
import platform
import signal
import sys
from typing import Any, Dict

from pointer_service import WindowsPointerService


async def run_agent_bridge(url: str, room_id: str, token: str, dry_run: bool = False) -> None:
    try:
        import websockets  # type: ignore
    except ImportError:
        print("Missing dependency: run 'pip install websockets' first.", file=sys.stderr)
        sys.exit(1)

    from pointer_service import DryRunMouseInjector, create_default_injector

    injector = DryRunMouseInjector() if dry_run else create_default_injector()
    service = WindowsPointerService(injector=injector)

    stop_event = asyncio.Event()

    def _request_stop(*_args: Any) -> None:
        service.emergency_kill_switch()
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, _request_stop)
        except (ValueError, OSError):
            pass

    print(f"[NEXUS Windows Agent] Connecting to {url} (room={room_id}, driver={type(injector).__name__})")

    while not stop_event.is_set():
        try:
            async with websockets.connect(url, ping_interval=15, ping_timeout=10) as ws:
                await ws.send(
                    json.dumps(
                        {
                            "type": "agent:register",
                            "roomId": room_id,
                            "token": token,
                            "hostName": platform.node() or "Windows-Workstation",
                            "platform": sys.platform,
                            "driver": type(injector).__name__,
                        }
                    )
                )

                async for raw_msg in ws:
                    if stop_event.is_set():
                        break
                    try:
                        msg: Dict[str, Any] = json.loads(raw_msg)
                    except json.JSONDecodeError:
                        continue

                    msg_type = msg.get("type")

                    if msg_type == "agent:registered":
                        if isinstance(msg.get("pointerConfig"), dict):
                            service.sync_config_from_zustand(msg["pointerConfig"])
                        print("[NEXUS Windows Agent] Authorized and listening for Android pointer stream.")

                    elif msg_type == "pointer:config_sync":
                        cfg = msg.get("config")
                        if isinstance(cfg, dict):
                            updated = service.sync_config_from_zustand(cfg)
                            print(
                                f"[NEXUS Windows Agent] Config synced: speed={updated.drag_speed}x "
                                f"dz={updated.dead_zone_px}px accel={updated.pointer_acceleration} "
                                f"paused={updated.paused}"
                            )

                    elif msg_type == "agent:pointer_event":
                        packet = msg.get("packet")
                        if isinstance(packet, dict):
                            res = service.handle_ws_packet(packet)
                            if res.injected or res.clamped or res.rate_limited:
                                await ws.send(
                                    json.dumps(
                                        {
                                            "type": "agent:pointer_ack",
                                            "result": {
                                                "event": res.event,
                                                "mickeyX": res.mickey_x,
                                                "mickeyY": res.mickey_y,
                                                "wheelY": res.wheel_y,
                                                "gain": res.gain,
                                                "clamped": res.clamped,
                                                "rateLimited": res.rate_limited,
                                            },
                                            "diagnostics": service.get_diagnostics(),
                                        }
                                    )
                                )

                    elif msg_type == "agent:multi_gesture":
                        packet = msg.get("packet")
                        if isinstance(packet, dict):
                            res_g = service.handle_multi_finger_gesture(packet)
                            await ws.send(
                                json.dumps(
                                    {
                                        "type": "agent:pointer_ack",
                                        "result": {
                                            "event": "multi_gesture",
                                            "gestureId": res_g.gesture_id,
                                            "actionId": res_g.action_id,
                                            "injected": res_g.injected,
                                        },
                                        "diagnostics": service.get_diagnostics(),
                                    }
                                )
                            )

                    elif msg_type == "agent:emergency_stop":
                        service.emergency_kill_switch()
                        print("[NEXUS Windows Agent] EMERGENCY KILL-SWITCH ENGAGED — pointer halted.")

                    elif msg_type == "agent:error":
                        print(f"[NEXUS Windows Agent] Gateway error: {msg.get('message')}", file=sys.stderr)
                        return

        except Exception as exc:
            if stop_event.is_set():
                break
            print(f"[NEXUS Windows Agent] Disconnected ({exc}). Reconnecting in 2.5s...", file=sys.stderr)
            await asyncio.sleep(2.5)


def main() -> None:
    parser = argparse.ArgumentParser(description="NEXUS Windows Agent Win32 Pointer Bridge")
    parser.add_argument("--url", required=True, help="WebSocket gateway URL (e.g. wss://.../ws)")
    parser.add_argument("--room", required=True, help="Desktop room ID from NEXUS Diagnostics/Devices")
    parser.add_argument("--token", required=True, help="Room pairing token")
    parser.add_argument("--dry-run", action="store_true", help="Log pointer events without calling SendInput")
    args = parser.parse_args()

    asyncio.run(run_agent_bridge(args.url, args.room, args.token, dry_run=args.dry_run))


if __name__ == "__main__":
    main()
