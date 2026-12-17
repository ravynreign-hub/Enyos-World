"""Example socket.io bot for Enyo's World (see bot_http.py for a requests-only bot).

Connects over socket.io, joins as type "bot", tracks every avatar's position,
and walks its capsule in a slow circle around the room at ~10Hz.

    pip install "python-socketio[client]"
    python bot.py --name Ghost --url http://127.0.0.1:3000
"""
import argparse
import math
import os
import time

import socketio

parser = argparse.ArgumentParser()
parser.add_argument("--url", default=os.environ.get("WORLD_URL", "http://127.0.0.1:3000"),
                    help="server address (default: $WORLD_URL, else a server on this computer)")
parser.add_argument("--name", default="Ghost")
parser.add_argument("--radius", type=float, default=6.0, help="radius of the walking circle")
args = parser.parse_args()

sio = socketio.Client(reconnection=True)
state = {"id": None, "avatars": {}}  # id -> avatar dict


@sio.event
def connect():
    print(f"connected to {args.url}")
    sio.emit("join", {"name": args.name, "type": "bot"})


@sio.event
def disconnect():
    print("disconnected")
    state["id"] = None


@sio.on("welcome")
def on_welcome(data):
    state["id"] = data["id"]
    print(f"joined as #{data['id']} with color {data['color']}")


@sio.on("avatars")
def on_avatars(avatars):
    # Full list, sent whenever someone joins or leaves.
    state["avatars"] = {a["id"]: a for a in avatars}
    names = ", ".join(f"{a['name']}({a['type']})" for a in avatars)
    print(f"{len(avatars)} online: {names}")


@sio.on("chat")
def on_chat(msg):
    print(f"{msg['name']}: {msg['text']}")


@sio.on("moved")
def on_moved(data):
    # Relayed position update from another client.
    a = state["avatars"].get(data["id"])
    if a:
        a.update(data)


def main():
    sio.connect(args.url, transports=["websocket"])
    t0 = time.time()
    try:
        while True:
            if state["id"] is not None:
                t = time.time() - t0
                angle = t * 0.4
                x = math.cos(angle) * args.radius
                z = math.sin(angle) * args.radius
                # Face the direction of travel (yaw convention matches Three.js: forward is -z).
                vx, vz = -math.sin(angle), math.cos(angle)
                ry = math.atan2(-vx, -vz)
                sio.emit("move", {"x": x, "y": 0, "z": z, "ry": ry})
            time.sleep(0.1)  # ~10Hz
    except KeyboardInterrupt:
        pass
    finally:
        sio.disconnect()


if __name__ == "__main__":
    main()
