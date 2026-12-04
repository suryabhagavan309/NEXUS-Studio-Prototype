import unittest
from pointer_service import DryRunMouseInjector, PointerConfig, WindowsPointerService


class TestWindowsPointerService(unittest.TestCase):
    def setUp(self) -> None:
        self.injector = DryRunMouseInjector()
        self.service = WindowsPointerService(
            injector=self.injector,
            config=PointerConfig(
                drag_speed=1.0,
                dead_zone_px=10.0,
                scroll_speed=1.0,
                pointer_acceleration=False,
                max_delta_per_event=180,
                max_packets_per_sec=120,
                paused=False,
            ),
        )

    def test_dead_zone_suppresses_jitter_and_exits_smoothly(self) -> None:
        self.service.handle_ws_packet({"event": "touch_start"}, now=1.00)
        r1 = self.service.handle_ws_packet({"event": "move", "rawDx": 4.0, "rawDy": 3.0}, now=1.01)
        self.assertTrue(r1.inside_dead_zone)
        self.assertFalse(r1.injected)
        self.assertEqual(len(self.injector.recorded_events), 0)

        # Cumulative travel becomes (12, 0) -> 2px past 10px dead zone
        r2 = self.service.handle_ws_packet({"event": "move", "rawDx": 8.0, "rawDy": -3.0}, now=1.02)
        self.assertFalse(r2.inside_dead_zone)
        self.assertTrue(r2.injected)
        self.assertEqual((r2.mickey_x, r2.mickey_y), (2, 0))
        self.assertEqual(self.injector.recorded_events[-1], ("move", (2, 0)))

    def test_subpixel_remainder_accumulates_at_low_drag_speed(self) -> None:
        self.service.sync_config_from_zustand({"dragSpeed": 0.3, "deadZonePx": 0, "pointerAcceleration": False})
        self.service.handle_ws_packet({"event": "touch_start"}, now=2.00)

        # 4 packets of 1.0px * 0.3 = 0.3, 0.6, 0.9, 1.2 -> emits 1 mickey on 4th packet
        emitted = []
        for i in range(4):
            res = self.service.handle_ws_packet({"event": "move", "rawDx": 1.0, "rawDy": 0.0}, now=2.01 + i * 0.01)
            emitted.append(res.mickey_x)
        self.assertEqual(emitted, [0, 0, 0, 1])
        self.assertAlmostEqual(self.service.engine._rem_x, 0.2, places=3)

    def test_pointer_acceleration_boosts_fast_flicks_over_slow_drags(self) -> None:
        self.service.sync_config_from_zustand({"dragSpeed": 1.0, "deadZonePx": 0, "pointerAcceleration": True})
        self.service.handle_ws_packet({"event": "touch_start"}, now=3.00)

        slow = self.service.handle_ws_packet({"event": "move", "rawDx": 2.0, "rawDy": 0.0, "dtMs": 20.0}, now=3.02)
        self.assertEqual(slow.gain, 1.0)

        fast = self.service.handle_ws_packet({"event": "move", "rawDx": 40.0, "rawDy": 0.0, "dtMs": 16.0}, now=3.04)
        self.assertGreater(fast.gain, 1.8)
        self.assertGreater(fast.mickey_x, 70)

    def test_clicks_and_two_finger_scroll(self) -> None:
        self.service.sync_config_from_zustand({"scrollSpeed": 2.0})
        r_left = self.service.handle_ws_packet({"event": "left_click"}, now=4.01)
        r_right = self.service.handle_ws_packet({"event": "right_click"}, now=4.02)
        r_scroll = self.service.handle_ws_packet({"event": "scroll", "rawDx": 0.0, "rawDy": -10.0}, now=4.03)

        self.assertEqual(r_left.button, "left")
        self.assertEqual(r_right.button, "right")
        self.assertEqual(r_scroll.wheel_y, 90)
        self.assertEqual(
            self.injector.recorded_events,
            [("left_click", ()), ("right_click", ()), ("scroll", (90, 0))],
        )

    def test_delta_clamping_prevents_runaway_jumps(self) -> None:
        self.service.sync_config_from_zustand({"dragSpeed": 4.0, "deadZonePx": 0, "maxDeltaPerEvent": 150})
        res = self.service.handle_ws_packet({"event": "move", "rawDx": 500.0, "rawDy": -500.0}, now=5.01)
        self.assertTrue(res.clamped)
        self.assertEqual((res.mickey_x, res.mickey_y), (150, -150))
        self.assertEqual(self.service.engine.clamped_count, 1)

    def test_rate_limiter_drops_excess_packets_per_second(self) -> None:
        self.service.sync_config_from_zustand({"deadZonePx": 0, "maxPacketsPerSec": 15})
        dropped = 0
        for i in range(25):
            res = self.service.handle_ws_packet({"event": "move", "rawDx": 2.0, "rawDy": 0.0}, now=6.0 + i * 0.01)
            if res.rate_limited:
                dropped += 1
        self.assertEqual(dropped, 10)
        self.assertEqual(self.service.engine.rate_limited_count, 10)

    def test_emergency_kill_switch_halts_injection_and_resets_state(self) -> None:
        self.service.sync_config_from_zustand({"dragSpeed": 0.5, "deadZonePx": 0})
        self.service.handle_ws_packet({"event": "move", "rawDx": 1.0, "rawDy": 0.0}, now=7.01)
        self.assertAlmostEqual(self.service.engine._rem_x, 0.5, places=3)

        self.service.emergency_kill_switch()
        self.assertEqual(self.service.engine._rem_x, 0.0)
        blocked = self.service.handle_ws_packet({"event": "move", "rawDx": 50.0, "rawDy": 50.0}, now=7.02)
        self.assertTrue(blocked.paused)
        self.assertFalse(blocked.injected)
        self.assertEqual(len(self.injector.recorded_events), 0)

    def test_zustand_config_bounds_are_enforced(self) -> None:
        cfg = self.service.sync_config_from_zustand(
            {"dragSpeed": 99.0, "deadZonePx": -50, "scrollSpeed": 0.01, "maxPacketsPerSec": 9999}
        )
        self.assertEqual(cfg.drag_speed, 4.0)
        self.assertEqual(cfg.dead_zone_px, 0.0)
        self.assertEqual(cfg.scroll_speed, 0.2)
        self.assertEqual(cfg.max_packets_per_sec, 240)

    def test_multi_finger_gesture_injects_virtual_desktop_and_snap_key_chords(self) -> None:
        from pointer_service import VK_LCONTROL, VK_LEFT, VK_LWIN, VK_RIGHT, VK_TAB, VK_UP

        r_next = self.service.handle_multi_finger_gesture(
            {"gestureId": "3f_swipe_left", "actionId": "system.virtual_desktop_next", "params": {}}
        )
        self.assertTrue(r_next.injected)
        self.assertEqual(r_next.chord_vks, (VK_LCONTROL, VK_LWIN, VK_RIGHT))

        r_prev = self.service.handle_multi_finger_gesture(
            {"gestureId": "3f_swipe_right", "actionId": "system.virtual_desktop_prev", "params": {}}
        )
        self.assertTrue(r_prev.injected)
        self.assertEqual(r_prev.chord_vks, (VK_LCONTROL, VK_LWIN, VK_LEFT))

        r_task = self.service.handle_multi_finger_gesture(
            {"gestureId": "3f_swipe_up", "actionId": "system.task_view", "params": {}}
        )
        self.assertTrue(r_task.injected)
        self.assertEqual(r_task.chord_vks, (VK_LWIN, VK_TAB))

        r_snap = self.service.handle_multi_finger_gesture(
            {"gestureId": "4f_swipe_up", "actionId": "system.snap_window", "params": {"direction": "maximize"}}
        )
        self.assertTrue(r_snap.injected)
        self.assertEqual(r_snap.chord_vks, (VK_LWIN, VK_UP))

        self.assertEqual(self.service.engine.total_multi_gestures, 4)
        self.assertEqual(
            self.injector.recorded_events,
            [
                ("key_chord", (VK_LCONTROL, VK_LWIN, VK_RIGHT)),
                ("key_chord", (VK_LCONTROL, VK_LWIN, VK_LEFT)),
                ("key_chord", (VK_LWIN, VK_TAB)),
                ("key_chord", (VK_LWIN, VK_UP)),
            ],
        )

    def test_emergency_kill_switch_blocks_multi_finger_gesture_injection(self) -> None:
        self.service.emergency_kill_switch()
        res = self.service.handle_multi_finger_gesture(
            {"gestureId": "3f_swipe_left", "actionId": "system.virtual_desktop_next"}
        )
        self.assertTrue(res.paused)
        self.assertFalse(res.injected)
        self.assertEqual(len(self.injector.recorded_events), 0)


if __name__ == "__main__":
    unittest.main()

