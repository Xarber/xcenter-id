# SPDX-License-Identifier: AGPL-3.0-only
"""Measure the signed-out iPhone screen on an explicitly targeted simulator.

Use the English software keyboard, Passwords bar enabled, default text size,
and a disposable iPhone in portrait. No text is entered or submitted.
"""
import argparse
import json
from pathlib import Path
import subprocess
import time


def check(frames):
    def element(kind, label):
        matches = [item["frame"] for item in frames
                   if item["type"] == kind and item["AXLabel"] == label]
        if len(matches) != 1:
            raise ValueError(f"Expected one {label} {kind}")
        return matches[0]

    screen = element("Application", "X-Center ID")
    field = element("TextField", "X-Center username")
    action = element("Button", "Continue")
    keyboard = element("Button", "Passwords")
    for frame in [field, action]:
        if frame["x"] < 0 or frame["x"] + frame["width"] > screen["width"] + 1:
            raise AssertionError("Sign-in control extends beyond the screen")
    if action["height"] < 44 or field["y"] < 0 or field["y"] + field["height"] > action["y"]:
        raise AssertionError("Username and Continue have insufficient space")
    gap = keyboard["y"] - (action["y"] + action["height"])
    if gap < 0:
        raise AssertionError(f"Keyboard obscures Continue by {-gap:.1f} points")
    return gap


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("socket", type=Path, help="Local socket of the test Simulator's idb companion")
    path = parser.parse_args().socket
    if not path.is_socket():
        parser.error("Provide a running, explicitly selected test simulator socket")

    def ui(*args):
        return subprocess.check_output(["idb", "--companion", str(path.resolve()), "ui", *args],
                                       timeout=15)

    tree = json.loads(ui("describe-all"))
    if not any(node["type"] == "Application" and node["AXLabel"] == "X-Center ID" for node in tree):
        parser.error("Start X-Center ID on the test simulator first")
    fields = [node for node in tree if node["type"] == "TextField" and node["AXLabel"] == "X-Center username"]
    if len(fields) != 1 or fields[0]["AXValue"]:
        parser.error("Start on the blank, signed-out screen")
    field = fields[0]["frame"]
    ui("tap", str(round(field["x"] + field["width"] / 2)), str(round(field["y"] + field["height"] / 2)))
    deadline = time.monotonic() + 8
    while True:
        tree = json.loads(ui("describe-all"))
        if any(node["AXLabel"] == "Passwords" for node in tree):
            # Allow the keyboard-driven layout to finish before measuring.
            time.sleep(.5)
            print(f'Continue is clear of the keyboard by {check(json.loads(ui("describe-all"))):.1f} points')
            return
        if time.monotonic() > deadline:
            raise RuntimeError("Enable the simulator software keyboard and Passwords bar")


if __name__ == "__main__":
    main()
