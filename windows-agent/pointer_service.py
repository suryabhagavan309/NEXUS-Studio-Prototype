"""
NEXUS Windows Agent — Mouse Pointer Translation & Win32 SendInput Service Layer.

Translates raw relative touchpad packets streamed from the Android companion
WebSocket into clamped, rate-limited Windows mouse pointer movements, clicks,
and scroll events while respecting sensitivity settings synchronized from Zustand.
"""

from __future__ import annotations

import ctypes
import math
import sys
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Deque, Dict, List, Optional, Protocol, Tuple


# Win32 SendInput constants
INPUT_MOUSE = 0
INPUT_KEYBOARD = 1
MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_HWHEEL = 0x1000
WHEEL_DELTA = 120

KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002

# Win32 Virtual-Key Codes for Multi-Finger Windows OS Shortcuts
VK_TAB = 0x09
VK_LEFT = 0x25
VK_UP = 0x26
VK_RIGHT = 0x27
VK_DOWN = 0x28
VK_A = 0x41
VK_D = 0x44
VK_LWIN = 0x5B
VK_LCONTROL = 0xA2
VK_LMENU = 0xA4  # Left Alt

EXTENDED_VKS = {VK_LWIN, VK_LEFT, VK_UP, VK_RIGHT, VK_DOWN}

# Allowlisted Windows OS Shortcut Key Chords (never arbitrary raw keystrings)
WINDOWS_OS_SHORTCUT_CHORDS: Dict[str, Tuple[int, ...]] = {
    "system.virtual_desktop_next": (VK_LCONTROL, VK_LWIN, VK_RIGHT),
    "system.virtual_desktop_prev": (VK_LCONTROL, VK_LWIN, VK_LEFT),
    "system.task_view": (VK_LWIN, VK_TAB),
    "system.show_desktop": (VK_LWIN, VK_D),
    "system.app_switcher": (VK_LMENU, VK_TAB),
    "system.action_center": (VK_LWIN, VK_A),
}

SNAP_DIRECTION_VKS: Dict[str, int] = {
    "left": VK_LEFT,
    "right": VK_RIGHT,
    "maximize": VK_UP,
    "minimize": VK_DOWN,
}


def _clamp(value: float, low: float, high: float) -> float:
    if not math.isfinite(value):
        return low
    return max(low, min(high, value))


@dataclass
class PointerConfig:
    """Authoritative sensitivity and guardrail settings synced from Desktop Zustand."""

    drag_speed: float = 1.35
    dead_zone_px: float = 8.0
    scroll_speed: float = 1.2
    pointer_acceleration: bool = True
    max_delta_per_event: int = 180
    max_wheel_per_event: int = 360
    max_packets_per_sec: int = 120
    paused: bool = False

    @classmethod
    def from_zustand_dict(cls, payload: Dict[str, Any], base: Optional["PointerConfig"] = None) -> "PointerConfig":
        """Sanitizes camelCase Zustand preferences (or snake_case dicts) into bounded config."""
        ref = base or cls()
        drag_speed = payload.get("dragSpeed", payload.get("drag_speed", ref.drag_speed))
        dead_zone = payload.get("deadZonePx", payload.get("dead_zone_px", ref.dead_zone_px))
        scroll_speed = payload.get("scrollSpeed", payload.get("scroll_speed", ref.scroll_speed))
        accel = payload.get("pointerAcceleration", payload.get("pointer_acceleration", ref.pointer_acceleration))
        max_delta = payload.get("maxDeltaPerEvent", payload.get("max_delta_per_event", ref.max_delta_per_event))
        max_pps = payload.get("maxPacketsPerSec", payload.get("max_packets_per_sec", ref.max_packets_per_sec))
        paused = payload.get("paused", payload.get("pointerPaused", ref.paused))

        return cls(
            drag_speed=_clamp(float(drag_speed), 0.2, 4.0),
            dead_zone_px=_clamp(float(dead_zone), 0.0, 40.0),
            scroll_speed=_clamp(float(scroll_speed), 0.2, 4.0),
            pointer_acceleration=bool(accel),
            max_delta_per_event=int(_clamp(float(max_delta), 20, 400)),
            max_wheel_per_event=ref.max_wheel_per_event,
            max_packets_per_sec=int(_clamp(float(max_pps), 15, 240)),
            paused=bool(paused),
        )


@dataclass
class TranslationResult:
    """Structured translation output emitted for OS injection and Desktop telemetry."""

    event: str
    injected: bool = False
    mickey_x: int = 0
    mickey_y: int = 0
    wheel_x: int = 0
    wheel_y: int = 0
    gain: float = 1.0
    rem_x: float = 0.0
    rem_y: float = 0.0
    inside_dead_zone: bool = False
    clamped: bool = False
    rate_limited: bool = False
    paused: bool = False
    button: str = "none"


@dataclass
class MultiGestureResult:
    """Structured output for 3-finger / 4-finger touchpad gesture shortcut execution."""

    gesture_id: str
    action_id: str
    injected: bool = False
    paused: bool = False
    chord_vks: Tuple[int, ...] = ()


class MouseInjector(Protocol):
    """OS-level mouse & keyboard chord injector interface."""

    def move_relative(self, dx: int, dy: int) -> None: ...
    def left_click(self) -> None: ...
    def right_click(self) -> None: ...
    def scroll(self, wheel_y: int, wheel_x: int = 0) -> None: ...
    def send_key_chord(self, vks: Tuple[int, ...]) -> None: ...


# Proper 64-bit / 32-bit compatible Win32 INPUT structs via ctypes
ULONG_PTR = ctypes.c_ulonglong if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_ulong


class _MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", ctypes.c_long),
        ("dy", ctypes.c_long),
        ("mouseData", ctypes.c_ulong),
        ("dwFlags", ctypes.c_ulong),
        ("time", ctypes.c_ulong),
        ("dwExtraInfo", ULONG_PTR),
    ]


class _KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", ctypes.c_ushort),
        ("wScan", ctypes.c_ushort),
        ("dwFlags", ctypes.c_ulong),
        ("time", ctypes.c_ulong),
        ("dwExtraInfo", ULONG_PTR),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("mi", _MOUSEINPUT), ("ki", _KEYBDINPUT)]


class _INPUT(ctypes.Structure):
    _anonymous_ = ("_union",)
    _fields_ = [("type", ctypes.c_ulong), ("_union", _INPUT_UNION)]


class Win32MouseInjector:
    """Native Windows user32.SendInput mouse pointer and keyboard chord driver."""

    def __init__(self) -> None:
        if sys.platform != "win32":
            raise RuntimeError("Win32MouseInjector can only run on Windows.")
        self._user32 = ctypes.windll.user32
        self._send_input = self._user32.SendInput
        self._send_input.argtypes = (ctypes.c_uint, ctypes.POINTER(_INPUT), ctypes.c_int)
        self._send_input.restype = ctypes.c_uint

    def _dispatch(self, events: List[_MOUSEINPUT]) -> None:
        if not events:
            return
        arr = (_INPUT * len(events))()
        for idx, mi in enumerate(events):
            arr[idx].type = INPUT_MOUSE
            arr[idx].mi = mi
        self._send_input(len(events), arr, ctypes.sizeof(_INPUT))

    def _dispatch_keys(self, events: List[_KEYBDINPUT]) -> None:
        if not events:
            return
        arr = (_INPUT * len(events))()
        for idx, ki in enumerate(events):
            arr[idx].type = INPUT_KEYBOARD
            arr[idx].ki = ki
        self._send_input(len(events), arr, ctypes.sizeof(_INPUT))

    def move_relative(self, dx: int, dy: int) -> None:
        if dx == 0 and dy == 0:
            return
        self._dispatch([_MOUSEINPUT(dx=dx, dy=dy, mouseData=0, dwFlags=MOUSEEVENTF_MOVE, time=0, dwExtraInfo=0)])

    def left_click(self) -> None:
        self._dispatch(
            [
                _MOUSEINPUT(dx=0, dy=0, mouseData=0, dwFlags=MOUSEEVENTF_LEFTDOWN, time=0, dwExtraInfo=0),
                _MOUSEINPUT(dx=0, dy=0, mouseData=0, dwFlags=MOUSEEVENTF_LEFTUP, time=0, dwExtraInfo=0),
            ]
        )

    def right_click(self) -> None:
        self._dispatch(
            [
                _MOUSEINPUT(dx=0, dy=0, mouseData=0, dwFlags=MOUSEEVENTF_RIGHTDOWN, time=0, dwExtraInfo=0),
                _MOUSEINPUT(dx=0, dy=0, mouseData=0, dwFlags=MOUSEEVENTF_RIGHTUP, time=0, dwExtraInfo=0),
            ]
        )

    def scroll(self, wheel_y: int, wheel_x: int = 0) -> None:
        events: List[_MOUSEINPUT] = []
        if wheel_y != 0:
            events.append(
                _MOUSEINPUT(
                    dx=0,
                    dy=0,
                    mouseData=ctypes.c_ulong(wheel_y).value,
                    dwFlags=MOUSEEVENTF_WHEEL,
                    time=0,
                    dwExtraInfo=0,
                )
            )
        if wheel_x != 0:
            events.append(
                _MOUSEINPUT(
                    dx=0,
                    dy=0,
                    mouseData=ctypes.c_ulong(wheel_x).value,
                    dwFlags=MOUSEEVENTF_HWHEEL,
                    time=0,
                    dwExtraInfo=0,
                )
            )
        self._dispatch(events)

    def send_key_chord(self, vks: Tuple[int, ...]) -> None:
        if not vks:
            return
        events: List[_KEYBDINPUT] = []
        # Press keys in forward order
        for vk in vks:
            flags = KEYEVENTF_EXTENDEDKEY if vk in EXTENDED_VKS else 0
            events.append(_KEYBDINPUT(wVk=vk, wScan=0, dwFlags=flags, time=0, dwExtraInfo=0))
        # Release keys in reverse order
        for vk in reversed(vks):
            flags = KEYEVENTF_KEYUP | (KEYEVENTF_EXTENDEDKEY if vk in EXTENDED_VKS else 0)
            events.append(_KEYBDINPUT(wVk=vk, wScan=0, dwFlags=flags, time=0, dwExtraInfo=0))
        self._dispatch_keys(events)


@dataclass
class DryRunMouseInjector:
    """Safe cross-platform mock injector for Linux/macOS development and automated tests."""

    recorded_events: List[Tuple[str, Tuple[int, ...]]] = field(default_factory=list)

    def move_relative(self, dx: int, dy: int) -> None:
        if dx != 0 or dy != 0:
            self.recorded_events.append(("move", (dx, dy)))

    def left_click(self) -> None:
        self.recorded_events.append(("left_click", ()))

    def right_click(self) -> None:
        self.recorded_events.append(("right_click", ()))

    def scroll(self, wheel_y: int, wheel_x: int = 0) -> None:
        if wheel_y != 0 or wheel_x != 0:
            self.recorded_events.append(("scroll", (wheel_y, wheel_x)))

    def send_key_chord(self, vks: Tuple[int, ...]) -> None:
        if vks:
            self.recorded_events.append(("key_chord", tuple(vks)))


def create_default_injector() -> MouseInjector:
    if sys.platform == "win32":
        return Win32MouseInjector()
    return DryRunMouseInjector()


class PointerTranslationEngine:
    """
    Deterministic translation pipeline:
    1. Pause / Emergency Kill-Switch Gate
    2. Sliding-Window Rate Limiter (max packets/sec)
    3. Per-Touch Dead-Zone Filter
    4. Optional Velocity-Based Pointer Acceleration
    5. Sub-Pixel Remainder Accumulator
    6. Per-Event Magnitude Clamping
    """

    def __init__(self, config: Optional[PointerConfig] = None) -> None:
        self.config: PointerConfig = config or PointerConfig()

        # Per-touch dead-zone tracking
        self._dz_accum_x: float = 0.0
        self._dz_accum_y: float = 0.0
        self._dz_unlocked: bool = False

        # Sub-pixel fractional remainder accumulators
        self._rem_x: float = 0.0
        self._rem_y: float = 0.0

        # Sliding-window timestamps (1.0 second window)
        self._packet_times: Deque[float] = deque()

        # Runtime telemetry counters
        self.total_moves: int = 0
        self.total_clicks: int = 0
        self.total_scrolls: int = 0
        self.total_multi_gestures: int = 0
        self.clamped_count: int = 0
        self.rate_limited_count: int = 0
        self.last_gain: float = 1.0
        self.last_multi_gesture: str = ""
        self.last_multi_action: str = ""

    def reset_touch_state(self) -> None:
        self._dz_accum_x = 0.0
        self._dz_accum_y = 0.0
        self._dz_unlocked = False
        self._rem_x = 0.0
        self._rem_y = 0.0

    def update_config(self, payload: Dict[str, Any]) -> PointerConfig:
        was_paused = self.config.paused
        self.config = PointerConfig.from_zustand_dict(payload, self.config)
        if self.config.paused and not was_paused:
            self.reset_touch_state()
        return self.config

    def set_paused(self, paused: bool) -> None:
        self.config.paused = bool(paused)
        if self.config.paused:
            self.reset_touch_state()

    def current_packets_per_sec(self, now: Optional[float] = None) -> int:
        ts = time.monotonic() if now is None else now
        cutoff = ts - 1.0
        while self._packet_times and self._packet_times[0] < cutoff:
            self._packet_times.popleft()
        return len(self._packet_times)

    def _allow_rate(self, now: float) -> bool:
        count = self.current_packets_per_sec(now)
        if count >= self.config.max_packets_per_sec:
            self.rate_limited_count += 1
            return False
        self._packet_times.append(now)
        return True

    def _compute_acceleration_gain(self, raw_dx: float, raw_dy: float, dt_ms: float) -> float:
        if not self.config.pointer_acceleration:
            return 1.0
        safe_dt = max(4.0, min(200.0, dt_ms if math.isfinite(dt_ms) and dt_ms > 0 else 16.0))
        velocity = math.hypot(raw_dx, raw_dy) / safe_dt  # px per ms
        # Smooth precision-to-flick curve: 1.0x below 0.25 px/ms, ramping up to 2.2x on fast flicks
        if velocity <= 0.25:
            return 1.0
        normalized = min(1.0, (velocity - 0.25) / 2.25)
        smooth_step = normalized * normalized * (3.0 - 2.0 * normalized)
        return round(1.0 + smooth_step * 1.2, 3)

    def translate(
        self,
        event: str,
        raw_dx: float = 0.0,
        raw_dy: float = 0.0,
        dt_ms: float = 16.0,
        now: Optional[float] = None,
    ) -> TranslationResult:
        ts = time.monotonic() if now is None else now
        safe_dx = raw_dx if math.isfinite(raw_dx) else 0.0
        safe_dy = raw_dy if math.isfinite(raw_dy) else 0.0

        # 1. Pause & Emergency Kill-Switch Gate
        if self.config.paused:
            return TranslationResult(event=event, paused=True)

        # Lifecycle events always bypass rate limiter so state resets cleanly
        if event == "touch_start":
            self.reset_touch_state()
            return TranslationResult(event=event, inside_dead_zone=self.config.dead_zone_px > 0)

        if event == "touch_end":
            self.reset_touch_state()
            return TranslationResult(event=event)

        # 2. Sliding-Window Rate Limiter
        if not self._allow_rate(ts):
            return TranslationResult(event=event, rate_limited=True, rem_x=self._rem_x, rem_y=self._rem_y)

        # 3. Click Events
        if event == "left_click":
            self.total_clicks += 1
            return TranslationResult(event=event, injected=True, button="left")

        if event == "right_click":
            self.total_clicks += 1
            return TranslationResult(event=event, injected=True, button="right")

        # 4. Two-Finger / Precision Scroll
        if event == "scroll":
            scaled_y = -safe_dy * self.config.scroll_speed * 4.5
            scaled_x = safe_dx * self.config.scroll_speed * 4.5
            max_w = self.config.max_wheel_per_event
            clamped = abs(scaled_y) > max_w or abs(scaled_x) > max_w
            if clamped:
                self.clamped_count += 1
            wheel_y = int(_clamp(round(scaled_y), -max_w, max_w))
            wheel_x = int(_clamp(round(scaled_x), -max_w, max_w))
            if wheel_y != 0 or wheel_x != 0:
                self.total_scrolls += 1
            return TranslationResult(
                event=event,
                injected=(wheel_y != 0 or wheel_x != 0),
                wheel_x=wheel_x,
                wheel_y=wheel_y,
                clamped=clamped,
                button="scroll",
            )

        # 5. Relative Cursor Move
        if event == "move":
            eff_dx = safe_dx
            eff_dy = safe_dy

            # Dead-Zone Filter (per-touch accumulation)
            if not self._dz_unlocked and self.config.dead_zone_px > 0:
                self._dz_accum_x += safe_dx
                self._dz_accum_y += safe_dy
                dist = math.hypot(self._dz_accum_x, self._dz_accum_y)
                if dist < self.config.dead_zone_px:
                    return TranslationResult(
                        event=event,
                        inside_dead_zone=True,
                        rem_x=self._rem_x,
                        rem_y=self._rem_y,
                    )
                # Smooth exit: emit only displacement beyond the dead-zone radius
                self._dz_unlocked = True
                excess = dist - self.config.dead_zone_px
                unit_x = self._dz_accum_x / dist
                unit_y = self._dz_accum_y / dist
                eff_dx = unit_x * excess
                eff_dy = unit_y * excess

            # Optional Pointer Acceleration + Zustand dragSpeed
            gain = self._compute_acceleration_gain(eff_dx, eff_dy, dt_ms)
            self.last_gain = gain
            scaled_x = eff_dx * self.config.drag_speed * gain
            scaled_y = eff_dy * self.config.drag_speed * gain

            # Sub-Pixel Remainder Accumulator
            total_x = scaled_x + self._rem_x
            total_y = scaled_y + self._rem_y
            int_x = math.trunc(total_x)
            int_y = math.trunc(total_y)
            self._rem_x = round(total_x - int_x, 4)
            self._rem_y = round(total_y - int_y, 4)

            # Per-Event Delta Clamping
            cap = self.config.max_delta_per_event
            clamped = abs(int_x) > cap or abs(int_y) > cap
            if clamped:
                self.clamped_count += 1
                int_x = int(_clamp(int_x, -cap, cap))
                int_y = int(_clamp(int_y, -cap, cap))

            injected = int_x != 0 or int_y != 0
            if injected:
                self.total_moves += 1

            return TranslationResult(
                event=event,
                injected=injected,
                mickey_x=int_x,
                mickey_y=int_y,
                gain=gain,
                rem_x=self._rem_x,
                rem_y=self._rem_y,
                inside_dead_zone=False,
                clamped=clamped,
            )

        return TranslationResult(event=event)


class WindowsPointerService:
    """
    Service layer binding WebSocket payloads + Zustand sensitivity settings
    to the translation engine and Win32 SendInput mouse & keyboard driver.
    """

    def __init__(
        self,
        injector: Optional[MouseInjector] = None,
        config: Optional[PointerConfig] = None,
    ) -> None:
        self.injector: MouseInjector = injector or create_default_injector()
        self.engine: PointerTranslationEngine = PointerTranslationEngine(config)

    def sync_config_from_zustand(self, zustand_prefs: Dict[str, Any]) -> PointerConfig:
        return self.engine.update_config(zustand_prefs)

    def set_paused(self, paused: bool) -> None:
        self.engine.set_paused(paused)

    def emergency_kill_switch(self) -> None:
        """Immediately halts all pointer and gesture injection and clears buffered remainders."""
        self.engine.set_paused(True)

    def handle_ws_packet(self, packet: Dict[str, Any], now: Optional[float] = None) -> TranslationResult:
        event = str(packet.get("event", "")).strip()
        raw_dx = float(packet.get("rawDx", packet.get("dx", 0.0)) or 0.0)
        raw_dy = float(packet.get("rawDy", packet.get("dy", 0.0)) or 0.0)
        dt_ms = float(packet.get("dtMs", 16.0) or 16.0)

        res = self.engine.translate(event=event, raw_dx=raw_dx, raw_dy=raw_dy, dt_ms=dt_ms, now=now)

        if res.injected and not res.paused and not res.rate_limited:
            if res.event == "move":
                self.injector.move_relative(res.mickey_x, res.mickey_y)
            elif res.event == "left_click":
                self.injector.left_click()
            elif res.event == "right_click":
                self.injector.right_click()
            elif res.event == "scroll":
                self.injector.scroll(res.wheel_y, res.wheel_x)

        return res

    def handle_multi_finger_gesture(self, packet: Dict[str, Any]) -> MultiGestureResult:
        """
        Translates an authenticated 3-finger or 4-finger touchpad gesture shortcut
        into an allowlisted Win32 SendInput keyboard chord when not paused.
        """
        gesture_id = str(packet.get("gestureId", "")).strip()
        action_id = str(packet.get("actionId", "")).strip()
        params = packet.get("params") if isinstance(packet.get("params"), dict) else {}

        if self.engine.config.paused:
            return MultiGestureResult(gesture_id=gesture_id, action_id=action_id, paused=True)

        self.engine.reset_touch_state()
        self.engine.last_multi_gesture = gesture_id
        self.engine.last_multi_action = action_id

        chord: Optional[Tuple[int, ...]] = WINDOWS_OS_SHORTCUT_CHORDS.get(action_id)
        if action_id == "system.snap_window":
            direction = str(params.get("direction", "left")).strip().lower()
            arrow_vk = SNAP_DIRECTION_VKS.get(direction, VK_LEFT)
            chord = (VK_LWIN, arrow_vk)

        if chord:
            self.injector.send_key_chord(chord)
            self.engine.total_multi_gestures += 1
            return MultiGestureResult(
                gesture_id=gesture_id,
                action_id=action_id,
                injected=True,
                chord_vks=chord,
            )

        self.engine.total_multi_gestures += 1
        return MultiGestureResult(
            gesture_id=gesture_id,
            action_id=action_id,
            injected=False,
        )

    def get_diagnostics(self) -> Dict[str, Any]:
        return {
            "platform": sys.platform,
            "driver": type(self.injector).__name__,
            "paused": self.engine.config.paused,
            "dragSpeed": self.engine.config.drag_speed,
            "deadZonePx": self.engine.config.dead_zone_px,
            "scrollSpeed": self.engine.config.scroll_speed,
            "pointerAcceleration": self.engine.config.pointer_acceleration,
            "maxDeltaPerEvent": self.engine.config.max_delta_per_event,
            "maxPacketsPerSec": self.engine.config.max_packets_per_sec,
            "packetsPerSec": self.engine.current_packets_per_sec(),
            "totalMoves": self.engine.total_moves,
            "totalClicks": self.engine.total_clicks,
            "totalScrolls": self.engine.total_scrolls,
            "totalMultiGestures": self.engine.total_multi_gestures,
            "lastMultiGesture": self.engine.last_multi_gesture,
            "lastMultiAction": self.engine.last_multi_action,
            "clampedCount": self.engine.clamped_count,
            "rateLimitedCount": self.engine.rate_limited_count,
            "lastGain": self.engine.last_gain,
        }

